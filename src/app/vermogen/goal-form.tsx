"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Goal } from "@/lib/goals";
import type { DayKey } from "@/lib/month";
import { DatePicker } from "../date-picker";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import { FormError, keepFields } from "./forms";
import { saveGoal } from "./goal-actions";

const text = (v: number) => (v ? String(v).replace(".", ",") : "");

/** Add a savings goal or, given one, change it. */
export function GoalForm({
  goal,
  accounts,
  today,
}: {
  goal?: Goal;
  accounts: { id: number; name: string }[];
  today: DayKey;
}) {
  const [state, action, pending] = useActionState(saveGoal, {});
  const saved = useJustSaved(state);
  const [accountId, setAccountId] = useState(goal?.accountId ? String(goal.accountId) : "");
  const form = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const targetRef = useRef<HTMLInputElement>(null);
  const id = useId();
  useShakeOnError(state, { name: nameRef, amount: targetRef });
  useEffect(() => {
    if (state.ok && !goal) {
      form.current?.reset();
      setAccountId("");
    }
  }, [state, goal]);

  return (
    <form ref={form} method="post" onSubmit={keepFields(action)} className="grid gap-3 sm:grid-cols-2">
      {goal ? <input type="hidden" name="id" value={goal.id} /> : null}
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Waarvoor</Label>
        <Input
          ref={nameRef}
          id={`${id}-name`}
          name="name"
          defaultValue={goal?.name}
          placeholder="bv. Vakantie"
          autoComplete="off"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-target`}>Hoeveel</Label>
        <Input
          ref={targetRef}
          id={`${id}-target`}
          name="target"
          inputMode="decimal"
          defaultValue={goal ? text(goal.target) : undefined}
          placeholder="0,00"
          autoComplete="off"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-day`}>Tegen wanneer (mag leeg)</Label>
        <DatePicker id={`${id}-day`} name="byDay" defaultValue={goal?.byDay ?? ""} min={today} optional />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-account`}>Waar staat het geld</Label>
        <select
          id={`${id}-account`}
          name="accountId"
          value={accountId}
          onChange={(e) => setAccountId(e.target.value)}
          className="h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Ergens anders, ik vul het zelf in</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      {accountId === "" ? (
        <div className="space-y-2">
          <Label htmlFor={`${id}-saved`}>Al gespaard</Label>
          <Input
            id={`${id}-saved`}
            name="saved"
            inputMode="decimal"
            defaultValue={goal ? text(goal.saved) : undefined}
            placeholder="0,00"
            autoComplete="off"
          />
        </div>
      ) : null}
      <div className="flex items-end">
        <Button type="submit" variant={goal ? "outline" : "default"} disabled={pending}>
          <SubmitLabel
            pending={pending}
            saved={saved}
            idle={goal ? "Opslaan" : "Doel toevoegen"}
            done={goal ? "Opgeslagen" : "Toegevoegd"}
          />
        </Button>
      </div>
      <FormError state={state} />
    </form>
  );
}
