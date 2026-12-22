"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import { keepFields } from "../vermogen/forms";
import { changePassword } from "./actions";

export function PasswordForm() {
  const [state, action, pending] = useActionState(changePassword, {});
  const saved = useJustSaved(state);
  const form = useRef<HTMLFormElement>(null);
  const current = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLInputElement>(null);
  const id = useId();
  useShakeOnError(state, { name: /huidige wachtwoord (in|klopt)/.test(state.error ?? "") ? current : next });
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  return (
    <form ref={form} onSubmit={keepFields(action)} className="max-w-sm space-y-4">
      <div className="space-y-2">
        <Label htmlFor={`${id}-current`}>Huidig wachtwoord</Label>
        <Input ref={current} id={`${id}-current`} name="current" type="password" autoComplete="current-password" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-next`}>Nieuw wachtwoord</Label>
        <Input ref={next} id={`${id}-next`} name="next" type="password" autoComplete="new-password" aria-describedby={`${id}-hint`} />
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          Minstens 8 tekens. Je andere toestellen moeten daarna opnieuw inloggen.
        </p>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-[var(--color-negative)]">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending}>
        <SubmitLabel pending={pending} saved={saved} idle="Wachtwoord wijzigen" done="Gewijzigd" />
      </Button>
    </form>
  );
}
