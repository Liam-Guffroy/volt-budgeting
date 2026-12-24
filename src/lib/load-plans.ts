import "server-only";
import { cache } from "react";
import { and, asc, desc, eq, gte, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "@/db";
import { appointments, birthdays, tasks } from "@/db/schema";
import { todayKey } from "./month";
import { toAppointment, toBirthday, toTask, type Plans } from "./plans";
import { addDays } from "./wealth-rules";

/** How long tasks that are done stay in the agenda and on the tasks page. */
export const DONE_DAYS = 90;

/** All of an account's plans; read once per page, the menu needs them too. */
export const loadPlans = cache(async (userId: number): Promise<Plans> => {
  const since = addDays(todayKey(), -DONE_DAYS);
  const [t, a, b] = await Promise.all([
    db
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), or(isNull(tasks.doneOn), isNotNull(tasks.repeat), gte(tasks.doneOn, since), gte(tasks.dueDay, since))))
      .orderBy(asc(tasks.id)),
    db.select().from(appointments).where(eq(appointments.userId, userId)).orderBy(asc(appointments.day)),
    db.select().from(birthdays).where(eq(birthdays.userId, userId)).orderBy(asc(birthdays.month), desc(birthdays.id)),
  ]);
  return { tasks: t.map(toTask), appointments: a.map(toAppointment), birthdays: b.map(toBirthday) };
});
