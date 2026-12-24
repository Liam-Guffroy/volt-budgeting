"use server";

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { expenses, wealthAccounts, wealthBalances, wealthMovements, wealthRules } from "@/db/schema";
import { FREQUENCY_KEYS } from "@/lib/budget";
import { formatEUR } from "@/lib/format";
import { isDayKey, todayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { parseBalance, worthOn } from "@/lib/wealth";
import { bookMovements } from "@/lib/wealth-book";
import { addDays, replacedBy, type SplitPart } from "@/lib/wealth-rules";
import { loadInvestmentRows } from "../beleggen/rows";
import { loadAccounts } from "./accounts";
import type { WealthState } from "./actions";

const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Er ging iets mis.";
/** An optional id from a select; "" is none. */
const optionalId = z.string().optional().transform((v) => (v ? Number(v) : null)).pipe(z.number().int().positive().nullable());

/** Choose which account follows the budget, or none. */
export async function linkBudget(_prev: WealthState, formData: FormData): Promise<WealthState> {
  const userId = await requireUser();
  const parsed = z
    .object({ accountId: optionalId })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { accountId } = parsed.data;

  await bookMovements(userId);
  const accounts = await loadAccounts(userId);
  const target = accounts.find((a) => a.id === accountId);
  if (accountId && (!target || target.kind === "schuld")) return { error: "Kies een rekening." };
  const today = todayKey();
  const old = accounts.find((a) => a.linkedFrom);

  await db.transaction(async (tx) => {
    if (old && old.id !== accountId) {
      // Its one-time entries stop counting: keep today's result as a balance.
      await tx
        .insert(wealthBalances)
        .values({ accountId: old.id, day: today, amount: worthOn(old, today).toFixed(2) })
        .onConflictDoUpdate({
          target: [wealthBalances.accountId, wealthBalances.day],
          set: { amount: worthOn(old, today).toFixed(2), savedAt: sql`now()` },
        });
      await tx
        .update(wealthAccounts)
        .set({ linkedFrom: null, bookedThrough: null, incomeDay: null, costsDay: null })
        .where(and(eq(wealthAccounts.id, old.id), eq(wealthAccounts.userId, userId)));
    }
    if (!target || target.linkedFrom) return;
    // Everything after the last balance is still missing from it.
    const from = target.balances.at(-1)?.day ?? today;
    await tx
      .update(wealthAccounts)
      .set({ linkedFrom: from, bookedThrough: from })
      .where(and(eq(wealthAccounts.id, target.id), eq(wealthAccounts.userId, userId)));
  });
  await bookMovements(userId);
  revalidatePath("/vermogen");
  return { ok: true };
}

/** Add an automatic transfer, or change one (from now on). */
export async function saveRule(_prev: WealthState, formData: FormData): Promise<WealthState> {
  const userId = await requireUser();
  const raw = Object.fromEntries(formData);
  const parsed = z
    .object({
      ruleId: optionalId,
      expenseId: optionalId,
      from: optionalId,
      to: z.string().min(1, "Kies waar het geld naartoe gaat."),
      startDay: z
        .string()
        .refine(isDayKey, "Kies een geldige datum.")
        .refine((d) => d >= addDays(todayKey(), -3660), "Die datum ligt te ver terug."),
    })
    .safeParse(raw);
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;

  // What moves: a fixed cost, or something of its own.
  let what: { name: string; amount: number; frequency: (typeof FREQUENCY_KEYS)[number] };
  if (d.expenseId) {
    const [cost] = await db
      .select()
      .from(expenses)
      .where(and(eq(expenses.id, d.expenseId), eq(expenses.userId, userId)));
    if (!cost) return { error: "Deze vaste kost bestaat niet meer." };
    what = { name: cost.name, amount: Number(cost.amount), frequency: cost.frequency };
  } else {
    const own = z
      .object({
        name: z.string().trim().min(1, "Vul een naam in.").max(80, "Maximaal 80 tekens."),
        amount: z
          .string()
          .transform(parseBalance)
          .refine((v) => v !== null && v > 0 && v < 1e9, "Ongeldig bedrag.")
          .transform((v) => v as number),
        frequency: z.enum(FREQUENCY_KEYS),
      })
      .safeParse(raw);
    if (!own.success) return { error: firstError(own.error) };
    what = own.data;
  }

  const mine = await db
    .select({ id: wealthAccounts.id })
    .from(wealthAccounts)
    .where(eq(wealthAccounts.userId, userId));
  const owns = (id: number | null) => mine.some((a) => a.id === id);
  if (d.from && !owns(d.from)) return { error: "Deze rekening bestaat niet meer." };
  const toBux = d.to === "bux";
  const toAccountId = toBux ? null : Number(d.to);
  if (!toBux && !owns(toAccountId)) return { error: "Deze rekening bestaat niet meer." };
  if (d.from && d.from === toAccountId) return { error: "Kies twee verschillende rekeningen." };

  let split: SplitPart[] | null = null;
  if (toBux) {
    const names = new Map<string, string>();
    for (const r of await loadInvestmentRows(userId)) if (r.assetId) names.set(r.assetId, r.assetName ?? r.assetId);
    split = [];
    for (const [key, value] of Object.entries(raw)) {
      if (!key.startsWith("split:") || typeof value !== "string" || value.trim() === "") continue;
      const assetId = key.slice(6);
      const name = names.get(assetId);
      const amount = parseBalance(value);
      if (!name || amount === null || amount < 0) return { error: `Ongeldig bedrag${name ? ` bij ${name}` : ""}.` };
      if (amount > 0) split.push({ assetId, name, amount });
    }
    const total = split.reduce((t, p) => t + p.amount, 0);
    if (total > what.amount + 0.005) {
      return { error: `Je verdeelt ${formatEUR(total)}, maar er gaat maar ${formatEUR(what.amount)} naar BUX.` };
    }
  }

  await bookMovements(userId);
  if (d.expenseId) {
    const taken = await db
      .select({ id: wealthRules.id })
      .from(wealthRules)
      .where(and(eq(wealthRules.userId, userId), eq(wealthRules.expenseId, d.expenseId)));
    if (taken.some((t) => t.id !== d.ruleId)) return { error: "Deze vaste kost heeft al een automatische overschrijving." };
  }

  const values = {
    name: what.name,
    amount: what.amount.toFixed(2),
    frequency: what.frequency,
    expenseId: d.expenseId,
    fromAccountId: d.from,
    toAccountId,
    toBux,
    split,
    startDay: d.startDay,
  };
  await db.transaction(async (tx) => {
    if (d.expenseId && what.frequency === "monthly") {
      // One day for the cost, also shown in the planner.
      await tx
        .update(expenses)
        .set({ payDay: Number(d.startDay.slice(8)) })
        .where(and(eq(expenses.id, d.expenseId), eq(expenses.userId, userId)));
    }
    if (d.ruleId) {
      await tx
        .update(wealthRules)
        .set(values)
        .where(and(eq(wealthRules.id, d.ruleId), eq(wealthRules.userId, userId)));
      return;
    }
    await tx.insert(wealthRules).values({ ...values, userId, bookedThrough: addDays(d.startDay, -1) });
    if (d.expenseId) {
      // It may already have gone off the account on the day for fixed costs;
      // from its own first time on, the transfer takes that over.
      const booked = await tx
        .select({ id: wealthMovements.id, day: wealthMovements.day })
        .from(wealthMovements)
        .where(and(eq(wealthMovements.userId, userId), eq(wealthMovements.source, `expense:${d.expenseId}`)));
      for (const b of booked.filter((x) => replacedBy(x.day, what.frequency, d.startDay))) {
        await tx.delete(wealthMovements).where(eq(wealthMovements.id, b.id));
      }
    }
  });
  await bookMovements(userId);
  revalidatePath("/", "layout");
  revalidatePath("/vermogen");
  revalidatePath("/beleggen");
  return { ok: true };
}

/** Stop a transfer; what it already moved stays. */
export async function deleteRule(formData: FormData): Promise<void> {
  const userId = await requireUser();
  const id = z.coerce.number().int().positive().parse(formData.get("id"));
  await bookMovements(userId);
  await db.delete(wealthRules).where(and(eq(wealthRules.id, id), eq(wealthRules.userId, userId)));
  revalidatePath("/vermogen");
}

/** Undo one movement that didn't really happen. It isn't booked again. */
export async function deleteMovement(formData: FormData): Promise<void> {
  const userId = await requireUser();
  const id = z.coerce.number().int().positive().parse(formData.get("id"));
  await db
    .delete(wealthMovements)
    .where(and(eq(wealthMovements.id, id), eq(wealthMovements.userId, userId)));
  revalidatePath("/vermogen");
  revalidatePath("/beleggen");
}
