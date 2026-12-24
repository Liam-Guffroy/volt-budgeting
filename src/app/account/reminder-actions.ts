"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { pushDevices, reminderSettings } from "@/db/schema";
import { todayKey } from "@/lib/month";
import { loadMoneyAhead } from "@/lib/money-ahead";
import { isPushEndpoint, push } from "@/lib/push";
import { buildReminder, DAYS_BEFORE } from "@/lib/reminders";
import { requireUser } from "@/lib/session";
import { upcoming } from "@/lib/upcoming";
import { addDays } from "@/lib/wealth-rules";

const MOST_DEVICES = 10;

const deviceSchema = z.object({
  endpoint: z.string().max(1000).refine(isPushEndpoint),
  p256dh: z.string().regex(/^[\w-]{80,100}=*$/),
  auth: z.string().regex(/^[\w-]{20,30}=*$/),
  label: z.string().trim().min(1).max(60),
});

/** Sign this browser or phone up. Again is fine: it stays one device. */
export async function addDevice(input: z.input<typeof deviceSchema>): Promise<{ error?: string }> {
  const userId = await requireUser();
  const parsed = deviceSchema.safeParse(input);
  if (!parsed.success) return { error: "Deze browser gebruikt een meldingsdienst die Volt niet kent." };
  const { endpoint, ...device } = parsed.data;
  const others = await db
    .select({ endpoint: pushDevices.endpoint })
    .from(pushDevices)
    .where(eq(pushDevices.userId, userId));
  if (others.length >= MOST_DEVICES && !others.some((o) => o.endpoint === endpoint)) {
    return { error: `Je hebt al ${MOST_DEVICES} toestellen. Haal er eerst een weg.` };
  }
  await db
    .insert(pushDevices)
    .values({ userId, endpoint, ...device })
    .onConflictDoUpdate({ target: pushDevices.endpoint, set: { userId, ...device } });
  revalidatePath("/account");
  return {};
}

export async function removeDevice(endpoint: string): Promise<void> {
  const userId = await requireUser();
  await db
    .delete(pushDevices)
    .where(and(eq(pushDevices.userId, userId), eq(pushDevices.endpoint, z.string().parse(endpoint))));
  revalidatePath("/account");
}

/** A notification now, on one device: the next thing coming up as an example. */
export async function sendTest(endpoint: string): Promise<{ error?: string }> {
  const userId = await requireUser();
  const [device] = await db
    .select()
    .from(pushDevices)
    .where(and(eq(pushDevices.userId, userId), eq(pushDevices.endpoint, z.string().parse(endpoint))));
  if (!device) return { error: "Dit toestel staat niet meer in de lijst. Zet de herinneringen opnieuw aan." };

  const today = todayKey();
  const through = addDays(today, 31);
  const { input } = await loadMoneyAhead(userId, today, through);
  const next = upcoming(input, today, through).items.find((i) => i.amount < 0);
  const example = next
    ? buildReminder({
        items: [next],
        balance: null,
        account: null,
        settings: { daysBefore: 31, minAmount: 0, incomes: false, belowZero: false, weekly: false, plans: false },
        state: { remindedThrough: null, warnedFor: null },
        today,
      }).reminder
    : null;
  const result = await push(device, {
    ...(example ?? { title: "Herinneringen staan aan", body: "Er komt voorlopig niets aan.", url: "/agenda" }),
    tag: "volt-test",
  });
  if (result === "sent") return {};
  if (result === "gone") {
    await removeDevice(device.endpoint);
    return { error: "Dit toestel neemt geen meldingen meer aan. Zet de herinneringen opnieuw aan." };
  }
  return { error: "De melding kon niet verstuurd worden. Probeer het straks opnieuw." };
}

const settingsSchema = z.object({
  daysBefore: z.coerce.number().refine((n) => n in DAYS_BEFORE, "Kies wanneer je de melding wilt."),
  minAmount: z
    .string()
    .trim()
    .transform((s) => (s === "" ? 0 : Number(s.replace(/\s/g, "").replace(",", "."))))
    .pipe(z.number({ invalid_type_error: "Ongeldig bedrag." }).min(0, "Ongeldig bedrag.").max(9_999_999_999, "Ongeldig bedrag.")),
  incomes: z.boolean(),
  belowZero: z.boolean(),
  plans: z.boolean(),
  weekly: z.boolean(),
});

export interface ReminderFormState {
  ok?: boolean;
  error?: string;
}

export async function saveReminders(_prev: ReminderFormState, formData: FormData): Promise<ReminderFormState> {
  const userId = await requireUser();
  const parsed = settingsSchema.safeParse({
    daysBefore: formData.get("daysBefore"),
    minAmount: formData.get("minAmount") ?? "",
    incomes: formData.get("incomes") === "on",
    belowZero: formData.get("belowZero") === "on",
    plans: formData.get("plans") === "on",
    weekly: formData.get("weekly") === "on",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Er ging iets mis." };
  const values = { ...parsed.data, minAmount: parsed.data.minAmount.toFixed(2) };
  await db
    .insert(reminderSettings)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: reminderSettings.userId, set: values });
  revalidatePath("/account");
  return { ok: true };
}
