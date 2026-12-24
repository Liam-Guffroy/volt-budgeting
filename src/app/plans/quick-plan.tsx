"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatEUR, nearDay } from "@/lib/format";
import { todayKey } from "@/lib/month";
import { asPlan } from "@/lib/quick-plan";
import { addQuickPlan } from "../plan-actions";
import { showToast } from "../toaster";

/** One line for a task or an appointment; below it stands how it's understood. */
export function QuickPlan() {
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const field = useRef<HTMLInputElement>(null);
  const id = useId();
  const plan = asPlan(text, todayKey());

  function add(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    start(async () => {
      const result = await addQuickPlan(text).catch(() => ({ ok: false, message: "Geen verbinding: het is niet toegevoegd." }));
      if (!result.ok) return setError(result.message);
      setText("");
      showToast({ tone: "success", message: result.message });
      field.current?.focus();
    });
  }

  return (
    <form onSubmit={add} className="space-y-1.5">
      <Label htmlFor={id}>Taak of afspraak toevoegen</Label>
      <div className="flex gap-2">
        <Input
          ref={field}
          id={id}
          value={text}
          maxLength={300}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="bv. Kapper 14:00"
          aria-describedby={`${id}-hint`}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setError("");
          }}
          className="bg-card"
        />
        <Button type="submit" disabled={pending}>
          {pending ? "Bezig…" : "Toevoegen"}
        </Button>
      </div>
      <p id={`${id}-hint`} role={error ? "alert" : undefined} className={error ? "text-sm text-[var(--color-negative)]" : "text-sm text-muted-foreground"}>
        {error || (plan ? describePlan(plan) : "Zet er een dag of een uur achter, zoals vrijdag 14:00.")}
      </p>
    </form>
  );
}

/** "Afspraak “Tandarts”, vrijdag om 14:00" */
export function describePlan(plan: NonNullable<ReturnType<typeof asPlan>>): string {
  const when = plan.day ? `, ${nearDay(plan.day, todayKey())}${plan.time ? ` om ${plan.time}` : ""}` : ", zonder datum";
  return `${plan.kind === "appointment" ? "Afspraak" : "Taak"} “${plan.title}”${when}${plan.amount ? `, ${formatEUR(plan.amount)}` : ""}`;
}
