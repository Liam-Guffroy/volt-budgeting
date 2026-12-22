"use client";

import { useActionState, useEffect, useState, useRef } from "react";
import { ChevronDown, ChevronUp, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { frequencyLabel, type NormalizedExpense } from "@/lib/budget";
import { formatEUR } from "@/lib/format";
import { LetterTile } from "./letter-tile";
import { UndoDeleteForm } from "./undo-delete-form";
import {
  deleteExpense,
  moveExpense,
  updateExpense,
  type FormState,
} from "./actions";
import { FrequencySelect } from "./frequency-select";
import { PayWhen } from "./pay-when";
import { SharedBox } from "./shared-box";
import { SwipeRow } from "./swipe-row";

const initial: FormState = {};

/** "12.5" -> "12,5" for the editable amount field. */
function toInput(amount: number): string {
  return String(amount).replace(".", ",");
}

/** One up/down arrow, submitting a move for this expense. */
function MoveButton({
  id,
  direction,
  disabled,
}: {
  id: number;
  direction: "up" | "down";
  disabled: boolean;
}) {
  const up = direction === "up";
  return (
    <form action={moveExpense}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="direction" value={direction} />
      <Button
        type="submit"
        size="icon"
        variant="ghost"
        // Stacked, so they can't be 44px tall; the hit area is 44px wide.
        className="h-7 w-6 before:inset-x-[-10px] before:inset-y-0"
        disabled={disabled}
        aria-label={up ? "Omhoog verplaatsen" : "Omlaag verplaatsen"}
      >
        {up ? <ChevronUp /> : <ChevronDown />}
      </Button>
    </form>
  );
}

export function ExpenseRow({
  expense,
  isFirst,
  isLast,
  dueLabel,
  shared = false,
  canShare = false,
}: {
  expense: NormalizedExpense;
  isFirst: boolean;
  isLast: boolean;
  /** "vervalt 15 mrt" or "gaat af op de 1e", when it's known; worked out on the server. */
  dueLabel?: string;
  shared?: boolean;
  /** Offer "Gedeeld": this account shares a household. */
  canShare?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [frequency, setFrequency] = useState(expense.frequency);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const [state, formAction, pending] = useActionState(updateExpense, initial);

  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  if (editing) {
    return (
      <li className="px-4 py-3">
        <form
          action={formAction}
          className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_8rem_10rem_auto] sm:items-center"
        >
          <input type="hidden" name="id" value={expense.id} />
          <Input name="name" defaultValue={expense.name} aria-label="Naam" />
          <Input
            name="amount"
            inputMode="decimal"
            defaultValue={toInput(expense.amount)}
            aria-label="Bedrag"
          />
          <FrequencySelect name="frequency" defaultValue={expense.frequency} onChange={setFrequency} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Bezig…" : "Bewaren"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => {
                setEditing(false);
                setFrequency(expense.frequency);
              }}
            >
              Annuleer
            </Button>
          </div>
          <div className="sm:col-span-4">
            <PayWhen
              id={`pay-when-${expense.id}`}
              frequency={frequency}
              payDay={expense.payDay}
              nextDue={expense.nextDue}
            />
          </div>
          {canShare ? <SharedBox defaultChecked={shared} className="sm:col-span-4" /> : null}
          {state.error ? (
            <p role="alert" className="sm:col-span-4 text-sm text-[var(--color-negative)]">
              {state.error}
            </p>
          ) : null}
        </form>
      </li>
    );
  }

  return (
    // Phones: swipe left to delete (through the delete button, so the undo
    // toast follows), right to edit.
    <SwipeRow
      onEdit={() => setEditing(true)}
      onDelete={() => deleteButton.current?.click()}
      className="flex items-center gap-2.5 px-4 py-3 sm:gap-3"
    >
      <div className="flex flex-col">
        <MoveButton id={expense.id} direction="up" disabled={isFirst} />
        <MoveButton id={expense.id} direction="down" disabled={isLast} />
      </div>
      <LetterTile name={expense.name} />

      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{expense.name}</p>
        <p className="text-sm text-muted-foreground">
          {formatEUR(expense.amount)} {frequencyLabel(expense.frequency).toLowerCase()}
          {shared ? ", gedeeld" : ""}
        </p>
        {/* Phones: no room for the per-month column, so it goes here. */}
        {expense.frequency !== "monthly" ? (
          <p className="text-xs text-muted-foreground sm:hidden">
            {formatEUR(expense.monthly)} per maand
          </p>
        ) : null}
        {dueLabel ? <p className="text-xs text-muted-foreground">{dueLabel}</p> : null}
      </div>

      <div className="hidden text-right sm:block">
        <p className="tabular-nums font-medium">{formatEUR(expense.monthly)}</p>
        <p className="text-xs text-muted-foreground">per maand</p>
      </div>

      {/* Apart enough that their 44px hit areas don't touch. */}
      <div className="flex items-center gap-2">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label="Bewerken"
          onClick={() => setEditing(true)}
        >
          <Pencil />
        </Button>
        <UndoDeleteForm action={deleteExpense} id={expense.id} label={expense.name}>
          <Button ref={deleteButton} type="submit" size="icon" variant="ghost" aria-label="Verwijderen">
            <Trash2 />
          </Button>
        </UndoDeleteForm>
      </div>
    </SwipeRow>
  );
}
