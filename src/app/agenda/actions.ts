"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { oneTimeExpenses, oneTimeIncomes } from "@/db/schema";
import { MOST_TIMES, plannedDays, REPEATS, type Repeat } from "@/lib/agenda";
import { isDayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";

const day = z.string().refine(isDayKey, "Kies een geldige datum.");

const planSchema = z.object({
  type: z.enum(["expense", "income"]),
  name: z.string().trim().min(1, "Vul een naam in.").max(120),
  amount: z
    .string()
    .trim()
    .min(1, "Vul een bedrag in.")
    .transform((s) => Number(s.replace(/\s/g, "").replace(",", ".")))
    .pipe(
      z
        .number({ invalid_type_error: "Ongeldig bedrag." })
        .positive("Bedrag moet groter zijn dan nul.")
        .max(9_999_999_999, "Ongeldig bedrag."),
    ),
  date: day,
  repeat: z.enum(Object.keys(REPEATS) as [Repeat, ...Repeat[]]),
  times: z.coerce
    .number({ invalid_type_error: "Vul in hoeveel keer." })
    .int("Vul in hoeveel keer.")
    .min(1, "Vul in hoeveel keer.")
    .max(MOST_TIMES, `Hoogstens ${MOST_TIMES} keer.`),
});

export interface PlanState {
  ok?: boolean;
  error?: string;
  /** How many were added. */
  count?: number;
}

/** Put a cost or income on a day, or on several when it repeats. */
export async function planEntry(_prev: PlanState, formData: FormData): Promise<PlanState> {
  const userId = await requireUser();
  const parsed = planSchema.safeParse({
    type: formData.get("type"),
    name: formData.get("name"),
    amount: formData.get("amount"),
    date: formData.get("date"),
    repeat: formData.get("repeat"),
    times: formData.get("times") ?? "1",
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Er ging iets mis." };

  const { type, name, amount, date, repeat, times } = parsed.data;
  const rows = plannedDays(date, repeat, times).map((entryDate) => ({
    userId,
    month: entryDate.slice(0, 7),
    entryDate,
    name,
    amount: amount.toFixed(2),
  }));
  await db.insert(type === "expense" ? oneTimeExpenses : oneTimeIncomes).values(rows);
  revalidatePath("/", "layout");
  return { ok: true, count: rows.length };
}

const moveSchema = z.object({
  type: z.enum(["expense", "income"]),
  id: z.number().int().positive(),
  day,
});

/** Another day for something planned (dragged on the calendar). */
export async function moveEntry(input: z.input<typeof moveSchema>): Promise<boolean> {
  const userId = await requireUser();
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return false;
  const { type, id, day: to } = parsed.data;
  const t = type === "expense" ? oneTimeExpenses : oneTimeIncomes;
  const moved = await db
    .update(t)
    .set({ entryDate: to, month: to.slice(0, 7) })
    .where(and(eq(t.id, id), eq(t.userId, userId)))
    .returning({ id: t.id });
  revalidatePath("/", "layout");
  return moved.length > 0;
}
