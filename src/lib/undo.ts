import "server-only";
import { db } from "@/db";
import { budgets, expenses, oneTimeExpenses, oneTimeIncomes } from "@/db/schema";
import { seal, unseal } from "./session";

/**
 * Undo for deletes. A delete action hands the client a token holding the
 * deleted row, signed with the app secret; "Ongedaan maken" sends it back and
 * the row is put back as it was — same id, so it returns to its old place in
 * every list. Nothing is kept on the server, and a token only works for the
 * account that made it, within UNDO_WINDOW.
 */

const TABLES = {
  expense: expenses,
  oneTimeExpense: oneTimeExpenses,
  oneTimeIncome: oneTimeIncomes,
  budget: budgets,
} as const;

export type UndoKind = keyof typeof TABLES;

/** How long after the delete the token still works (the toast is shorter). */
const UNDO_WINDOW_MS = 10 * 60 * 1000;

interface Payload {
  u: number;
  k: UndoKind;
  t: number;
  r: Record<string, unknown>;
}

/** Wrap a just-deleted row (from `.returning()`) in a signed undo token. */
export function undoToken(userId: number, kind: UndoKind, row: object): string {
  const payload: Payload = { u: userId, k: kind, t: Date.now(), r: { ...row } };
  return seal(Buffer.from(JSON.stringify(payload)).toString("base64url"));
}

/**
 * Put the row in `token` back. Returns false for a token that is forged,
 * expired, or another account's — or when the row can't go back (its id or,
 * for a budget, its name has been taken since).
 */
export async function restoreFromToken(userId: number, token: string): Promise<boolean> {
  const value = unseal(token);
  if (value === null) return false;

  let payload: Payload;
  try {
    payload = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
  } catch {
    return false;
  }
  if (payload.u !== userId || !(payload.k in TABLES)) return false;
  if (Date.now() - payload.t > UNDO_WINDOW_MS) return false;

  // JSON turned the timestamp into a string; the row is otherwise as deleted.
  const row = {
    ...payload.r,
    userId,
    createdAt: new Date(String(payload.r.createdAt)),
  };
  const table = TABLES[payload.k];
  const inserted = await db
    .insert(table)
    // The row came out of this very table, signed by us.
    .values(row as typeof table.$inferInsert)
    .onConflictDoNothing()
    .returning({ id: table.id });
  return inserted.length > 0;
}
