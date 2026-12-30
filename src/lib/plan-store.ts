import "server-only";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { oneTimeExpenses, tasks } from "@/db/schema";
import { todayKey, type DayKey } from "./month";
import { isDone, nextDue, toTask } from "./plans";

export interface TickResult {
  ok: boolean;
  title?: string;
  /** The day a repeating one comes back. */
  next?: DayKey;
  /** What was booked as a cost. */
  cost?: number;
}

/**
 * Tick a task off. One with a price becomes a one-time cost of today; a
 * repeating one moves on to its next day. `due` is the day it was seen on, so
 * a second tap doesn't skip a turn.
 */
export async function tickTask(userId: number, taskId: number, due: DayKey | null): Promise<TickResult> {
  const today = todayKey();
  return db.transaction(async (tx): Promise<TickResult> => {
    const mine = and(eq(tasks.id, taskId), eq(tasks.userId, userId));
    const [row] = await tx.select().from(tasks).where(mine).for("update");
    if (!row || row.dueDay !== due || isDone(toTask(row))) return { ok: false };
    const task = toTask(row);
    const next = nextDue(task, today);
    let expenseId: number | null = null;
    if (task.amount) {
      const [cost] = await tx
        .insert(oneTimeExpenses)
        .values({ userId, month: today.slice(0, 7), entryDate: today, name: task.title, amount: task.amount.toFixed(2) })
        .returning({ id: oneTimeExpenses.id });
      expenseId = cost.id;
    }
    await tx.update(tasks).set({ doneOn: today, doneDue: row.dueDay, dueDay: next ?? row.dueDay, expenseId }).where(mine);
    return { ok: true, title: task.title, next: next ?? undefined, cost: task.amount ?? undefined };
  });
}
