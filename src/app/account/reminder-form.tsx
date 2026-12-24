"use client";

import { useActionState, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DAYS_BEFORE, WATCH_DAYS, type ReminderSettings } from "@/lib/reminders";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import { saveReminders } from "./reminder-actions";

export function ReminderForm({ settings }: { settings: ReminderSettings }) {
  const [state, action, pending] = useActionState(saveReminders, {});
  const saved = useJustSaved(state);
  const amount = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { amount });
  const id = useId();

  return (
    // Remounts on what was saved: a form action puts fields back to their start.
    <form
      key={JSON.stringify(settings)}
      action={action}
      className="mt-6 max-w-md space-y-4 border-t border-border pt-5"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${id}-days`}>Wanneer</Label>
          <select
            id={`${id}-days`}
            name="daysBefore"
            defaultValue={settings.daysBefore}
            className="h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {Object.entries(DAYS_BEFORE).map(([days, label]) => (
              <option key={days} value={days}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-min`}>Kosten vanaf</Label>
          <Input
            ref={amount}
            id={`${id}-min`}
            name="minAmount"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={settings.minAmount > 0 ? String(settings.minAmount).replace(".", ",") : ""}
            placeholder="Elk bedrag"
          />
        </div>
      </div>
      <Check name="plans" checked={settings.plans}>
        Meld wat er vandaag op mijn planning staat, en verjaardagen een week vooraf
      </Check>
      <Check name="belowZero" checked={settings.belowZero}>
        Waarschuw me als ik binnen {WATCH_DAYS} dagen onder nul dreig te zakken
      </Check>
      <Check name="incomes" checked={settings.incomes}>
        Meld ook wat er binnenkomt
      </Check>
      <Check name="weekly" checked={settings.weekly}>
        Stuur op zondagavond een overzicht van mijn week
      </Check>
      {state.error ? (
        <p role="alert" className="text-sm text-[var(--color-negative)]">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" variant="outline" disabled={pending}>
        <SubmitLabel pending={pending} saved={saved} idle="Bewaren" done="Bewaard" />
      </Button>
    </form>
  );
}

function Check({ name, checked, children }: { name: string; checked: boolean; children: React.ReactNode }) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
      <input type="checkbox" name={name} defaultChecked={checked} className="check" />
      <span>{children}</span>
    </label>
  );
}
