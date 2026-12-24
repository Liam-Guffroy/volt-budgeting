"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { lowestWith, MOST_TIMES, plannedDays, REPEATS, type Repeat } from "@/lib/agenda";
import { formatDay, formatEUR } from "@/lib/format";
import type { DayKey } from "@/lib/month";
import { cn } from "@/lib/utils";
import { AppointmentForm } from "../plans/appointment-form";
import { TaskForm } from "../plans/task-form";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import { showToast } from "../toaster";
import { planEntry, type PlanState } from "./actions";

const TYPES = [
  { value: "expense", label: "Kost" },
  { value: "income", label: "Inkomst" },
  { value: "appointment", label: "Afspraak" },
  { value: "task", label: "Taak" },
] as const;

const initial: PlanState = {};

/**
 * Put something on a day: a cost or income, once or a number of times, an
 * appointment or a task. While you type
 * the amount it says what that does to the account's lowest balance.
 */
export function PlanForm({
  day,
  today,
  balances,
}: {
  day: DayKey;
  today: DayKey;
  balances: Record<DayKey, number>;
}) {
  const [type, setType] = useState<(typeof TYPES)[number]["value"]>("expense");
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [repeat, setRepeat] = useState<Repeat>("once");
  const [times, setTimes] = useState("3");
  const [state, action, pending] = useActionState(planEntry, initial);
  const saved = useJustSaved(state);
  const nameRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: nameRef, amount: amountRef });
  const id = useId();
  const later = day > today;

  useEffect(() => {
    if (!state.ok) return;
    setName("");
    setAmount("");
    setRepeat("once");
    if ((state.count ?? 1) > 1) showToast({ tone: "success", message: `${state.count} keer in je agenda gezet` });
  }, [state]);

  const value = Number(amount.replace(/\s/g, "").replace(",", "."));
  const days = plannedDays(day, repeat, Number(times));
  const lowest =
    type === "expense" && value > 0 && Number.isFinite(value) ? lowestWith(balances, days, -value, today) : null;

  const kinds = (
      <div role="group" aria-label="Soort" className="flex gap-1 rounded-full bg-muted p-1">
        {TYPES.map((t) => (
          <button
            key={t.value}
            type="button"
            aria-pressed={type === t.value}
            onClick={() => setType(t.value)}
            className={cn(
              "press h-9 flex-1 rounded-full text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11",
              type === t.value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
  );

  if (type === "appointment" || type === "task") {
    return (
      <div className="mt-5 space-y-3">
        {kinds}
        {type === "task" ? <TaskForm day={day} /> : <AppointmentForm day={day} />}
      </div>
    );
  }

  return (
    <form action={action} className="mt-5 space-y-3">
      <input type="hidden" name="date" value={day} />
      <input type="hidden" name="type" value={type} />
      {kinds}

      <div className="grid grid-cols-[1fr_6.5rem] gap-2">
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-name`}>Naam</Label>
          <Input
            ref={nameRef}
            id={`${id}-name`}
            name="name"
            value={name}
            maxLength={120}
            autoComplete="off"
            placeholder={type === "expense" ? "bv. Tandarts" : "bv. Vakantiegeld"}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-amount`}>Bedrag</Label>
          <Input
            ref={amountRef}
            id={`${id}-amount`}
            name="amount"
            value={amount}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0,00"
            onChange={(e) => setAmount(e.target.value)}
          />
        </div>
      </div>

      <div className={cn("grid gap-2", repeat !== "once" && "grid-cols-[1fr_6.5rem]")}>
        <div className="space-y-1.5">
          <Label htmlFor={`${id}-repeat`}>Hoe vaak</Label>
          <select
            id={`${id}-repeat`}
            name="repeat"
            value={repeat}
            onChange={(e) => setRepeat(e.target.value as Repeat)}
            className="h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {(Object.keys(REPEATS) as Repeat[]).map((r) => (
              <option key={r} value={r}>
                {REPEATS[r]}
              </option>
            ))}
          </select>
        </div>
        {repeat !== "once" ? (
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-times`}>Aantal keer</Label>
            <Input
              id={`${id}-times`}
              name="times"
              type="number"
              min={2}
              max={MOST_TIMES}
              value={times}
              onChange={(e) => setTimes(e.target.value)}
            />
          </div>
        ) : null}
      </div>

      {repeat !== "once" && days.length > 1 ? (
        <p className="text-xs text-muted-foreground">
          Laatste keer op {formatDay(days[days.length - 1], today)}
          {value > 0 ? `, samen ${formatEUR(value * days.length)}` : ""}.
        </p>
      ) : null}
      {lowest ? (
        <p
          className={cn(
            "rounded-xl px-3 py-2 text-sm",
            lowest.balance < 0 ? "bg-muted font-medium text-[var(--color-negative)]" : "bg-muted text-muted-foreground",
          )}
        >
          {lowest.balance < 0
            ? `Dan sta je op ${formatDay(lowest.day, today)} ${formatEUR(-lowest.balance)} onder nul.`
            : `Dat kan: je laagste stand is dan ${formatEUR(lowest.balance)}, op ${formatDay(lowest.day, today)}.`}
        </p>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm text-[var(--color-negative)]">
          {state.error}
        </p>
      ) : null}

      <Button type="submit" disabled={pending} className="w-full">
        <SubmitLabel pending={pending} saved={saved} idle={later ? "Plannen" : "Toevoegen"} done={later ? "Gepland" : "Toegevoegd"} />
      </Button>
    </form>
  );
}
