"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { wealthAccounts, wealthBalances } from "@/db/schema";
import { isDayKey, todayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { parseBalance, WEALTH_KIND_KEYS } from "@/lib/wealth";

export interface WealthState {
  error?: string;
  ok?: boolean;
}

const id = z.coerce.number().int().positive();
const name = z.string().trim().min(1, "Vul een naam in.").max(80, "Maximaal 80 tekens.");
const balance = z.object({
  amount: z
    .string()
    .transform(parseBalance)
    .refine((v) => v !== null, "Ongeldig bedrag.")
    .transform((v) => v as number)
    .refine((v) => Math.abs(v) < 1e10, "Dat bedrag is te groot."),
  day: z
    .string()
    .refine(isDayKey, "Kies een geldige datum.")
    .refine((d) => d <= todayKey(), "De datum mag niet in de toekomst liggen."),
});

const NEGATIVE_DEBT = "Vul het bedrag van een schuld in zonder minteken.";
const firstError = (e: z.ZodError) => e.issues[0]?.message ?? "Er ging iets mis.";

/** A new account, together with its first balance. */
export async function addAccount(_prev: WealthState, formData: FormData): Promise<WealthState> {
  const userId = await requireUser();
  const parsed = balance
    .extend({ name, kind: z.enum(WEALTH_KIND_KEYS) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const d = parsed.data;
  if (d.kind === "schuld" && d.amount < 0) return { error: NEGATIVE_DEBT };

  await db.transaction(async (tx) => {
    const [account] = await tx
      .insert(wealthAccounts)
      .values({ userId, name: d.name, kind: d.kind })
      .returning({ id: wealthAccounts.id });
    await tx
      .insert(wealthBalances)
      .values({ accountId: account.id, day: d.day, amount: d.amount.toFixed(2) });
  });
  revalidatePath("/vermogen");
  return { ok: true };
}

/** What is on an account on a day; a second balance for the same day replaces it. */
export async function saveBalance(_prev: WealthState, formData: FormData): Promise<WealthState> {
  const userId = await requireUser();
  const parsed = balance.extend({ accountId: id }).safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  const { accountId, day, amount } = parsed.data;
  const [account] = await db
    .select({ kind: wealthAccounts.kind })
    .from(wealthAccounts)
    .where(and(eq(wealthAccounts.id, accountId), eq(wealthAccounts.userId, userId)));
  if (!account) return { error: "Deze rekening bestaat niet meer." };
  if (account.kind === "schuld" && amount < 0) return { error: NEGATIVE_DEBT };

  await db
    .insert(wealthBalances)
    .values({ accountId, day, amount: amount.toFixed(2) })
    .onConflictDoUpdate({
      target: [wealthBalances.accountId, wealthBalances.day],
      set: { amount: amount.toFixed(2), savedAt: sql`now()` },
    });
  revalidatePath("/vermogen");
  return { ok: true };
}

/** The name and, for things that lose or gain value, how much a year. */
export async function editAccount(_prev: WealthState, formData: FormData): Promise<WealthState> {
  const userId = await requireUser();
  const parsed = z
    .object({
      accountId: id,
      name,
      yearlyChange: z
        .string()
        .transform((v) => (v.trim() === "" ? null : Number(v.replace("%", "").replace("−", "-").replace(",", ".").trim())))
        .refine((v) => v === null || (v > -100 && v <= 100), "Vul een percentage in tussen -99 en 100.")
        .optional(),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: firstError(parsed.error) };
  await db
    .update(wealthAccounts)
    .set({
      name: parsed.data.name,
      ...(parsed.data.yearlyChange === undefined
        ? {}
        : { yearlyChange: parsed.data.yearlyChange === null ? null : String(parsed.data.yearlyChange) }),
    })
    .where(and(eq(wealthAccounts.id, parsed.data.accountId), eq(wealthAccounts.userId, userId)));
  revalidatePath("/vermogen");
  return { ok: true };
}

export async function deleteBalance(formData: FormData): Promise<void> {
  const userId = await requireUser();
  const own = db
    .select({ id: wealthAccounts.id })
    .from(wealthAccounts)
    .where(eq(wealthAccounts.userId, userId));
  await db
    .delete(wealthBalances)
    .where(and(eq(wealthBalances.id, id.parse(formData.get("id"))), inArray(wealthBalances.accountId, own)));
  revalidatePath("/vermogen");
}

/** Removes the account and all its balances. */
export async function deleteAccount(formData: FormData): Promise<void> {
  const userId = await requireUser();
  await db
    .delete(wealthAccounts)
    .where(and(eq(wealthAccounts.id, id.parse(formData.get("id"))), eq(wealthAccounts.userId, userId)));
  revalidatePath("/vermogen");
}
