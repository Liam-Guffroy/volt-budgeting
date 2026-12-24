"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  budgets,
  categories,
  categoryLinks,
  expenses,
  fixedIncomes,
  hiddenQuickAdds,
  oneTimeExpenses,
  oneTimeIncomes,
  quickAdds,
  settings,
  wealthRules,
} from "@/db/schema";
import { FREQUENCIES, FREQUENCY_KEYS } from "@/lib/budget";
import {
  SORT_COOKIE,
  isSortableList,
  parseOldestFirst,
  serializeOldestFirst,
} from "@/lib/list-sort";
import { ensureSnapshots, refreeze } from "@/lib/history";
import { budgetProgress } from "@/lib/budgets";
import { formatEUR } from "@/lib/format";
import { restoreFromToken, undoToken } from "@/lib/undo";
import { syncIncome } from "@/lib/incomes";
import { moveCost, moveIncome } from "@/lib/wealth-book";
import { RECAP_COOKIE } from "@/lib/recap";
import {
  DEFAULT_LAYOUT,
  PLANNER_SECTIONS,
  editLayout,
  parseLayout,
} from "@/lib/planner-layout";
import { isDayKey, isMonthKey } from "@/lib/month";
import {
  BUILT_IN_QUICK_ADDS,
  QUICK_ADD_KINDS,
  quickAddKey,
} from "@/lib/quick-adds";
import { endSession, requireUser } from "@/lib/session";
import { categoryOf, inCategories } from "@/lib/categories";
import { getCategoryLinks } from "@/lib/category-links";

export interface FormState {
  error?: string;
  ok?: boolean;
  /** Something to tell the user after a successful save (shown as a toast). */
  notice?: Notice;
}

export interface Notice {
  text: string;
  tone: "info" | "warning" | "danger";
}

// A money string from a form input. Accepts "1234,56" (nl) or "1234.56".
const amount = z
  .string()
  .trim()
  .min(1, "Vul een bedrag in.")
  .transform((s) => Number(s.replace(/\s/g, "").replace(",", ".")))
  // Letters turn into NaN, which fails the type check itself — give that the
  // same message instead of zod's "Expected number, received nan".
  .pipe(
    z
      .number({ invalid_type_error: "Ongeldig bedrag." })
      .finite("Ongeldig bedrag.")
      .nonnegative("Bedrag mag niet negatief zijn."),
  );

// A day of the month: empty means "none", 31 the last day.
const payDaySchema = z
  .union([z.literal(""), z.coerce.number().int().min(1).max(31)])
  .nullish()
  .transform((v) => v || null);

const incomeSchema = z.object({
  name: z.string().trim().min(1, "Vul een naam in.").max(120),
  amount: amount.pipe(z.number().positive("Bedrag moet groter zijn dan nul.")),
  payDay: payDaySchema,
});

const expenseSchema = z.object({
  name: z.string().trim().min(1, "Vul een naam in.").max(120),
  amount: amount.pipe(z.number().positive("Bedrag moet groter zijn dan nul.")),
  frequency: z.enum(FREQUENCY_KEYS),
});

// An optional due date: empty means "none".
const dueSchema = z
  .union([z.literal(""), z.string().refine(isDayKey, "Kies een geldige vervaldag.")])
  .nullish()
  .transform((v) => v || null);

const reserveBalanceSchema = z.object({ reserveBalance: amount });

const idSchema = z.object({
  id: z.coerce.number().int().positive(),
});

const moveSchema = idSchema.extend({
  direction: z.enum(["up", "down"]),
});

const quickAddSchema = z
  .object({
    kind: z.enum(QUICK_ADD_KINDS),
    name: z
      .string()
      .trim()
      .min(1, "Vul een naam in.")
      .max(40, "Maximaal 40 tekens."),
    frequency: z.enum(FREQUENCY_KEYS).optional(),
  })
  .refine((d) => d.kind !== "recurring" || d.frequency !== undefined, {
    message: "Kies een frequentie.",
    path: ["frequency"],
  });

// Hiding only makes sense for a real built-in; restoring just needs the pair.
const builtInSchema = z
  .object({
    kind: z.enum(QUICK_ADD_KINDS),
    name: z.string(),
  })
  .refine((d) => BUILT_IN_QUICK_ADDS[d.kind].some((q) => q.name === d.name), {
    message: "Onbekende snelknop.",
  });

const quickAddRefSchema = z.object({
  kind: z.enum(QUICK_ADD_KINDS),
  name: z.string().min(1),
});

// A one-off's date decides its month, so the month is derived, never posted.
const oneTimeSchema = z
  .object({
    name: z.string().trim().min(1, "Vul een naam in.").max(120),
    amount: amount.pipe(z.number().positive("Bedrag moet groter zijn dan nul.")),
    date: z.string().refine(isDayKey, "Kies een geldige datum."),
  })
  .transform((d) => ({ ...d, month: d.date.slice(0, 7) }));

/** The note, when the form has one; empty clears it. */
function noteFrom(formData: FormData): { note?: string | null } {
  const note = formData.get("note");
  return typeof note === "string" ? { note: note.trim().slice(0, 200) || null } : {};
}

const budgetSchema = z.object({
  name: z.string().trim().min(1, "Vul een naam in.").max(120),
  amount: amount.pipe(z.number().positive("Bedrag moet groter zijn dan nul.")),
});

function fail(parsed: z.SafeParseReturnType<unknown, unknown>): FormState {
  if (parsed.success) return {};
  return {
    error:
      "error" in parsed
        ? parsed.error.issues[0]?.message ?? "Ongeldige invoer."
        : "Ongeldige invoer.",
  };
}

/**
 * When a fixed cost goes off: a monthly one on a day of the month, any other
 * from a date. Only the one that fits the frequency is kept.
 */
function parseWhen(frequency: (typeof FREQUENCY_KEYS)[number], formData: FormData) {
  return z
    .object({ payDay: payDaySchema, nextDue: dueSchema })
    .transform((d) =>
      frequency === "monthly" ? { payDay: d.payDay, nextDue: null } : { payDay: null, nextDue: d.nextDue },
    )
    .safeParse({ payDay: formData.get("payDay"), nextDue: formData.get("nextDue") });
}

/** Add a fixed monthly income. */
export async function addIncome(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const parsed = incomeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed);

  // Finished months keep the income they had: freeze them before it changes.
  await ensureSnapshots(userId);
  await db.transaction(async (tx) => {
    await tx.insert(fixedIncomes).values({ userId, ...parsed.data, amount: parsed.data.amount.toFixed(2) });
    await syncIncome(tx, userId);
  });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateIncome(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return fail(id);
  const parsed = incomeSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return fail(parsed);

  await ensureSnapshots(userId);
  const mine = and(eq(fixedIncomes.id, id.data.id), eq(fixedIncomes.userId, userId));
  const [before] = await db.select().from(fixedIncomes).where(mine);
  if (!before) return { error: "Dit inkomen bestaat niet meer." };
  const after = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(fixedIncomes)
      .set({ ...parsed.data, amount: parsed.data.amount.toFixed(2) })
      .where(mine)
      .returning();
    await syncIncome(tx, userId);
    return row;
  });
  if (after && after.payDay !== before.payDay) await moveIncome(userId, after, before.amount);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteIncome(formData: FormData): Promise<string | null> {
  const userId = await requireUser();
  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return null;

  await ensureSnapshots(userId);
  const row = await db.transaction(async (tx) => {
    const [gone] = await tx
      .delete(fixedIncomes)
      .where(and(eq(fixedIncomes.id, id.data.id), eq(fixedIncomes.userId, userId)))
      .returning();
    if (gone) await syncIncome(tx, userId);
    return gone;
  });
  revalidatePath("/", "layout");
  return row ? undoToken(userId, "fixedIncome", row) : null;
}

export async function addExpense(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const parsed = expenseSchema.safeParse({
    name: formData.get("name"),
    amount: formData.get("amount"),
    frequency: formData.get("frequency"),
  });
  if (!parsed.success) return fail(parsed);
  const when = parseWhen(parsed.data.frequency, formData);
  if (!when.success) return fail(when);

  await ensureSnapshots(userId);

  // Append at the end of this user's list.
  const [{ next } = { next: 0 }] = await db
    .select({ next: sql<number>`coalesce(max(${expenses.position}), -1) + 1` })
    .from(expenses)
    .where(eq(expenses.userId, userId));

  await db.insert(expenses).values({
    userId,
    name: parsed.data.name,
    amount: parsed.data.amount.toFixed(2),
    frequency: parsed.data.frequency,
    ...when.data,
    shared: formData.get("shared") === "on",
    position: next,
  });

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateExpense(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return fail(id);

  const parsed = expenseSchema.safeParse({
    name: formData.get("name"),
    amount: formData.get("amount"),
    frequency: formData.get("frequency"),
  });
  if (!parsed.success) return fail(parsed);

  const when = parseWhen(parsed.data.frequency, formData);
  if (!when.success) return fail(when);

  await ensureSnapshots(userId);

  const mine = and(eq(expenses.id, id.data.id), eq(expenses.userId, userId));
  const [before] = await db.select().from(expenses).where(mine);
  const [after] = await db
    .update(expenses)
    .set({
      name: parsed.data.name,
      amount: parsed.data.amount.toFixed(2),
      frequency: parsed.data.frequency,
      ...when.data,
      // Only when the form offers it.
      ...(formData.has("canShare") ? { shared: formData.get("shared") === "on" } : {}),
    })
    .where(mine)
    .returning();
  if (
    before &&
    after &&
    (before.payDay !== after.payDay ||
      before.nextDue !== after.nextDue ||
      before.frequency !== after.frequency)
  ) {
    await moveCost(userId, after, before.amount);
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

/** Save what's actually set aside for non-monthly bills. */
export async function setReserveBalance(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const parsed = reserveBalanceSchema.safeParse({
    reserveBalance: formData.get("reserveBalance"),
  });
  if (!parsed.success) return fail(parsed);

  const value = parsed.data.reserveBalance.toFixed(2);
  await db
    .insert(settings)
    .values({ userId, reserveBalance: value })
    .onConflictDoUpdate({
      target: settings.userId,
      set: { reserveBalance: value },
    });

  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Move one expense up or down in this user's list.
 *
 * Rather than swapping two position values, this renumbers the whole list
 * 0..n-1 in its new order. Older rows can share a position (the column defaults
 * to 0) or have gaps after deletes, and a plain swap misbehaves on ties — a
 * renumber always lands in a consistent state. Only rows whose position
 * actually changed are written.
 */
export async function moveExpense(formData: FormData): Promise<void> {
  const userId = await requireUser();

  const parsed = moveSchema.safeParse({
    id: formData.get("id"),
    direction: formData.get("direction"),
  });
  if (!parsed.success) return;

  await db.transaction(async (tx) => {
    const rows = await tx
      .select({ id: expenses.id, position: expenses.position })
      .from(expenses)
      .where(eq(expenses.userId, userId))
      .orderBy(asc(expenses.position), asc(expenses.id));

    const from = rows.findIndex((r) => r.id === parsed.data.id);
    if (from < 0) return; // not this user's row (or already gone)

    const to = parsed.data.direction === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= rows.length) return; // already at the edge

    [rows[from], rows[to]] = [rows[to], rows[from]];

    // Sequential, not Promise.all: a transaction is one connection.
    for (const [index, row] of rows.entries()) {
      if (row.position === index) continue;
      await tx
        .update(expenses)
        .set({ position: index })
        .where(and(eq(expenses.id, row.id), eq(expenses.userId, userId)));
    }
  });

  revalidatePath("/", "layout");
}

/**
 * Deletes return an undo token for the toast's "Ongedaan maken" (lib/undo.ts),
 * or null when nothing was deleted.
 */
export async function deleteExpense(formData: FormData): Promise<string | null> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return null;

  await ensureSnapshots(userId);

  // Its automatic transfer goes along; keep it for the undo.
  const [rule] = await db
    .select()
    .from(wealthRules)
    .where(and(eq(wealthRules.expenseId, id.data.id), eq(wealthRules.userId, userId)));
  const [row] = await db
    .delete(expenses)
    .where(and(eq(expenses.id, id.data.id), eq(expenses.userId, userId)))
    .returning();
  revalidatePath("/", "layout");
  return row ? undoToken(userId, "expense", row, rule) : null;
}

/** Put back what a delete removed, from the token that delete returned. */
export async function restoreDeleted(token: string): Promise<boolean> {
  const userId = await requireUser();
  if (typeof token !== "string" || token.length > 8000) return false;

  // Like any other change to the recurring costs: freeze finished months first.
  await ensureSnapshots(userId);
  const ok = await restoreFromToken(userId, token);
  if (ok) await db.transaction((tx) => syncIncome(tx, userId));
  revalidatePath("/", "layout");
  return ok;
}

/**
 * Recalculate a finished month from today's income and recurring costs — for
 * when it was frozen with amounts that were already out of date.
 */
export async function refreezeMonth(formData: FormData): Promise<void> {
  const userId = await requireUser();

  const month = formData.get("month");
  if (!isMonthKey(month)) return;

  await refreeze(userId, month);
  revalidatePath("/", "layout");
}

/** Add a one-off cost to a specific month. */
export async function addOneTimeExpense(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const parsed = oneTimeSchema.safeParse({
    name: formData.get("name"),
    amount: formData.get("amount"),
    date: formData.get("date"),
  });
  if (!parsed.success) return fail(parsed);

  await db.insert(oneTimeExpenses).values({
    userId,
    month: parsed.data.month,
    entryDate: parsed.data.date,
    name: parsed.data.name,
    amount: parsed.data.amount.toFixed(2),
    shared: formData.get("shared") === "on",
  });

  revalidatePath("/", "layout");
  return { ok: true, notice: await budgetNotice(userId, parsed.data.month, parsed.data.name) };
}

/**
 * After a one-off cost is added: where its budget (same name, like the meters)
 * now stands that month. Undefined when the name has no budget.
 */
async function budgetNotice(
  userId: number,
  month: string,
  name: string,
): Promise<Notice | undefined> {
  // The budget of the cost's category ("Lidl" may count toward "Boodschappen").
  const links = await getCategoryLinks(userId);
  const [budget] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.userId, userId), eq(budgets.key, quickAddKey(categoryOf(name, links)))));
  if (!budget) return undefined;

  const entries = await db
    .select({ name: oneTimeExpenses.name, amount: oneTimeExpenses.amount })
    .from(oneTimeExpenses)
    .where(and(eq(oneTimeExpenses.userId, userId), eq(oneTimeExpenses.month, month)));
  const [b] = budgetProgress(
    [{ id: budget.id, name: budget.name, key: budget.key, amount: Number(budget.amount) }],
    inCategories(
      entries.map((e) => ({ name: e.name, amount: Number(e.amount) })),
      links,
    ),
  );

  if (b.state === "over") {
    return { tone: "danger", text: `${b.name}: ${formatEUR(-b.remaining)} over budget` };
  }
  if (b.state === "near") {
    return {
      tone: "warning",
      text: `${b.name} is bijna op: nog ${formatEUR(b.remaining)} van ${formatEUR(b.amount)}`,
    };
  }
  return {
    tone: "info",
    text: `${b.name}: nog ${formatEUR(b.remaining)} van ${formatEUR(b.amount)}`,
  };
}

/**
 * Change a one-off cost's name, amount or date. The month follows the date,
 * so re-dating an entry moves it to that month.
 */
export async function updateOneTimeExpense(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return fail(id);

  const parsed = oneTimeSchema.safeParse({
    name: formData.get("name"),
    amount: formData.get("amount"),
    date: formData.get("date"),
  });
  if (!parsed.success) return fail(parsed);

  await db
    .update(oneTimeExpenses)
    .set({
      month: parsed.data.month,
      entryDate: parsed.data.date,
      name: parsed.data.name,
      amount: parsed.data.amount.toFixed(2),
      ...noteFrom(formData),
      // Only when the form offers it.
      ...(formData.has("canShare") ? { shared: formData.get("shared") === "on" } : {}),
    })
    .where(
      and(eq(oneTimeExpenses.id, id.data.id), eq(oneTimeExpenses.userId, userId)),
    );

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteOneTimeExpense(formData: FormData): Promise<string | null> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return null;

  const [row] = await db
    .delete(oneTimeExpenses)
    .where(
      and(eq(oneTimeExpenses.id, id.data.id), eq(oneTimeExpenses.userId, userId)),
    )
    .returning();
  revalidatePath("/", "layout");
  return row ? undoToken(userId, "oneTimeExpense", row) : null;
}

/** Add one-off income (holiday pay, a refund…) to a specific month. */
export async function addOneTimeIncome(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const parsed = oneTimeSchema.safeParse({
    name: formData.get("name"),
    amount: formData.get("amount"),
    date: formData.get("date"),
  });
  if (!parsed.success) return fail(parsed);

  await db.insert(oneTimeIncomes).values({
    userId,
    month: parsed.data.month,
    entryDate: parsed.data.date,
    name: parsed.data.name,
    amount: parsed.data.amount.toFixed(2),
  });

  revalidatePath("/", "layout");
  return { ok: true };
}

/** Change one-off income's name, amount or date (the month follows the date). */
export async function updateOneTimeIncome(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return fail(id);

  const parsed = oneTimeSchema.safeParse({
    name: formData.get("name"),
    amount: formData.get("amount"),
    date: formData.get("date"),
  });
  if (!parsed.success) return fail(parsed);

  await db
    .update(oneTimeIncomes)
    .set({
      month: parsed.data.month,
      entryDate: parsed.data.date,
      name: parsed.data.name,
      amount: parsed.data.amount.toFixed(2),
      ...noteFrom(formData),
    })
    .where(
      and(eq(oneTimeIncomes.id, id.data.id), eq(oneTimeIncomes.userId, userId)),
    );

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteOneTimeIncome(formData: FormData): Promise<string | null> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return null;

  const [row] = await db
    .delete(oneTimeIncomes)
    .where(
      and(eq(oneTimeIncomes.id, id.data.id), eq(oneTimeIncomes.userId, userId)),
    )
    .returning();
  revalidatePath("/", "layout");
  return row ? undoToken(userId, "oneTimeIncome", row) : null;
}

/**
 * Set a monthly budget for a category of one-time costs. Saving a name that
 * already has a budget (ignoring case) replaces its amount, so the same form
 * adds and edits.
 */
export async function saveBudget(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const parsed = budgetSchema.safeParse({
    name: formData.get("name"),
    amount: formData.get("amount"),
  });
  if (!parsed.success) return fail(parsed);

  const value = parsed.data.amount.toFixed(2);
  await db
    .insert(budgets)
    .values({
      userId,
      name: parsed.data.name,
      key: quickAddKey(parsed.data.name),
      amount: value,
    })
    .onConflictDoUpdate({
      target: [budgets.userId, budgets.key],
      set: { amount: value, name: parsed.data.name },
    });

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteBudget(formData: FormData): Promise<string | null> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return null;

  const [row] = await db
    .delete(budgets)
    .where(and(eq(budgets.id, id.data.id), eq(budgets.userId, userId)))
    .returning();
  revalidatePath("/", "layout");
  return row ? undoToken(userId, "budget", row) : null;
}

/**
 * Save one of the account's own quick-add buttons. Refuses a name that already
 * exists in that category — built-in or custom, ignoring case — so the button
 * row never shows the same label twice.
 */
export async function addQuickAdd(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const userId = await requireUser();

  const parsed = quickAddSchema.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
    frequency: formData.get("frequency") ?? undefined,
  });
  if (!parsed.success) return fail(parsed);

  const { kind, name } = parsed.data;
  const key = quickAddKey(name);

  const [existing, hidden] = await Promise.all([
    db
      .select({ name: quickAdds.name })
      .from(quickAdds)
      .where(and(eq(quickAdds.userId, userId), eq(quickAdds.kind, kind))),
    db
      .select({ name: hiddenQuickAdds.name })
      .from(hiddenQuickAdds)
      .where(
        and(eq(hiddenQuickAdds.userId, userId), eq(hiddenQuickAdds.kind, kind)),
      ),
  ]);

  // A hidden built-in would otherwise just say "already exists" while being
  // nowhere to be seen — point at the way back instead.
  if (hidden.some((h) => quickAddKey(h.name) === key)) {
    return {
      error: "Die standaardknop is verborgen. Zet hem terug via “verborgen”.",
    };
  }

  const taken = new Set(
    [...BUILT_IN_QUICK_ADDS[kind], ...existing].map((q) => quickAddKey(q.name)),
  );
  if (taken.has(key)) {
    return { error: "Die snelknop bestaat al." };
  }

  await db.insert(quickAdds).values({
    userId,
    kind,
    name,
    frequency: kind === "recurring" ? parsed.data.frequency : null,
  });

  revalidatePath("/", "layout");
  return { ok: true };
}

export async function deleteQuickAdd(formData: FormData): Promise<void> {
  const userId = await requireUser();

  const id = idSchema.safeParse({ id: formData.get("id") });
  if (!id.success) return;

  await db
    .delete(quickAdds)
    .where(and(eq(quickAdds.id, id.data.id), eq(quickAdds.userId, userId)));
  revalidatePath("/", "layout");
}

/** Hide a built-in quick-add for this account. Hiding twice is a no-op. */
export async function hideQuickAdd(formData: FormData): Promise<void> {
  const userId = await requireUser();

  const parsed = builtInSchema.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
  });
  if (!parsed.success) return;

  await db
    .insert(hiddenQuickAdds)
    .values({ userId, kind: parsed.data.kind, name: parsed.data.name })
    .onConflictDoNothing();
  revalidatePath("/", "layout");
}

/** Bring a hidden built-in quick-add back. */
export async function restoreQuickAdd(formData: FormData): Promise<void> {
  const userId = await requireUser();

  const parsed = quickAddRefSchema.safeParse({
    kind: formData.get("kind"),
    name: formData.get("name"),
  });
  if (!parsed.success) return;

  await db
    .delete(hiddenQuickAdds)
    .where(
      and(
        eq(hiddenQuickAdds.userId, userId),
        eq(hiddenQuickAdds.kind, parsed.data.kind),
        eq(hiddenQuickAdds.name, parsed.data.name),
      ),
    );
  revalidatePath("/", "layout");
}

/**
 * Choose newest-first or oldest-first for one dated list, remembered in a
 * cookie. Sets an explicit order (not a toggle), so a double click is harmless.
 */
export async function setListSort(formData: FormData): Promise<void> {
  await requireUser();

  const list = formData.get("list");
  const order = formData.get("order");
  if (!isSortableList(list) || (order !== "newest" && order !== "oldest")) return;

  const store = await cookies();
  const oldestFirst = parseOldestFirst(store.get(SORT_COOKIE)?.value);
  if (order === "oldest") oldestFirst.add(list);
  else oldestFirst.delete(list);

  store.set(SORT_COOKIE, serializeOldestFirst(oldestFirst), {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}

const layoutSchema = z.discriminatedUnion("op", [
  z.object({
    op: z.enum(["up", "down", "toggle"]),
    section: z.enum(PLANNER_SECTIONS),
  }),
  z.object({ op: z.literal("reset") }),
]);

/**
 * Change the planner's section layout for this account: move a section one
 * place, show/hide it, or go back to the default. Each click is one small
 * read-modify-write, like reordering recurring costs.
 */
export async function updatePlannerLayout(formData: FormData): Promise<void> {
  const userId = await requireUser();

  const parsed = layoutSchema.safeParse({
    op: formData.get("op"),
    section: formData.get("section") ?? undefined,
  });
  if (!parsed.success) return;

  const [row] = await db
    .select({ plannerLayout: settings.plannerLayout })
    .from(settings)
    .where(eq(settings.userId, userId));

  const next =
    parsed.data.op === "reset"
      ? DEFAULT_LAYOUT
      : editLayout(parseLayout(row?.plannerLayout), parsed.data.section, parsed.data.op);

  await db
    .insert(settings)
    .values({ userId, plannerLayout: next })
    .onConflictDoUpdate({ target: settings.userId, set: { plannerLayout: next } });

  revalidatePath("/", "layout");
}

export async function logout(): Promise<void> {
  await endSession();
  redirect("/login");
}

/** Hide the month recap on the planner for the month it is about. */
export async function dismissRecap(formData: FormData): Promise<void> {
  await requireUser();
  const month = formData.get("month");
  if (!isMonthKey(month)) return;
  (await cookies()).set(RECAP_COOKIE, month, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
  revalidatePath("/", "layout");
}

// ── Categories ──────────────────────────────────────────────────────────

const linkSchema = z.object({
  name: z.string().trim().min(1, "Vul een naam in.").max(120),
  category: z.string().trim().min(1, "Kies een categorie.").max(120),
});

/**
 * Put a cost name in a category ("Lidl" → "Boodschappen"), or move it to
 * another one. Kept one level deep: linking to a name that is itself in a
 * category uses that category instead, and names that were in the moved name
 * (it was a category) move along with it.
 */
export async function linkCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const parsed = linkSchema.safeParse({
    name: formData.get("name"),
    category: formData.get("category"),
  });
  if (!parsed.success) return fail(parsed);

  const nameKey = quickAddKey(parsed.data.name);
  const existing = await db.select().from(categoryLinks).where(eq(categoryLinks.userId, userId));
  let category = parsed.data.category;
  const parent = existing.find((l) => l.key === quickAddKey(category));
  if (parent) category = parent.category;
  if (quickAddKey(category) === nameKey) {
    return { error: "Een naam kan niet in zijn eigen categorie." };
  }

  await db
    .insert(categoryLinks)
    .values({ userId, key: nameKey, category })
    .onConflictDoUpdate({
      target: [categoryLinks.userId, categoryLinks.key],
      set: { category },
    });
  // It is a name in a category now, not an empty category of its own.
  await db
    .delete(categories)
    .where(and(eq(categories.userId, userId), eq(categories.key, nameKey)));
  // Names that pointed at this name now point at its new category.
  const children = existing.filter((l) => quickAddKey(l.category) === nameKey);
  for (const child of children) {
    await db.update(categoryLinks).set({ category }).where(eq(categoryLinks.id, child.id));
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

/** Take a name out of its category, so it counts as itself again. */
export async function unlinkCategory(formData: FormData): Promise<void> {
  const userId = await requireUser();
  const key = z.string().min(1).max(120).safeParse(formData.get("key"));
  if (!key.success) return;
  await db
    .delete(categoryLinks)
    .where(and(eq(categoryLinks.userId, userId), eq(categoryLinks.key, key.data)));
  revalidatePath("/", "layout");
}

const categoryNameSchema = z.string().trim().min(1, "Vul een naam in.").max(120);

/** Every category the account has, by key: link targets, budgets, empty ones. */
async function categoryKeys(userId: number) {
  const [links, budgetRows, own] = await Promise.all([
    db.select().from(categoryLinks).where(eq(categoryLinks.userId, userId)),
    db.select().from(budgets).where(eq(budgets.userId, userId)),
    db.select().from(categories).where(eq(categories.userId, userId)),
  ]);
  const keys = new Set([
    ...links.map((l) => quickAddKey(l.category)),
    ...budgetRows.map((b) => b.key),
    ...own.map((c) => c.key),
  ]);
  return { keys, links };
}

/** A new, empty category: names can be dragged into it afterwards. */
export async function createCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const parsed = categoryNameSchema.safeParse(formData.get("name"));
  if (!parsed.success) return fail(parsed);
  const name = parsed.data;
  const key = quickAddKey(name);

  const { keys, links } = await categoryKeys(userId);
  if (keys.has(key)) return { error: `De categorie ${name} bestaat al.` };
  const member = links.find((l) => l.key === key);
  if (member) return { error: `${name} zit al in ${member.category}.` };

  await db.insert(categories).values({ userId, name, key });
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Rename a category everywhere: the names in it, its budget, and the empty-
 * category row. Costs that carry the old name itself keep counting toward it
 * (they get linked to the new name).
 */
export async function renameCategory(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const from = categoryNameSchema.safeParse(formData.get("from"));
  const to = categoryNameSchema.safeParse(formData.get("name"));
  if (!from.success) return fail(from);
  if (!to.success) return fail(to);
  const oldKey = quickAddKey(from.data);
  const name = to.data;
  const newKey = quickAddKey(name);
  const sameKey = oldKey === newKey;

  const { keys, links } = await categoryKeys(userId);
  if (!keys.has(oldKey)) return { error: "Die categorie bestaat niet meer." };
  if (!sameKey) {
    if (keys.has(newKey)) return { error: `Er is al een categorie ${name}.` };
    const member = links.find((l) => l.key === newKey);
    if (member) return { error: `${name} zit al in ${member.category}.` };
  }

  // The names in it.
  for (const l of links.filter((l) => quickAddKey(l.category) === oldKey)) {
    await db.update(categoryLinks).set({ category: name }).where(eq(categoryLinks.id, l.id));
  }
  // Its budget.
  await db
    .update(budgets)
    .set({ name, key: newKey })
    .where(and(eq(budgets.userId, userId), eq(budgets.key, oldKey)));
  // The empty-category row, if there was one.
  await db
    .update(categories)
    .set({ name, key: newKey })
    .where(and(eq(categories.userId, userId), eq(categories.key, oldKey)));

  // Costs named after the old category keep belonging to it.
  if (!sameKey) {
    const [oneOff, recurring] = await Promise.all([
      db
        .select({ name: oneTimeExpenses.name })
        .from(oneTimeExpenses)
        .where(eq(oneTimeExpenses.userId, userId)),
      db.select({ name: expenses.name }).from(expenses).where(eq(expenses.userId, userId)),
    ]);
    if ([...oneOff, ...recurring].some((r) => quickAddKey(r.name) === oldKey)) {
      await db
        .insert(categoryLinks)
        .values({ userId, key: oldKey, category: name })
        .onConflictDoUpdate({
          target: [categoryLinks.userId, categoryLinks.key],
          set: { category: name },
        });
    }
  }

  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * Remove a category: the names in it count as themselves again. A category
 * with a budget stays as long as the budget does (delete that on the planner).
 */
export async function deleteCategory(formData: FormData): Promise<void> {
  const userId = await requireUser();
  const parsed = categoryNameSchema.safeParse(formData.get("category"));
  if (!parsed.success) return;
  const key = quickAddKey(parsed.data);
  const links = await db.select().from(categoryLinks).where(eq(categoryLinks.userId, userId));
  for (const l of links.filter((l) => quickAddKey(l.category) === key)) {
    await db.delete(categoryLinks).where(eq(categoryLinks.id, l.id));
  }
  await db.delete(categories).where(and(eq(categories.userId, userId), eq(categories.key, key)));
  revalidatePath("/", "layout");
}
