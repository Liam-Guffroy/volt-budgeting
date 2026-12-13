"use client";

import { useActionState, useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { DayKey } from "@/lib/month";
import type { QuickAdd, QuickAddSet } from "@/lib/quick-adds";
import type { FormState } from "./actions";
import { ADD_TARGET, FOCUS_ADD_EVENT } from "./bottom-nav";
import { isOffline, queueEntry, type QueuedKind } from "./offline-queue";
import { QuickAddBar } from "./quick-add-bar";
import { showToast } from "./toaster";

/**
 * Adds a one-off entry (cost or income) on a chosen day of the month currently
 * being viewed.
 *
 * Shared by both one-time sections; the server action, quick-adds and
 * placeholder are what differ. Quick-adds carry no frequency — a one-off
 * belongs to a single month — so a click just fills the name and drops you in
 * the amount field. The same one can be used repeatedly (several shops a month).
 *
 * The date starts on today (or the nearest day of the viewed month) and is
 * limited to the viewed month, so an entry can't vanish into a month you're
 * not looking at. It snaps back to that default after each add.
 *
 * `idPrefix` keeps element ids unique, since two of these forms share a page.
 *
 * Without a connection (or when the request fails on the way) the entry is
 * kept on the device and sent later (offline-queue.tsx). After a cost is
 * saved, the server may say where its budget stands; that shows as a toast.
 */
export function OneTimeForm({
  dates,
  action,
  quickAdds,
  placeholder,
  idPrefix,
  kind,
}: {
  dates: { default: DayKey; min: DayKey; max: DayKey };
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  quickAdds: QuickAddSet;
  placeholder: string;
  idPrefix: string;
  kind: QueuedKind;
}) {
  const [state, formAction, pending] = useActionState(
    async (prev: FormState, formData: FormData): Promise<FormState> => {
      if (isOffline()) return keepForLater(formData);
      try {
        const result = await action(prev, formData);
        if (result.ok && result.notice) {
          showToast({ message: result.notice.text, tone: result.notice.tone });
        }
        return result;
      } catch {
        // The request never made it (a dead connection the browser didn't notice).
        return keepForLater(formData);
      }
    },
    {},
  );
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  // The menu's "+" lands here: on this page through an event, from another
  // page through the #eenmalige-kosten address. Only the cost form answers.
  useEffect(() => {
    if (kind !== "expense") return;
    // A frame later, so the section has unfolded (collapsible.tsx opens it).
    const focus = () =>
      requestAnimationFrame(() => {
        formRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        nameRef.current?.focus({ preventScroll: true });
      });
    if (window.location.hash === `#${ADD_TARGET}`) focus();
    window.addEventListener(FOCUS_ADD_EVENT, focus);
    return () => window.removeEventListener(FOCUS_ADD_EVENT, focus);
  }, [kind]);

  function keepForLater(formData: FormData): FormState {
    if (!queueEntry(kind, formData)) {
      return { error: "Geen verbinding. Vul naam, bedrag en datum in om het voor later te bewaren." };
    }
    showToast({
      tone: "warning",
      message: "Geen verbinding: bewaard op dit toestel, wordt verstuurd zodra je online bent.",
    });
    return { ok: true };
  }

  function applyQuickAdd(item: QuickAdd) {
    if (nameRef.current) nameRef.current.value = item.name;
    amountRef.current?.focus();
  }

  const nameId = `${idPrefix}-name`;
  const amountId = `${idPrefix}-amount`;
  const dateId = `${idPrefix}-date`;

  return (
    <div className="space-y-4">
      <QuickAddBar
        quickAdds={quickAdds}
        onApply={applyQuickAdd}
        getDraft={() => ({ name: nameRef.current?.value.trim() ?? "" })}
      />

      <form
        ref={formRef}
        action={formAction}
        className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_7rem_9.5rem_auto] sm:items-end"
      >
        <div className="space-y-2">
          <Label htmlFor={nameId}>Naam</Label>
          <Input ref={nameRef} id={nameId} name="name" placeholder={placeholder} />
        </div>

        <div className="space-y-2">
          <Label htmlFor={amountId}>Bedrag</Label>
          <Input
            ref={amountRef}
            id={amountId}
            name="amount"
            inputMode="decimal"
            placeholder="0,00"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor={dateId}>Datum</Label>
          {/* `key` remounts the input when the default changes (another
              month viewed), since defaultValue only applies on mount. */}
          <Input
            key={dates.default}
            id={dateId}
            name="date"
            type="date"
            required
            defaultValue={dates.default}
            min={dates.min}
            max={dates.max}
          />
        </div>

        <Button type="submit" disabled={pending}>
          {pending ? "Bezig…" : "Toevoegen"}
        </Button>

        {state.error ? (
          <p className="sm:col-span-4 text-sm text-[var(--color-negative)]">
            {state.error}
          </p>
        ) : null}
      </form>
    </div>
  );
}
