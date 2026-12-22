"use server";

import { revalidatePath } from "next/cache";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  bankRows,
  categoryLinks,
  expenses,
  fixedIncomes,
  oneTimeExpenses,
  oneTimeIncomes,
} from "@/db/schema";
import type { KnownEntry } from "@/lib/bank";
import { isDayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { addDays } from "@/lib/wealth-rules";

const MAX_LINES = 10000;
const key = z.string().regex(/^[0-9a-f]{32}$/);
const day = z.string().refine(isDayKey);

export interface ReviewContext {
  /** Lines dealt with in an earlier import. */
  seen: string[];
  /** One-time entries around these dates, costs negative. */
  entries: KnownEntry[];
  /** Fixed costs (negative) and incomes: they count by themselves. */
  fixed: { name: string; amount: number }[];
  /** Names used before, to recognise in what the bank writes. */
  names: string[];
}

/**
 * What the browser needs to go through a bank export: only fingerprints of its
 * lines and the period it covers are sent here, not the lines.
 */
export async function reviewContext(input: {
  keys: string[];
  from: string;
  to: string;
}): Promise<ReviewContext | null> {
  const userId = await requireUser();
  const parsed = z.object({ keys: z.array(key).max(MAX_LINES), from: day, to: day }).safeParse(input);
  if (!parsed.success) return null;
  const { keys, from, to } = parsed.data;

  const around = (t: typeof oneTimeExpenses | typeof oneTimeIncomes) =>
    db
      .select({ day: t.entryDate, name: t.name, amount: t.amount })
      .from(t)
      .where(and(eq(t.userId, userId), gte(t.entryDate, addDays(from, -4)), lte(t.entryDate, addDays(to, 4))));
  const [seen, costs, incomes, fixedCosts, fixedIn, costNames, incomeNames, links] = await Promise.all([
    keys.length > 0
      ? db
          .select({ key: bankRows.rowKey })
          .from(bankRows)
          .where(and(eq(bankRows.userId, userId), inArray(bankRows.rowKey, keys)))
      : [],
    around(oneTimeExpenses),
    around(oneTimeIncomes),
    db.select({ name: expenses.name, amount: expenses.amount }).from(expenses).where(eq(expenses.userId, userId)),
    db
      .select({ name: fixedIncomes.name, amount: fixedIncomes.amount })
      .from(fixedIncomes)
      .where(eq(fixedIncomes.userId, userId)),
    db.selectDistinct({ name: oneTimeExpenses.name }).from(oneTimeExpenses).where(eq(oneTimeExpenses.userId, userId)),
    db.selectDistinct({ name: oneTimeIncomes.name }).from(oneTimeIncomes).where(eq(oneTimeIncomes.userId, userId)),
    db.select({ name: categoryLinks.key }).from(categoryLinks).where(eq(categoryLinks.userId, userId)),
  ]);

  // As typed first, so "Lidl" wins over the "lidl" a category link keeps.
  const names = new Map<string, string>();
  for (const { name } of [...costNames, ...incomeNames, ...links]) {
    const k = name.trim().toLowerCase();
    if (!names.has(k)) names.set(k, name.trim());
  }

  const signed = (rows: { name: string; amount: string }[], sign: 1 | -1) =>
    rows.map((r) => ({ name: r.name, amount: sign * Number(r.amount) }));
  return {
    seen: seen.map((r) => r.key),
    entries: [
      ...costs.map((r) => ({ ...r, amount: -Number(r.amount) })),
      ...incomes.map((r) => ({ ...r, amount: Number(r.amount) })),
    ],
    fixed: [...signed(fixedCosts, -1), ...signed(fixedIn, 1)],
    names: [...names.values()],
  };
}

const chosen = z.object({
  add: z
    .array(
      z.object({
        key,
        day,
        name: z.string().trim().min(1).max(120),
        amount: z.number().finite().refine((v) => Math.abs(v) >= 0.01 && Math.abs(v) < 1e10),
      }),
    )
    .max(MAX_LINES),
  skip: z.array(key).max(MAX_LINES),
});

export interface ImportResult {
  error?: string;
  costs?: number;
  incomes?: number;
  /** To take it back. */
  undo?: { keys: string[]; costIds: number[]; incomeIds: number[] };
}

const batches = <T,>(items: T[], size = 500) =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/** Add the chosen lines as one-time costs and incomes, and remember all of them. */
export async function importLines(input: z.input<typeof chosen>): Promise<ImportResult> {
  const userId = await requireUser();
  const parsed = chosen.safeParse(input);
  if (!parsed.success) return { error: "Er staat een post tussen zonder naam of met een ongeldig bedrag." };
  const { add, skip } = parsed.data;

  const result = await db.transaction(async (tx) => {
    const fresh = new Set<string>();
    for (const part of batches([...add.map((a) => a.key), ...skip])) {
      const rows = await tx
        .insert(bankRows)
        .values(part.map((rowKey) => ({ userId, rowKey })))
        .onConflictDoNothing()
        .returning({ key: bankRows.rowKey });
      for (const r of rows) fresh.add(r.key);
    }
    // Only what wasn't there yet: pressing twice, or in two tabs, adds once.
    const values = add
      .filter((a) => fresh.has(a.key))
      .map((a) => ({
        cost: a.amount < 0,
        row: {
          userId,
          month: a.day.slice(0, 7),
          entryDate: a.day,
          name: a.name,
          amount: Math.abs(a.amount).toFixed(2),
        },
      }));
    const costIds: number[] = [];
    const incomeIds: number[] = [];
    for (const part of batches(values.filter((v) => v.cost).map((v) => v.row))) {
      costIds.push(...(await tx.insert(oneTimeExpenses).values(part).returning({ id: oneTimeExpenses.id })).map((r) => r.id));
    }
    for (const part of batches(values.filter((v) => !v.cost).map((v) => v.row))) {
      incomeIds.push(...(await tx.insert(oneTimeIncomes).values(part).returning({ id: oneTimeIncomes.id })).map((r) => r.id));
    }
    return { keys: [...fresh], costIds, incomeIds };
  });

  revalidatePath("/", "layout");
  return { costs: result.costIds.length, incomes: result.incomeIds.length, undo: result };
}

/** Take back what one import added. */
export async function undoImport(input: NonNullable<ImportResult["undo"]>): Promise<boolean> {
  const userId = await requireUser();
  const ids = z.array(z.number().int().positive()).max(MAX_LINES);
  const parsed = z
    .object({ keys: z.array(key).max(MAX_LINES * 2), costIds: ids, incomeIds: ids })
    .safeParse(input);
  if (!parsed.success) return false;
  const { keys, costIds, incomeIds } = parsed.data;
  await db.transaction(async (tx) => {
    if (costIds.length > 0) {
      await tx
        .delete(oneTimeExpenses)
        .where(and(eq(oneTimeExpenses.userId, userId), inArray(oneTimeExpenses.id, costIds)));
    }
    if (incomeIds.length > 0) {
      await tx
        .delete(oneTimeIncomes)
        .where(and(eq(oneTimeIncomes.userId, userId), inArray(oneTimeIncomes.id, incomeIds)));
    }
    if (keys.length > 0) {
      await tx.delete(bankRows).where(and(eq(bankRows.userId, userId), inArray(bankRows.rowKey, keys)));
    }
  });
  revalidatePath("/", "layout");
  return true;
}
