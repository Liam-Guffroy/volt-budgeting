"use client";

import { startTransition, useActionState, useEffect, useId, useRef } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDay, formatEUR } from "@/lib/format";
import type { DayKey } from "@/lib/month";
import { WEALTH_KINDS, WEALTH_KIND_KEYS, type Balance } from "@/lib/wealth";
import { ConfirmForm } from "../confirm-form";
import { DatePicker } from "../date-picker";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import {
  addAccount,
  deleteAccount,
  deleteBalance,
  editAccount,
  saveBalance,
  type WealthState,
} from "./actions";

const initial: WealthState = {};

/**
 * Submit without React's own form reset, which also empties the fields when
 * the server refuses them: what was typed stays, to be corrected.
 */
export const keepFields =
  (action: (data: FormData) => void) => (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    startTransition(() => action(data));
  };

export function FormError({ state }: { state: WealthState }) {
  return state.error ? (
    <p role="alert" className="basis-full text-sm text-[var(--color-negative)] sm:col-span-full">
      {state.error}
    </p>
  ) : null;
}

export function AddAccountForm({ today }: { today: DayKey }) {
  const [state, action, pending] = useActionState(addAccount, initial);
  const saved = useJustSaved(state);
  const form = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  const id = useId();
  useShakeOnError(state, { name: nameRef, amount: amountRef });
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);

  return (
    <form
      ref={form}
      method="post" onSubmit={keepFields(action)}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_12rem_9rem_10rem_auto] lg:items-end"
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Naam</Label>
        <Input ref={nameRef} id={`${id}-name`} name="name" placeholder="bv. Spaarrekening" autoComplete="off" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-kind`}>Soort</Label>
        <select
          id={`${id}-kind`}
          name="kind"
          defaultValue="spaar"
          className="h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {WEALTH_KIND_KEYS.map((k) => (
            <option key={k} value={k}>
              {WEALTH_KINDS[k]}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-amount`}>Bedrag</Label>
        <Input ref={amountRef} id={`${id}-amount`} name="amount" inputMode="text" placeholder="0,00" autoComplete="off" />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-day`}>Op datum</Label>
        <DatePicker id={`${id}-day`} name="day" defaultValue={today} max={today} />
      </div>
      <Button type="submit" disabled={pending}>
        <SubmitLabel pending={pending} saved={saved} idle="Toevoegen" done="Toegevoegd" />
      </Button>
      <FormError state={state} />
    </form>
  );
}

/** Everything about one account: a new balance, the old ones, its name. */
export function AccountEditor({
  accountId,
  name,
  debt,
  moved,
  balances,
  today,
  yearlyChange,
}: {
  accountId: number;
  name: string;
  debt: boolean;
  /** What moved by itself since the last balance. */
  moved: number;
  /** Newest first. */
  balances: Balance[];
  today: DayKey;
  /** Leave out for kinds whose value doesn't change by itself. */
  yearlyChange?: number | null;
}) {
  const [state, action, pending] = useActionState(saveBalance, initial);
  const [renamed, rename, renaming] = useActionState(editAccount, initial);
  const saved = useJustSaved(state);
  const nameSaved = useJustSaved(renamed);
  const amountRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const form = useRef<HTMLFormElement>(null);
  useShakeOnError(state, { amount: amountRef });
  useEffect(() => {
    if (state.ok) form.current?.reset();
  }, [state]);
  useShakeOnError(renamed, { name: nameRef });

  return (
    <div className="space-y-5 pb-4 pt-2">
      {moved !== 0 ? (
        <p className="text-sm text-muted-foreground">
          Sinds je laatste saldo is er automatisch {formatEUR(Math.abs(moved))} {moved > 0 ? "bijgekomen" : "afgegaan"}.
          Klopt het niet meer? Vul het saldo in dat je bij je bank ziet staan, dan telt het vanaf daar verder.
        </p>
      ) : null}
      <form ref={form} method="post" onSubmit={keepFields(action)} className="flex flex-wrap items-end gap-3">
        <input type="hidden" name="accountId" value={accountId} />
        <div className="w-36 space-y-2">
          <Label htmlFor={`${id}-amount`}>{debt ? "Nog te betalen" : "Nieuw saldo"}</Label>
          <Input ref={amountRef} id={`${id}-amount`} name="amount" inputMode="text" placeholder="0,00" autoComplete="off" />
        </div>
        <div className="w-40 space-y-2">
          <Label htmlFor={`${id}-day`}>Op datum</Label>
          <DatePicker id={`${id}-day`} name="day" defaultValue={today} max={today} />
        </div>
        <Button type="submit" disabled={pending}>
          <SubmitLabel pending={pending} saved={saved} idle="Opslaan" done="Opgeslagen" />
        </Button>
        <FormError state={state} />
      </form>

      {balances.length > 0 ? (
        <div>
          <h3 className="mb-1 text-sm font-medium text-muted-foreground">Ingevulde bedragen</h3>
          <ul className="max-h-60 divide-y divide-border overflow-y-auto overflow-x-hidden">
            {balances.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-1.5 text-sm">
                <span className="flex-1 text-muted-foreground">{formatDay(b.day)}</span>
                <span className="font-medium tabular-nums">{formatEUR(b.amount)}</span>
                <form action={deleteBalance}>
                  <input type="hidden" name="id" value={b.id} />
                  <Button
                    type="submit"
                    variant="ghost"
                    size="icon"
                    aria-label={`Bedrag van ${formatDay(b.day)} verwijderen`}
                    className="hit-lg size-8 text-muted-foreground"
                  >
                    <X aria-hidden />
                  </Button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-4">
        <form method="post" onSubmit={keepFields(rename)} className="flex flex-wrap items-end gap-2">
          <input type="hidden" name="accountId" value={accountId} />
          <div className="w-52 space-y-2">
            <Label htmlFor={`${id}-name`}>Naam</Label>
            <Input ref={nameRef} key={name} id={`${id}-name`} name="name" defaultValue={name} autoComplete="off" />
          </div>
          {yearlyChange !== undefined ? (
            <div className="w-44 space-y-2">
              <Label htmlFor={`${id}-change`}>Verandering per jaar</Label>
              <div className="relative">
                <Input
                  id={`${id}-change`}
                  key={yearlyChange}
                  name="yearlyChange"
                  defaultValue={yearlyChange === null ? "" : String(yearlyChange).replace(".", ",")}
                  placeholder="bv. -15"
                  autoComplete="off"
                  className="pr-8"
                />
                <span aria-hidden className="absolute inset-y-0 right-3 flex items-center text-sm text-muted-foreground">
                  %
                </span>
              </div>
            </div>
          ) : null}
          <Button type="submit" variant="outline" disabled={renaming}>
            <SubmitLabel pending={renaming} saved={nameSaved} idle={yearlyChange === undefined ? "Hernoemen" : "Opslaan"} done={yearlyChange === undefined ? "Hernoemd" : "Opgeslagen"} />
          </Button>
          <FormError state={renamed} />
        </form>
        <ConfirmForm
          action={deleteAccount}
          id={accountId}
          label="Verwijderen"
          question={`“${name}” en alle ingevulde bedragen verwijderen?`}
          confirmLabel="Ja, verwijderen"
        />
      </div>
    </div>
  );
}
