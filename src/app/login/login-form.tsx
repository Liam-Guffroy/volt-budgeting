"use client";

import { useActionState, useRef } from "react";
import { useShakeOnError } from "../form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { login, type LoginState } from "./actions";

const initial: LoginState = {};

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initial);
  // A wrong password shakes the field and puts the cursor back in it.
  const passwordRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: passwordRef });

  return (
    <form action={formAction} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="password">Wachtwoord</Label>
        <Input
          ref={passwordRef}
          id="password"
          name="password"
          type="password"
          autoFocus
          autoComplete="current-password"
          placeholder="••••••••"
        />
      </div>

      {state.error ? (
        <p className="text-sm text-[var(--color-negative)]">{state.error}</p>
      ) : null}

      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Bezig…" : "Inloggen"}
      </Button>
    </form>
  );
}
