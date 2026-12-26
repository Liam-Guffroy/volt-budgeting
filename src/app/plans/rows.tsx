"use client";

import { useOptimistic, useState, useTransition } from "react";
import { Cake, CalendarClock, Pencil, Repeat as RepeatIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { daysAway, formatDay, formatEUR, nearDay } from "@/lib/format";
import type { DayKey } from "@/lib/month";
import { isDone, nextBirthday, REPEATS, timeText, type Appointment, type Birthday, type DayPlan, type Task } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { addDays } from "@/lib/wealth-rules";
import { buyGift, completeTask, movePlan, reopenTask, returnGift } from "../plan-actions";
import { showToast } from "../toaster";
import { AppointmentForm } from "./appointment-form";
import { BirthdayForm } from "./birthday-form";
import { TaskForm } from "./task-form";

/** One line of a list; tapping its text or the pencil opens the form to change it. */

const FAILED = { tone: "danger", message: "Dat is niet gelukt. Probeer het opnieuw." } as const;
const TEXT =
  "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg py-1.5 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring -mx-1.5 px-1.5";

const PEN = <Pencil aria-hidden className="size-4 shrink-0 text-muted-foreground" />;

export function PlanRow({ plan, today }: { plan: DayPlan; today: DayKey }) {
  if (plan.kind === "task") return <TaskItem task={plan.task} today={today} on={plan.day} />;
  if (plan.kind === "appointment") return <AppointmentItem appointment={plan.appointment} />;
  return <BirthdayItem birthday={plan.birthday} today={today} on={plan.day} />;
}

/** `on` is the day it's listed under; without one the row names its day itself. */
export function TaskItem({ task, today, on }: { task: Task; today: DayKey; on?: DayKey }) {
  const [editing, setEditing] = useState(false);
  const [busy, start] = useTransition();
  const [done, setDone] = useOptimistic(isDone(task));
  // A later turn of a repeating one can't be ticked off yet.
  const later = on !== undefined && on !== task.dueDay;
  const late = !done && task.dueDay !== null && task.dueDay < today;

  function toggle() {
    start(async () => {
      setDone(!done);
      if (done) {
        if (!(await reopenTask(task.id).catch(() => false))) showToast(FAILED);
        return;
      }
      const result = await completeTask({ id: task.id, due: task.dueDay }).catch(() => ({ ok: false }) as const);
      if (!result.ok) return showToast(FAILED);
      const said = [
        "next" in result && result.next ? `komt terug op ${formatDay(result.next, today)}` : "",
        "cost" in result && result.cost ? `${formatEUR(result.cost)} staat bij je kosten` : "",
      ].filter(Boolean);
      if (said.length > 0) {
        showToast({
          tone: "success",
          message: `“${task.title}” afgevinkt: ${said.join(", ")}`,
          action: { label: "Ongedaan maken", run: async () => (await reopenTask(task.id).catch(() => false)) || showToast(FAILED) },
        });
      }
    });
  }

  function putOff() {
    start(async () => {
      if (!(await movePlan({ type: "task", id: task.id, day: addDays(today, 1) }).catch(() => false))) showToast(FAILED);
    });
  }

  if (editing) return <li className="py-3"><TaskForm task={task} onClose={() => setEditing(false)} /></li>;

  const about = [
    task.dueDay && on === undefined ? capital(nearDay(task.dueDay, today)) : "",
    late && on !== undefined ? `Was voor ${nearDay(task.dueDay!, today)}` : "",
    task.repeat ? REPEATS[task.repeat].toLowerCase() : "",
    task.note ?? "",
  ].filter(Boolean);
  return (
    <li className="flex items-center gap-2 py-1">
      {later ? (
        <span className="grid size-11 shrink-0 place-content-center text-muted-foreground">
          <RepeatIcon aria-hidden className="size-4" />
        </span>
      ) : (
        <label className="-ml-3 grid size-11 shrink-0 cursor-pointer place-content-center">
          <input
            type="checkbox"
            className="check size-5"
            checked={done}
            disabled={busy}
            onChange={toggle}
            aria-label={done ? `${task.title} opnieuw openen` : `${task.title} afvinken`}
          />
        </label>
      )}
      <button type="button" onClick={() => setEditing(true)} aria-label={`${task.title} bewerken`} className={TEXT}>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-sm font-medium", done && "text-muted-foreground line-through")}>{task.title}</span>
          {about.length > 0 ? (
            <span className={cn("block truncate text-xs text-muted-foreground", late && "text-[var(--color-negative)]")}>{capital(about.join(", "))}</span>
          ) : null}
        </span>
        {PEN}
      </button>
      {task.amount ? <span className="shrink-0 text-sm font-medium tabular-nums">{formatEUR(task.amount)}</span> : null}
      {!done && !later && task.dueDay !== null && task.dueDay <= today ? (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={putOff} aria-label={`${task.title} naar morgen`}>
          Morgen
        </Button>
      ) : null}
    </li>
  );
}

export function AppointmentItem({ appointment: a }: { appointment: Appointment }) {
  const [editing, setEditing] = useState(false);
  if (editing) return <li className="py-3"><AppointmentForm appointment={a} onClose={() => setEditing(false)} /></li>;
  const about = [timeText(a), a.place ?? "", a.repeat ? REPEATS[a.repeat].toLowerCase() : "", a.note ?? ""].filter(Boolean);
  return (
    <li className="flex items-center gap-2 py-1">
      <span className="-ml-3 grid size-11 shrink-0 place-content-center text-primary">
        <CalendarClock aria-hidden className="size-5" />
      </span>
      <button type="button" onClick={() => setEditing(true)} aria-label={`${a.title} bewerken, ${timeText(a)}`} className={TEXT}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{a.title}</span>
          <span className="block truncate text-xs text-muted-foreground tabular-nums">{about.join(", ")}</span>
        </span>
        {PEN}
      </button>
    </li>
  );
}

/** `on`: listed under that day, so it doesn't say when it is. */
export function BirthdayItem({ birthday: b, today, on }: { birthday: Birthday; today: DayKey; on?: DayKey }) {
  const [editing, setEditing] = useState(false);
  const [busy, start] = useTransition();
  if (editing) return <li className="py-3"><BirthdayForm birthday={b} onClose={() => setEditing(false)} /></li>;

  const next = nextBirthday(b, today);
  const day = on ?? next.day;
  const age = b.year === null ? null : Number(day.slice(0, 4)) - b.year;
  const away = daysAway(day, today);
  const bought = b.giftYear === Number(day.slice(0, 4));
  const about = [
    on ? "Verjaardag" : `${capital(formatDay(day, today))}${away === 0 ? ", vandaag" : away === 1 ? ", morgen" : `, over ${away} dagen`}`,
    age !== null && age > 0 ? `wordt ${age}` : "",
    bought ? "cadeau gekocht" : b.giftAmount ? `cadeau tot ${formatEUR(b.giftAmount)}` : "",
  ].filter(Boolean);

  function buy() {
    start(async () => {
      const cost = await buyGift(b.id).catch(() => null);
      if (cost === null) return showToast(FAILED);
      showToast({
        tone: "success",
        message: `Cadeau voor ${b.name}: ${formatEUR(b.giftAmount!)} staat bij je kosten`,
        action: { label: "Ongedaan maken", run: async () => (await returnGift(b.id, cost).catch(() => false)) || showToast(FAILED) },
      });
    });
  }

  return (
    <li className="flex items-center gap-2 py-1">
      <span className="-ml-3 grid size-11 shrink-0 place-content-center" style={{ color: "var(--color-chart-6)" }}>
        <Cake aria-hidden className="size-5" />
      </span>
      <button type="button" onClick={() => setEditing(true)} aria-label={`${b.name} bewerken`} className={TEXT}>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{b.name}</span>
          <span className="line-clamp-2 text-xs text-muted-foreground">{about.join(", ")}</span>
        </span>
        {PEN}
      </button>
      {b.giftAmount && !bought && day === next.day && away <= 45 ? (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={buy} aria-label={`Cadeau voor ${b.name} gekocht`}>
          Gekocht
        </Button>
      ) : null}
    </li>
  );
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
