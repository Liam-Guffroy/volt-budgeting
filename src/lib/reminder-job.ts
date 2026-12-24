import "server-only";
import { and, eq, isNull, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { pushDevices, reminderSettings } from "@/db/schema";
import { loadPlans } from "./load-plans";
import { loadMoneyAhead } from "./money-ahead";
import { todayKey } from "./month";
import { overdue, plansBetween } from "./plans";
import { push } from "./push";
import { BIRTHDAY_AHEAD, buildDay, buildReminder, DEFAULT_REMINDERS, WATCH_DAYS, type Reminder } from "./reminders";
import { upcoming } from "./upcoming";
import { bookMovements } from "./wealth-book";
import { addDays } from "./wealth-rules";

/** This user's settings and state; the defaults when never changed. */
export async function loadReminders(userId: number) {
  const [row] = await db.select().from(reminderSettings).where(eq(reminderSettings.userId, userId));
  return {
    settings: row ? { ...row, minAmount: Number(row.minAmount) } : DEFAULT_REMINDERS,
    state: { remindedThrough: row?.remindedThrough ?? null, warnedFor: row?.warnedFor ?? null },
  };
}

/** Send to every device of a user, forgetting those that signed off. */
export async function pushToUser(userId: number, message: Reminder & { tag: string }) {
  const devices = await db.select().from(pushDevices).where(eq(pushDevices.userId, userId));
  const results = await Promise.all(
    devices.map(async (device) => {
      const result = await push(device, message);
      if (result === "gone") await db.delete(pushDevices).where(eq(pushDevices.id, device.id));
      return result;
    }),
  );
  return {
    sent: results.filter((r) => r === "sent").length,
    failed: results.filter((r) => r === "failed").length,
  };
}

/** One user's morning: at most once a day, however often this runs. */
async function remind(userId: number): Promise<number> {
  const today = todayKey();
  await db.insert(reminderSettings).values({ userId }).onConflictDoNothing();
  const before = await loadReminders(userId);
  // Balances normally catch up when the app is opened; here nobody did.
  await bookMovements(userId);
  const through = addDays(today, Math.max(WATCH_DAYS, before.settings.daysBefore));
  const { input, account, balanceOn } = await loadMoneyAhead(userId, today, through);
  const { reminder, state } = buildReminder({
    ...before,
    items: upcoming(input, addDays(today, -1), through).items,
    balance: balanceOn?.(today) ?? null,
    account: account?.name ?? null,
    today,
  });

  const plans = await loadPlans(userId);
  const week = addDays(today, BIRTHDAY_AHEAD);
  const day = before.settings.plans
    ? buildDay({
        day: plansBetween(plans, today, today),
        late: overdue(plans.tasks, today),
        soon: plansBetween({ ...plans, tasks: [], appointments: [] }, week, week),
      })
    : null;

  // Whoever writes today's date first sends it.
  const claimed = await db
    .update(reminderSettings)
    .set({ ...state, sentOn: today })
    .where(
      and(
        eq(reminderSettings.userId, userId),
        or(isNull(reminderSettings.sentOn), ne(reminderSettings.sentOn, today)),
      ),
    )
    .returning({ userId: reminderSettings.userId });
  if (claimed.length === 0) return 0;
  const planned = day ? (await pushToUser(userId, { ...day, tag: `volt-dag-${today}` })).sent : 0;
  if (!reminder) return planned;

  const { sent, failed } = await pushToUser(userId, { ...reminder, tag: `volt-${today}` });
  // Nothing arrived: tomorrow's says it again.
  if (sent === 0 && failed > 0) {
    await db.update(reminderSettings).set(before.state).where(eq(reminderSettings.userId, userId));
  }
  return sent + planned;
}

/** Everyone with a device signed up. One account's trouble doesn't stop the rest. */
export async function sendReminders(): Promise<{ sent: number; failed: number }> {
  const users = await db.selectDistinct({ id: pushDevices.userId }).from(pushDevices);
  let [sent, failed] = [0, 0];
  for (const { id } of users) {
    try {
      sent += await remind(id);
    } catch (error) {
      failed++;
      console.error("Reminder failed", error);
    }
  }
  return { sent, failed };
}
