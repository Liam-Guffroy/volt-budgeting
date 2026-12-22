"use client";

import { useActionState, useEffect, useRef } from "react";
import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BudgetProgress } from "@/lib/budgets";
import { formatEUR } from "@/lib/format";
import { deleteBudget, saveBudget, type FormState } from "./actions";
import { AnimatedList } from "./motion/animated-list";
import { BudgetMeter } from "./budget-meter";
import { UndoDeleteForm } from "./undo-delete-form";
import { SubmitLabel, useJustSaved, useShakeOnError } from "./form-feedback";

const initial: FormState = {};

/** "400" -> "400", "12.5" -> "12,5" for the amount field. */
function toInput(amount: number): string {
  return String(amount).replace(".", ",");
}

/**
 * Budgets on the planner: a form that adds a budget (or, for a name that
 * already has one, replaces its amount) and a meter per budget for the month
 * being viewed. The pencil on a meter loads it into the form.
 */
export function BudgetSection({
  budgets,
  suggestions,
  proposals,
  monthLabel,
}: {
  budgets: BudgetProgress[];
  /** Category names to offer while typing. */
  suggestions: string[];
  /** Budgets to start from, for categories without one. */
  proposals: { name: string; amount: number }[];
  monthLabel: string;
}) {
  const [state, formAction, pending] = useActionState(saveBudget, initial);
  const saved = useJustSaved(state);

  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: nameRef, amount: amountRef });

  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  function edit(budget: { name: string; amount: number }) {
    if (nameRef.current) nameRef.current.value = budget.name;
    if (amountRef.current) {
      amountRef.current.value = toInput(budget.amount);
      amountRef.current.focus();
      amountRef.current.select();
    }
  }

  return (
    <>
      {/* Form and budgets in one card. */}
      <Card className="overflow-hidden">
        <div className="p-6">
          <form
            ref={formRef}
            action={formAction}
            className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end"
          >
            <div className="space-y-2">
              <Label htmlFor="budget-name">Categorie</Label>
              <Input
                ref={nameRef}
                id="budget-name"
                name="name"
                list="budget-suggestions"
                placeholder="bv. Boodschappen"
                autoComplete="off"
              />
            </div>
            {/* Outside the field column, so it doesn't count toward its spacing. */}
            <datalist id="budget-suggestions">
              {suggestions.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>

            <div className="space-y-2">
              <Label htmlFor="budget-amount">Budget per maand</Label>
              <Input
                ref={amountRef}
                id="budget-amount"
                name="amount"
                inputMode="decimal"
                placeholder="0,00"
              />
            </div>

            <Button type="submit" disabled={pending}>
              <SubmitLabel pending={pending} saved={saved} idle="Bewaren" done="Bewaard" />
            </Button>

            {state.error ? (
              <p className="sm:col-span-3 text-sm text-[var(--color-negative)]">
                {state.error}
              </p>
            ) : null}
          </form>
          {proposals.length > 0 ? (
            <div className="mt-4">
              <p className="mb-2 text-xs text-muted-foreground">
                Voorstellen, naar wat je de voorbije drie maanden gemiddeld uitgaf
              </p>
              <div className="flex flex-wrap gap-2">
                {proposals.map((p) => (
                  <Button key={p.name} type="button" variant="outline" size="sm" onClick={() => edit(p)}>
                    {p.name} <span className="tabular-nums text-muted-foreground">{formatEUR(p.amount)}</span>
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
          <p className="mt-3 text-xs text-muted-foreground">
            Een budget telt alle eenmalige kosten met die naam, en de namen die je in die{" "}
            <Link href="/categorieen" className="font-medium text-foreground underline underline-offset-4">
              categorie
            </Link>{" "}
            zet (zoals Lidl bij Boodschappen). Bestaat het budget al, dan vervangt dit het bedrag.
          </p>
        </div>

        <div className="border-t border-border">
          {budgets.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              Nog geen budgetten. Stel er een in om te zien hoeveel je in {monthLabel} nog
              kunt uitgeven.
            </p>
          ) : (
            <AnimatedList className="divide-y divide-border">
              {budgets.map((b) => (
                <li key={b.id} className="px-4 py-3">
                  <BudgetMeter budget={b}>
                    <div className="-mr-2 flex items-center">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Budget ${b.name} aanpassen`}
                        onClick={() => edit(b)}
                      >
                        <Pencil />
                      </Button>
                      <UndoDeleteForm action={deleteBudget} id={b.id} label={`Budget ${b.name}`}>
                        <Button
                          type="submit"
                          size="icon"
                          variant="ghost"
                          aria-label={`Budget ${b.name} verwijderen`}
                        >
                          <Trash2 />
                        </Button>
                      </UndoDeleteForm>
                    </div>
                  </BudgetMeter>
                </li>
              ))}
            </AnimatedList>
          )}
        </div>
      </Card>
    </>
  );
}
