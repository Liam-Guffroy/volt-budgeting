import "server-only";
import { and, eq, gte, isNull, lte, ne, or } from "drizzle-orm";
import { db } from "@/db";
import { budgets, oneTimeExpenses, pushDevices, reminderSettings } from "@/db/schema";
import { weekStart } from "./agenda";
import { budgetProgress } from "./budgets";
import { inCategories } from "./categories";
import { getCategoryLinks } from "./category-links";
import { loadMoneyAhead } from "./money-ahead";
import { todayKey } from "./month";
import { pushToUser } from "./reminder-job";
import { upcoming } from "./upcoming";
import { addDays } from "./wealth-rules";
import { buildWeekly, USUAL_WEEKS } from "./weekly";

/** One user's week: at most once a Sunday, however often this runs. */
async function summarizeWeek(userId: number): Promise<number> {
  const today = todayKey();
  await db.insert(reminderSettings).values({ userId }).onConflictDoNothing();
  const [settings] = await db.select().from(reminderSettings).where(eq(reminderSettings.userId, userId));
  if (!settings.weekly || settings.weeklySentOn === today) return 0;

  // From the usual weeks or the start of the month, whichever is earlier.
  const from = addDays(weekStart(today), -7 * USUAL_WEEKS);
  const [rows, budgetRows, links, { input }] = await Promise.all([
    db
      .select({ day: oneTimeExpenses.entryDate, name: oneTimeExpenses.name, amount: oneTimeExpenses.amount })
      .from(oneTimeExpenses)
      .where(
        and(eq(oneTimeExpenses.userId, userId), gte(oneTimeExpenses.entryDate, from), lte(oneTimeExpenses.entryDate, today)),
      ),
    db.select().from(budgets).where(eq(budgets.userId, userId)),
    getCategoryLinks(userId),
    loadMoneyAhead(userId, today, addDays(today, 7)),
  ]);
  const costs = inCategories(
    rows.map((r) => ({ ...r, amount: Number(r.amount) })),
    links,
  );
  const summary = buildWeekly({
    costs,
    ahead: upcoming(input, today, addDays(today, 7)).items,
    budgets: budgetProgress(
      budgetRows.map((b) => ({ ...b, amount: Number(b.amount) })),
      costs.filter((c) => c.day.startsWith(today.slice(0, 7))),
    ),
    today,
  });

  // Whoever writes today's date first sends it.
  const claimed = await db
    .update(reminderSettings)
    .set({ weeklySentOn: today })
    .where(
      and(
        eq(reminderSettings.userId, userId),
        or(isNull(reminderSettings.weeklySentOn), ne(reminderSettings.weeklySentOn, today)),
      ),
    )
    .returning({ userId: reminderSettings.userId });
  if (claimed.length === 0 || !summary) return 0;
  const { sent } = await pushToUser(userId, { ...summary, tag: `volt-week-${today}` });
  return sent;
}

/** Everyone with a device signed up. One account's trouble doesn't stop the rest. */
export async function sendSummaries(): Promise<{ sent: number; failed: number }> {
  const users = await db.selectDistinct({ id: pushDevices.userId }).from(pushDevices);
  let [sent, failed] = [0, 0];
  for (const { id } of users) {
    try {
      sent += await summarizeWeek(id);
    } catch (error) {
      failed++;
      console.error("Weekly summary failed", error);
    }
  }
  return { sent, failed };
}
