"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { savingsGoals, wealthAccounts } from "@/db/schema";
import { isDayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { parseBalance } from "@/lib/wealth";
import type { WealthState } from "./actions";

const id = z.coerce.number().int().positive();
const amount = (label: string) =>
  z
    .string()
    .transform((v) => (v.trim() === "" ? 0 : parseBalance(v)))
    .refine((v) => v !== null && v >= 0 && v < 1e10, `Ongeldig bedrag bij “${label}”.`)
    .transform((v) => v as number);

const goal = z.object({
  id: id.optional(),
  name: z.string().trim().min(1, "Vul in waarvoor je spaart.").max(80, "Maximaal 80 tekens."),
  target: amount("Hoeveel").refine((v) => v > 0, "Vul het bedrag in dat je nodig hebt."),
  byDay: z
    .string()
    .refine((d) => d === "" || isDayKey(d), "Kies een geldige datum.")
    .transform((d) => d || null),
  accountId: z
    .string()
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v > 0), "Kies een rekening uit de lijst."),
  saved: amount("Al gespaard").optional(),
});

/** Add a goal, or change the one named by `id`. */
export async function saveGoal(_prev: WealthState, formData: FormData): Promise<WealthState> {
  const userId = await requireUser();
  const parsed = goal.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Er ging iets mis." };
  const { id: goalId, saved, target, ...rest } = parsed.data;

  if (rest.accountId !== null) {
    const [own] = await db
      .select({ id: wealthAccounts.id })
      .from(wealthAccounts)
      .where(and(eq(wealthAccounts.id, rest.accountId), eq(wealthAccounts.userId, userId)));
    if (!own) return { error: "Deze rekening bestaat niet meer." };
  }

  const values = {
    ...rest,
    target: target.toFixed(2),
    // Not sent while an account is chosen: what was typed before stays.
    ...(saved === undefined ? {} : { saved: saved.toFixed(2) }),
  };
  if (goalId) {
    const changed = await db
      .update(savingsGoals)
      .set(values)
      .where(and(eq(savingsGoals.id, goalId), eq(savingsGoals.userId, userId)))
      .returning({ id: savingsGoals.id });
    if (changed.length === 0) return { error: "Dit doel bestaat niet meer." };
  } else {
    await db.insert(savingsGoals).values({ userId, ...values });
  }
  revalidatePath("/vermogen");
  return { ok: true };
}

export async function deleteGoal(formData: FormData): Promise<void> {
  const userId = await requireUser();
  await db
    .delete(savingsGoals)
    .where(and(eq(savingsGoals.id, id.parse(formData.get("id"))), eq(savingsGoals.userId, userId)));
  revalidatePath("/vermogen");
}
