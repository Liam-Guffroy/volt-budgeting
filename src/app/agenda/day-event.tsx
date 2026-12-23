"use client";

import { useActionState, useEffect, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AgendaEvent } from "@/lib/agenda";
import { formatEUR } from "@/lib/format";
import type { DayKey } from "@/lib/month";
import { cn } from "@/lib/utils";
import {
  deleteOneTimeExpense,
  deleteOneTimeIncome,
  updateOneTimeExpense,
  updateOneTimeIncome,
  type FormState,
} from "../actions";
import { DatePicker } from "../date-picker";
import { UndoDeleteForm } from "../undo-delete-form";
import { KINDS, kindOf } from "./agenda-view";

const initial: FormState = {};

/** One thing on the chosen day; what you entered yourself can be changed here. */
export function DayEvent({ event: e, today }: { event: AgendaEvent; today: DayKey }) {
  const [editing, setEditing] = useState(false);
  const expense = e.once?.type === "expense";
  const [state, save, pending] = useActionState(expense ? updateOneTimeExpense : updateOneTimeIncome, initial);

  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  if (e.once && editing) {
    return (
      <li className="py-3">
        <form action={save} className="space-y-2">
          <input type="hidden" name="id" value={e.once.id} />
          <Input name="name" defaultValue={e.name} maxLength={120} aria-label="Naam" />
          <div className="grid grid-cols-2 gap-2">
            <Input
              name="amount"
              inputMode="decimal"
              defaultValue={String(Math.abs(e.amount)).replace(".", ",")}
              aria-label="Bedrag"
            />
            <DatePicker name="date" defaultValue={e.day} aria-label="Datum" />
          </div>
          {state.error ? (
            <p role="alert" className="text-sm text-[var(--color-negative)]">
              {state.error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Bezig…" : "Bewaren"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Annuleer
            </Button>
          </div>
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-2 py-2.5">
      <span aria-hidden className="size-2.5 shrink-0 rounded-[3px]" style={{ background: KINDS[kindOf(e)].color }} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={e.name}>
          {e.name}
        </p>
        <p className="text-xs text-muted-foreground">
          {e.once && e.day > today ? "Gepland" : KINDS[kindOf(e)].label}
        </p>
      </div>
      <p
        className={cn(
          "shrink-0 text-sm font-medium tabular-nums",
          e.amount > 0 && e.kind !== "goal" && "text-[var(--color-positive)]",
        )}
      >
        {e.amount > 0 && e.kind !== "goal" ? "+" : ""}
        {formatEUR(e.amount)}
      </p>
      {e.once ? (
        <div className="-mr-1 flex items-center gap-1">
          <Button type="button" size="icon" variant="ghost" className="size-9" aria-label={`${e.name} bewerken`} onClick={() => setEditing(true)}>
            <Pencil />
          </Button>
          <UndoDeleteForm action={expense ? deleteOneTimeExpense : deleteOneTimeIncome} id={e.once.id} label={e.name}>
            <Button type="submit" size="icon" variant="ghost" className="size-9" aria-label={`${e.name} verwijderen`}>
              <Trash2 />
            </Button>
          </UndoDeleteForm>
        </div>
      ) : null}
    </li>
  );
}
