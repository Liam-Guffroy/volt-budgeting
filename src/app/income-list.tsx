"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatEUR } from "@/lib/format";
import { AnimatedList } from "./motion/animated-list";
import { addIncome, deleteIncome, updateIncome, type FormState } from "./actions";
import { DaySelect, dayLabel } from "./day-select";
import { SubmitLabel, useJustSaved, useShakeOnError } from "./form-feedback";
import { UndoDeleteForm } from "./undo-delete-form";

const initial: FormState = {};

export interface FixedIncome {
  id: number;
  name: string;
  amount: number;
  payDay: number | null;
}

/** The fixed monthly incomes, each with the day it comes in, and a form to add one. */
export function IncomeList({ incomes }: { incomes: FixedIncome[] }) {
  return (
    <div>
      {incomes.length > 0 ? (
        <AnimatedList className="mb-5 divide-y divide-border border-b border-border">
          {incomes.map((i) => (
            <IncomeRow key={i.id} income={i} />
          ))}
        </AnimatedList>
      ) : null}
      <AddIncome />
    </div>
  );
}

function IncomeRow({ income }: { income: FixedIncome }) {
  const [editing, setEditing] = useState(false);
  const [state, action, pending] = useActionState(updateIncome, initial);
  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  if (editing) {
    return (
      <li className="py-3">
        <form action={action} className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem_9rem_auto] sm:items-center">
          <input type="hidden" name="id" value={income.id} />
          <Input name="name" defaultValue={income.name} aria-label="Naam" />
          <Input
            name="amount"
            inputMode="decimal"
            defaultValue={String(income.amount).replace(".", ",")}
            aria-label="Bedrag"
          />
          <DaySelectLabelled value={income.payDay} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "…" : "Bewaren"}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
              Annuleer
            </Button>
          </div>
          {state.error ? (
            <p role="alert" className="text-sm text-[var(--color-negative)] sm:col-span-4">
              {state.error}
            </p>
          ) : null}
        </form>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 py-3">
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{income.name}</p>
        <p className="text-sm text-muted-foreground">
          {income.payDay ? `komt op ${dayLabel(income.payDay)}` : "geen dag gekozen"}
        </p>
      </div>
      <p className="font-medium tabular-nums">{formatEUR(income.amount)}</p>
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={`${income.name} bewerken`}
          onClick={() => setEditing(true)}
        >
          <Pencil />
        </Button>
        <UndoDeleteForm action={deleteIncome} id={income.id} label={income.name}>
          <Button type="submit" size="icon" variant="ghost" aria-label={`${income.name} verwijderen`}>
            <Trash2 />
          </Button>
        </UndoDeleteForm>
      </div>
    </li>
  );
}

function DaySelectLabelled({ value }: { value: number | null }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="sr-only">
        Komt op
      </label>
      <DaySelect id={id} name="payDay" defaultValue={value} />
    </div>
  );
}

function AddIncome() {
  const [state, action, pending] = useActionState(addIncome, initial);
  const saved = useJustSaved(state);
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: nameRef, amount: amountRef });
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  return (
    <form
      ref={form}
      action={action}
      className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem_9rem_auto] sm:items-end"
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Naam</Label>
        <Input ref={nameRef} id={`${id}-name`} name="name" placeholder="bv. Loon" autoComplete="off" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-amount`}>Netto per maand</Label>
        <Input ref={amountRef} id={`${id}-amount`} name="amount" inputMode="decimal" placeholder="0,00" autoComplete="off" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-day`}>Komt op</Label>
        <DaySelect id={`${id}-day`} name="payDay" />
      </div>
      <Button type="submit" disabled={pending}>
        <SubmitLabel pending={pending} saved={saved} idle="Toevoegen" done="Toegevoegd" />
      </Button>
      {state.error ? (
        <p role="alert" className="text-sm text-[var(--color-negative)] sm:col-span-4">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
