"use client";

import { useActionState, useEffect, useState, useRef, useTransition } from "react";
import { CopyPlus, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { OneTimeEntry } from "@/lib/budget";
import { formatDay, formatEUR } from "@/lib/format";
import { todayKey, type DayKey } from "@/lib/month";
import { cn } from "@/lib/utils";
import { LetterTile } from "./letter-tile";
import type { FormState } from "./actions";
import { showToast } from "./toaster";
import { UndoDeleteForm } from "./undo-delete-form";
import { DatePicker } from "./date-picker";
import { SharedBox } from "./shared-box";
import { SwipeRow } from "./swipe-row";

/** A one-off entry plus its day — the date is display-only for the math. */
export type DatedOneTimeEntry = OneTimeEntry & { date: DayKey; shared?: boolean; note?: string | null };

const initial: FormState = {};

/** "12.5" -> "12,5" for the editable amount field. */
function toInput(amount: number): string {
  return String(amount).replace(".", ",");
}

/**
 * One-off cost or income row, with inline edit (name, amount, date) like the
 * recurring rows. Income is shown with a leading "+" in the positive colour so
 * the two lists can't be confused at a glance. The date stays within the month
 * being viewed, so an edited entry doesn't vanish from the list.
 */
export function OneTimeRow({
  entry,
  addAction,
  updateAction,
  deleteAction,
  variant,
  dates,
  canShare = false,
}: {
  entry: DatedOneTimeEntry;
  addAction: (prev: FormState, formData: FormData) => Promise<FormState>;
  updateAction: (prev: FormState, formData: FormData) => Promise<FormState>;
  deleteAction: (formData: FormData) => Promise<string | null>;
  variant: "expense" | "income";
  dates: { min: DayKey; max: DayKey };
  /** Offer "Gedeeld": this account shares a household. */
  canShare?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const deleteButton = useRef<HTMLButtonElement>(null);
  const [state, formAction, pending] = useActionState(updateAction, initial);
  const income = variant === "income";
  const [repeating, startRepeat] = useTransition();

  /** The same again, today. */
  function repeat() {
    const today = todayKey();
    const data = new FormData();
    data.set("name", entry.name);
    data.set("amount", toInput(entry.amount));
    data.set("date", today);
    if (entry.shared) data.set("shared", "on");
    startRepeat(async () => {
      const result = await addAction({}, data).catch(() => ({ error: "geen verbinding" }) as FormState);
      showToast(
        result.ok
          ? { tone: "success", message: `“${entry.name}” nog eens toegevoegd, op ${formatDay(today)}` }
          : { tone: "danger", message: `Niet toegevoegd: ${result.error ?? "er ging iets mis"}` },
      );
      if (result.ok) setEditing(false);
    });
  }

  useEffect(() => {
    if (state.ok) setEditing(false);
  }, [state]);

  if (editing) {
    return (
      <li className="px-4 py-3">
        <form
          action={formAction}
          className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_7rem_9.5rem_auto] sm:items-center"
        >
          <input type="hidden" name="id" value={entry.id} />
          <Input name="name" defaultValue={entry.name} aria-label="Naam" />
          <Input
            name="amount"
            inputMode="decimal"
            defaultValue={toInput(entry.amount)}
            aria-label="Bedrag"
          />
          <DatePicker
            name="date"
            defaultValue={entry.date}
            min={dates.min}
            max={dates.max}
            aria-label="Datum"
          />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Bezig…" : "Bewaren"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => setEditing(false)}
            >
              Annuleer
            </Button>
          </div>
          <Input
            name="note"
            defaultValue={entry.note ?? ""}
            maxLength={200}
            aria-label="Notitie"
            placeholder="Notitie, bv. cadeau voor Lotte"
            autoComplete="off"
            className="sm:col-span-4"
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={repeating}
            onClick={repeat}
            className="w-fit sm:col-span-4"
          >
            <CopyPlus aria-hidden />
            {repeating ? "Bezig…" : "Nog eens, vandaag"}
          </Button>
          {canShare ? <SharedBox defaultChecked={entry.shared} className="sm:col-span-4" /> : null}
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
      <LetterTile name={entry.name} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">{entry.name}</p>
        <p className="truncate text-xs text-muted-foreground">
          <time dateTime={entry.date}>{formatDay(entry.date)}</time>
          {entry.shared ? ", gedeeld" : ""}
          {entry.note ? <span title={entry.note}>, {entry.note}</span> : null}
        </p>
      </div>

      <p
        className={cn(
          "tabular-nums font-medium",
          income && "text-[var(--color-positive)]",
        )}
      >
        {income ? "+ " : ""}
        {formatEUR(entry.amount)}
      </p>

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
        <UndoDeleteForm action={deleteAction} id={entry.id} label={entry.name}>
          <Button ref={deleteButton} type="submit" size="icon" variant="ghost" aria-label="Verwijderen">
            <Trash2 />
          </Button>
        </UndoDeleteForm>
      </div>
    </SwipeRow>
  );
}
