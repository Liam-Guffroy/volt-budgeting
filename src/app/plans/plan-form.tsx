"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FormState } from "../actions";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import { UndoDeleteForm } from "../undo-delete-form";

/**
 * The frame around the fields of a task, an appointment or a birthday: adding
 * one empties the fields again, changing one closes the form and can delete it.
 */
export function PlanFormFrame({
  action,
  item,
  onClose,
  submit,
  children,
}: {
  action: (prev: FormState, data: FormData) => Promise<FormState>;
  /** The one being changed; none when adding. */
  item?: { id: number; label: string; remove: (data: FormData) => Promise<string | null> };
  onClose?: () => void;
  submit: string;
  children: React.ReactNode;
}) {
  const id = useId();
  const [state, run, pending] = useActionState(action, {});
  const saved = useJustSaved(state);
  const [round, setRound] = useState(0);
  const fields = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLElement | null>(null);
  useShakeOnError(state, { name: first });

  useEffect(() => {
    first.current = fields.current?.querySelector<HTMLElement>("input:not([type=hidden])") ?? null;
  }, [round, state]);

  useEffect(() => {
    if (!state.ok) return;
    if (item) onClose?.();
    else setRound((n) => n + 1);
    // Only a new result counts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <div>
      {item ? (
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Aanpassen</h3>
          <Button type="button" size="icon" variant="ghost" className="-mr-3 size-11 bg-transparent" onClick={onClose} aria-label="Sluiten zonder te bewaren">
            <X />
          </Button>
        </div>
      ) : null}
      <form
        id={id}
        // Not `action={run}`: that empties every field after a mistake too.
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          startTransition(() => run(data));
        }}
        className="space-y-3"
      >
        {item ? <input type="hidden" name="id" value={item.id} /> : null}
        <div key={round} ref={fields} className="space-y-3">
          {children}
        </div>
        {state.error ? (
          <p role="alert" className="text-sm text-[var(--color-negative)]">
            {state.error}
          </p>
        ) : null}
      </form>
      {/* Deleting is a form of its own, so the save button sits outside its form to be next to it. */}
      <div className="mt-3 flex justify-end gap-2">
        <Button type="submit" form={id} size={item ? "sm" : "default"} disabled={pending} className={item ? undefined : "w-full"}>
          <SubmitLabel pending={pending} saved={saved} idle={submit} done={item ? "Bewaard" : "Toegevoegd"} />
        </Button>
        {item ? (
          <UndoDeleteForm action={item.remove} id={item.id} label={item.label}>
            <Button type="submit" size="sm" variant="ghost" className="text-[var(--color-negative)]">
              Verwijderen
            </Button>
          </UndoDeleteForm>
        ) : null}
      </div>
    </div>
  );
}
