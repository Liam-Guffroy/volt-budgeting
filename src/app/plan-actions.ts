"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { appointments, birthdays, oneTimeExpenses, tasks } from "@/db/schema";
import { formatEUR, nearDay } from "@/lib/format";
import { isDayKey, todayKey, type DayKey } from "@/lib/month";
import { isDone, nextBirthday, nextDue, REPEAT_KEYS, toBirthday, toTask } from "@/lib/plans";
import { asPlan } from "@/lib/quick-plan";
import { requireUser } from "@/lib/session";
import { undoToken } from "@/lib/undo";
import type { FormState } from "./actions";

/** Tasks, appointments and birthdays: everything here is the signed-in account's own. */

const refresh = () => revalidatePath("/", "layout");
const empty = (v: unknown) => (v === "" || v === undefined || v === null ? null : v);
const name = (message: string) => z.string().trim().min(1, message).max(120, "Hoogstens 120 tekens.");
const text = (max: number) => z.preprocess(empty, z.string().trim().max(max, `Hoogstens ${max} tekens.`).nullable());
const time = z.preprocess(empty, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vul een uur in, zoals 14:30.").nullable());
const repeat = z.preprocess(empty, z.enum(REPEAT_KEYS, { message: "Kies hoe vaak." }).nullable());
const money = z.preprocess(
  (v) => (typeof v === "string" && v.trim() ? Number(v.replace(/[\s€]/g, "").replace(",", ".")) : null),
  z
    .number({ invalid_type_error: "Ongeldig bedrag." })
    .positive("Bedrag moet groter zijn dan nul.")
    .max(9_999_999, "Ongeldig bedrag.")
    .nullable(),
);
const day = z.string({ invalid_type_error: "Kies een dag.", required_error: "Kies een dag." }).refine(isDayKey, "Kies een dag.");
const id = z.coerce.number().int().positive();

const taskSchema = z
  .object({ title: name("Vul in wat je moet doen."), date: z.preprocess(empty, day.nullable()), repeat, amount: money, note: text(1000) })
  .refine((t) => t.repeat === null || t.date !== null, { message: "Kies een dag om vanaf te tellen." });
const appointmentSchema = z
  .object({ title: name("Vul een naam in."), date: day, time, endTime: time, place: text(200), repeat, note: text(1000) })
  .refine((a) => a.endTime === null || (a.time !== null && a.endTime > a.time), { message: "Het einde moet na het begin komen." });
const birthdaySchema = z
  .object({
    name: name("Vul een naam in."),
    day: z.coerce.number().int().min(1, "Kies een dag.").max(31),
    month: z.coerce.number().int().min(1, "Kies een maand.").max(12),
    year: z.preprocess(empty, z.coerce.number({ invalid_type_error: "Ongeldig jaar." }).int("Ongeldig jaar.").min(1900, "Ongeldig jaar.").nullable()),
    gift: money,
  })
  // 2000 had a 29 February, so that one is allowed without a year.
  .refine((b) => isDayKey(dayOf(b.year ?? 2000, b.month, b.day)), { message: "Die dag bestaat niet." })
  .refine((b) => b.year === null || dayOf(b.year, b.month, b.day) <= todayKey(), { message: "Die geboortedag moet nog komen." });

const dayOf = (y: number, m: number, d: number): DayKey => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const failed = (e: z.ZodError): FormState => ({ error: e.issues[0]?.message ?? "Er ging iets mis." });
const GONE: FormState = { error: "Dit bestaat niet meer. Vernieuw de pagina." };

// ---- Tasks

export async function saveTask(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const parsed = taskSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return failed(parsed.error);
  const { title, date, repeat, amount, note } = parsed.data;
  const values = { title, note, dueDay: date, repeat, amount: amount?.toFixed(2) ?? null };
  if (!formData.get("id")) {
    await db.insert(tasks).values({ userId, ...values, anchorDay: date });
  } else {
    const mine = and(eq(tasks.id, id.parse(formData.get("id"))), eq(tasks.userId, userId));
    const [old] = await db.select().from(tasks).where(mine);
    if (!old) return GONE;
    // Only another day or rhythm starts counting anew.
    const same = old.dueDay === date && old.repeat === repeat;
    await db.update(tasks).set({ ...values, anchorDay: same ? old.anchorDay : date }).where(mine);
  }
  refresh();
  return { ok: true };
}

export async function deleteTask(formData: FormData): Promise<string | null> {
  const userId = await requireUser();
  const [row] = await db
    .delete(tasks)
    .where(and(eq(tasks.id, id.parse(formData.get("id"))), eq(tasks.userId, userId)))
    .returning();
  refresh();
  return row ? undoToken(userId, "task", row) : null;
}

export interface TickResult {
  ok: boolean;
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
export async function completeTask(input: { id: number; due: DayKey | null }): Promise<TickResult> {
  const userId = await requireUser();
  const taskId = id.parse(input.id);
  const today = todayKey();
  const result = await db.transaction(async (tx): Promise<TickResult> => {
    const mine = and(eq(tasks.id, taskId), eq(tasks.userId, userId));
    const [row] = await tx.select().from(tasks).where(mine).for("update");
    if (!row || row.dueDay !== input.due || isDone(toTask(row))) return { ok: false };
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
    return { ok: true, next: next ?? undefined, cost: task.amount ?? undefined };
  });
  refresh();
  return result;
}

/** Undo the last tick, with the cost it booked. */
export async function reopenTask(taskId: number): Promise<boolean> {
  const userId = await requireUser();
  const ok = await db.transaction(async (tx) => {
    const mine = and(eq(tasks.id, id.parse(taskId)), eq(tasks.userId, userId));
    const [row] = await tx.select().from(tasks).where(mine).for("update");
    if (!row?.doneOn) return false;
    await tx.update(tasks).set({ doneOn: null, doneDue: null, dueDay: row.doneDue, expenseId: null }).where(mine);
    if (row.expenseId) {
      await tx.delete(oneTimeExpenses).where(and(eq(oneTimeExpenses.id, row.expenseId), eq(oneTimeExpenses.userId, userId)));
    }
    return true;
  });
  refresh();
  return ok;
}

// ---- Appointments

export async function saveAppointment(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const parsed = appointmentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return failed(parsed.error);
  const { date, ...values } = parsed.data;
  if (!formData.get("id")) {
    await db.insert(appointments).values({ userId, day: date, ...values });
  } else {
    const changed = await db
      .update(appointments)
      .set({ day: date, ...values })
      .where(and(eq(appointments.id, id.parse(formData.get("id"))), eq(appointments.userId, userId)))
      .returning({ id: appointments.id });
    if (changed.length === 0) return GONE;
  }
  refresh();
  return { ok: true };
}

export async function deleteAppointment(formData: FormData): Promise<string | null> {
  const userId = await requireUser();
  const [row] = await db
    .delete(appointments)
    .where(and(eq(appointments.id, id.parse(formData.get("id"))), eq(appointments.userId, userId)))
    .returning();
  refresh();
  return row ? undoToken(userId, "appointment", row) : null;
}

// ---- Birthdays

export async function saveBirthday(_prev: FormState, formData: FormData): Promise<FormState> {
  const userId = await requireUser();
  const parsed = birthdaySchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return failed(parsed.error);
  const { name, day, month, year, gift } = parsed.data;
  const values = { name, month, dayOfMonth: day, year, giftAmount: gift?.toFixed(2) ?? null };
  if (!formData.get("id")) {
    await db.insert(birthdays).values({ userId, ...values });
  } else {
    const changed = await db
      .update(birthdays)
      .set(values)
      .where(and(eq(birthdays.id, id.parse(formData.get("id"))), eq(birthdays.userId, userId)))
      .returning({ id: birthdays.id });
    if (changed.length === 0) return GONE;
  }
  refresh();
  return { ok: true };
}

export async function deleteBirthday(formData: FormData): Promise<string | null> {
  const userId = await requireUser();
  const [row] = await db
    .delete(birthdays)
    .where(and(eq(birthdays.id, id.parse(formData.get("id"))), eq(birthdays.userId, userId)))
    .returning();
  refresh();
  return row ? undoToken(userId, "birthday", row) : null;
}

/** The present is bought: book it today and stop expecting it. Returns the cost's id, to undo. */
export async function buyGift(birthdayId: number): Promise<number | null> {
  const userId = await requireUser();
  const today = todayKey();
  const cost = await db.transaction(async (tx) => {
    const mine = and(eq(birthdays.id, id.parse(birthdayId)), eq(birthdays.userId, userId));
    const [row] = await tx.select().from(birthdays).where(mine).for("update");
    if (!row?.giftAmount) return null;
    const year = Number(nextBirthday(toBirthday(row), today).day.slice(0, 4));
    if (row.giftYear === year) return null;
    const [booked] = await tx
      .insert(oneTimeExpenses)
      .values({ userId, month: today.slice(0, 7), entryDate: today, name: "Cadeau", note: `Voor ${row.name}`, amount: row.giftAmount })
      .returning({ id: oneTimeExpenses.id });
    await tx.update(birthdays).set({ giftYear: year }).where(mine);
    return booked.id;
  });
  refresh();
  return cost;
}

/** Not bought after all: the cost goes and it's expected again. */
export async function returnGift(birthdayId: number, costId: number): Promise<boolean> {
  const userId = await requireUser();
  const ok = await db.transaction(async (tx) => {
    const undone = await tx
      .update(birthdays)
      .set({ giftYear: null })
      .where(and(eq(birthdays.id, id.parse(birthdayId)), eq(birthdays.userId, userId)))
      .returning({ id: birthdays.id });
    if (undone.length === 0) return false;
    await tx
      .delete(oneTimeExpenses)
      .where(and(eq(oneTimeExpenses.id, id.parse(costId)), eq(oneTimeExpenses.userId, userId), eq(oneTimeExpenses.name, "Cadeau")));
    return true;
  });
  refresh();
  return ok;
}

// ---- All of them

const moveSchema = z.object({ type: z.enum(["task", "appointment"]), id, day });

/** Another day for a task or an appointment. A repeating one counts on from there. */
export async function movePlan(input: { type: "task" | "appointment"; id: number; day: DayKey }): Promise<boolean> {
  const userId = await requireUser();
  const parsed = moveSchema.safeParse(input);
  if (!parsed.success) return false;
  const { type, id: rowId, day: to } = parsed.data;
  const moved =
    type === "task"
      ? await db.transaction(async (tx) => {
          const mine = and(eq(tasks.id, rowId), eq(tasks.userId, userId));
          const [row] = await tx.select().from(tasks).where(mine).for("update");
          if (!row) return [];
          // Put off once, a repeating one keeps its rhythm.
          return tx.update(tasks).set({ dueDay: to, anchorDay: row.repeat ? row.anchorDay : to }).where(mine).returning({ id: tasks.id });
        })
      : await db
          .update(appointments)
          .set({ day: to })
          .where(and(eq(appointments.id, rowId), eq(appointments.userId, userId)))
          .returning({ id: appointments.id });
  refresh();
  return moved.length > 0;
}

/** One line, as typed on the Vandaag page or in Ctrl+K. */
export async function addQuickPlan(typed: string): Promise<{ ok: boolean; message: string }> {
  const userId = await requireUser();
  const today = todayKey();
  const plan = typeof typed === "string" ? asPlan(typed.slice(0, 300), today) : null;
  if (!plan) return { ok: false, message: "Vul in wat je wilt toevoegen." };
  if (plan.title.length > 120) return { ok: false, message: "Hou het bij 120 tekens." };
  const { title, amount } = plan;
  if (plan.kind === "appointment") {
    await db.insert(appointments).values({ userId, title, day: plan.day!, time: plan.time, note: amount ? formatEUR(amount) : null });
  } else {
    await db
      .insert(tasks)
      .values({ userId, title, dueDay: plan.day, anchorDay: plan.day, amount: amount?.toFixed(2) ?? null });
  }
  refresh();
  return {
    ok: true,
    message: plan.day ? `“${title}” staat klaar voor ${nearDay(plan.day, today)}${plan.time ? ` om ${plan.time}` : ""}` : `“${title}” staat bij je taken`,
  };
}
