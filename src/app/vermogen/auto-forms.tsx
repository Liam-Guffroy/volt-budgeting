"use client";

import { useActionState, useEffect, useId, useRef, useState } from "react";
import { Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { frequencyLabel, type Frequency } from "@/lib/budget";
import { formatEUR } from "@/lib/format";
import type { DayKey } from "@/lib/month";
import { parseBalance } from "@/lib/wealth";
import type { SplitPart } from "@/lib/wealth-rules";
import { DatePicker } from "../date-picker";
import { SubmitLabel, useJustSaved, useShakeOnError } from "../form-feedback";
import { FrequencySelect } from "../frequency-select";
import type { WealthState } from "./actions";
import { deleteMovement, deleteRule, linkBudget, saveRule } from "./auto-actions";
import { FormError, keepFields } from "./forms";

const initial: WealthState = {};
const SELECT =
  "h-10 w-full rounded-lg border border-border bg-card px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface Option {
  id: number;
  name: string;
}
export interface CostOption extends Option {
  amount: number;
  frequency: Frequency;
}
export interface Rule {
  id: number;
  expenseId: number | null;
  name: string;
  amount: number;
  frequency: Frequency;
  fromAccountId: number | null;
  toAccountId: number | null;
  toBux: boolean;
  split: SplitPart[];
  startDay: DayKey;
}

function DaySelect({ id, name, value }: { id: string; name: string; value: number }) {
  return (
    <select id={id} name={name} defaultValue={value} className={SELECT}>
      {Array.from({ length: 31 }, (_, i) => (
        <option key={i} value={i + 1}>
          {i === 30 ? "Laatste dag" : `De ${i + 1}e`}
        </option>
      ))}
    </select>
  );
}

export function LinkForm({
  accounts,
  linkedId,
  incomeDay,
  costsDay,
}: {
  accounts: Option[];
  linkedId: number | null;
  incomeDay: number;
  costsDay: number;
}) {
  const [state, action, pending] = useActionState(linkBudget, initial);
  const saved = useJustSaved(state);
  const id = useId();
  return (
    <form
      onSubmit={keepFields(action)}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_11rem_11rem_auto] lg:items-end"
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-account`}>Rekening</Label>
        <select id={`${id}-account`} name="accountId" defaultValue={linkedId ?? ""} className={SELECT}>
          <option value="">Geen</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-income`}>Maandinkomen komt op</Label>
        <DaySelect id={`${id}-income`} name="incomeDay" value={incomeDay} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-costs`}>Vaste kosten gaan af op</Label>
        <DaySelect id={`${id}-costs`} name="costsDay" value={costsDay} />
      </div>
      <Button type="submit" disabled={pending}>
        <SubmitLabel pending={pending} saved={saved} idle="Opslaan" done="Opgeslagen" />
      </Button>
      <FormError state={state} />
    </form>
  );
}

export function RuleForm({
  rule,
  accounts,
  costs,
  linkedId,
  assets,
  plan,
  today,
}: {
  /** Leave out to add a new one. */
  rule?: Rule;
  accounts: Option[];
  costs: CostOption[];
  linkedId: number | null;
  /** Shares and funds to choose from; empty when there's no BUX import. */
  assets: { assetId: string; name: string }[];
  /** The last purchases of the BUX plan, filled in to begin with. */
  plan: SplitPart[];
  today: DayKey;
}) {
  const [state, action, pending] = useActionState(saveRule, initial);
  const saved = useJustSaved(state);
  const id = useId();
  const nameRef = useRef<HTMLInputElement>(null);
  const amountRef = useRef<HTMLInputElement>(null);
  useShakeOnError(state, { name: nameRef, amount: amountRef });

  const [expenseId, setExpenseId] = useState(rule ? String(rule.expenseId ?? "") : String(costs[0]?.id ?? ""));
  const [to, setTo] = useState(rule ? (rule.toBux ? "bux" : String(rule.toAccountId ?? "")) : "");
  const [amount, setAmount] = useState(rule && !rule.expenseId ? String(rule.amount).replace(".", ",") : "");
  const [split, setSplit] = useState<Record<string, string>>(() =>
    Object.fromEntries((rule?.toBux ? rule.split : plan).map((p) => [p.assetId, String(p.amount).replace(".", ",")])),
  );
  useEffect(() => {
    if (!state.ok || rule) return;
    setTo("");
    setAmount("");
    if (nameRef.current) nameRef.current.value = "";
  }, [state, rule]);

  const cost = costs.find((c) => String(c.id) === expenseId);
  const total = cost ? cost.amount : (parseBalance(amount) ?? 0);
  const divided = Object.values(split).reduce((t, v) => t + (parseBalance(v) ?? 0), 0);
  const left = Math.round((total - divided) * 100) / 100;

  return (
    <form onSubmit={keepFields(action)} className="space-y-4">
      {rule ? <input type="hidden" name="ruleId" value={rule.id} /> : null}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor={`${id}-what`}>Wat</Label>
          <select
            id={`${id}-what`}
            name="expenseId"
            value={expenseId}
            onChange={(e) => setExpenseId(e.target.value)}
            className={SELECT}
          >
            {costs.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}: {formatEUR(c.amount)}, {frequencyLabel(c.frequency).toLowerCase()}
              </option>
            ))}
            <option value="">Iets anders…</option>
          </select>
          {cost ? (
            <p className="text-xs text-muted-foreground">
              Een vaste kost. Pas je het bedrag aan in de planner, dan volgt dit vanzelf.
            </p>
          ) : null}
        </div>
        {cost ? null : (
          <>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor={`${id}-name`}>Naam</Label>
              <Input
                ref={nameRef}
                id={`${id}-name`}
                name="name"
                defaultValue={rule?.name}
                placeholder="bv. Sparen"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-amount`}>Bedrag</Label>
              <Input
                ref={amountRef}
                id={`${id}-amount`}
                name="amount"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                inputMode="decimal"
                placeholder="0,00"
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-frequency`}>Hoe vaak</Label>
              <FrequencySelect id={`${id}-frequency`} name="frequency" defaultValue={rule?.frequency} />
            </div>
          </>
        )}
        <div className="space-y-2">
          <Label htmlFor={`${id}-from`}>Van</Label>
          <select
            id={`${id}-from`}
            name="from"
            defaultValue={rule ? (rule.fromAccountId ?? "") : (linkedId ?? "")}
            className={SELECT}
          >
            <option value="">Niet bijgehouden</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-to`}>Naar</Label>
          <select id={`${id}-to`} name="to" value={to} onChange={(e) => setTo(e.target.value)} className={SELECT}>
            <option value="">Kies…</option>
            {assets.length > 0 ? <option value="bux">BUX</option> : null}
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${id}-start`}>Eerste keer op</Label>
          <DatePicker id={`${id}-start`} name="startDay" defaultValue={rule?.startDay ?? today} />
        </div>
      </div>

      {to === "bux" ? (
        <fieldset className="min-w-0 rounded-xl border border-border p-4">
          <legend className="px-1 text-sm font-medium">Verdeling over je aandelen</legend>
          <ul className="max-h-80 space-y-2 overflow-y-auto pr-1">
            {assets.map((a) => (
              <li key={a.assetId} className="flex items-center gap-3">
                <label htmlFor={`${id}-${a.assetId}`} className="min-w-0 flex-1 truncate text-sm">
                  {a.name}
                </label>
                <Input
                  id={`${id}-${a.assetId}`}
                  name={`split:${a.assetId}`}
                  value={split[a.assetId] ?? ""}
                  onChange={(e) => setSplit((s) => ({ ...s, [a.assetId]: e.target.value }))}
                  inputMode="decimal"
                  placeholder="0,00"
                  autoComplete="off"
                  className="w-24 shrink-0 text-right tabular-nums"
                />
              </li>
            ))}
          </ul>
          <p
            className={
              left < 0 ? "mt-3 text-sm text-[var(--color-negative)]" : "mt-3 text-sm text-muted-foreground"
            }
          >
            {left < 0
              ? `Je verdeelt ${formatEUR(-left)} te veel.`
              : `${formatEUR(divided)} verdeeld, ${formatEUR(left)} blijft cash. De beurstaks gaat daar nog van af.`}
          </p>
        </fieldset>
      ) : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending}>
          <SubmitLabel
            pending={pending}
            saved={saved}
            idle={rule ? "Opslaan" : "Toevoegen"}
            done={rule ? "Opgeslagen" : "Toegevoegd"}
          />
        </Button>
        {rule ? (
          <p className="text-xs text-muted-foreground">Geldt voor de volgende keren.</p>
        ) : (
          <p className="text-xs text-muted-foreground">
            Bij een datum in het verleden worden de gemiste keren meteen bijgeteld.
          </p>
        )}
      </div>
      <FormError state={state} />
    </form>
  );
}

export function StopRule({ id, name }: { id: number; name: string }) {
  return (
    <form
      action={deleteRule}
      onSubmit={(e) => {
        if (!window.confirm(`"${name}" niet langer automatisch overschrijven? Wat al gebeurd is, blijft staan.`)) {
          e.preventDefault();
        }
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
        <Trash2 aria-hidden />
        Stoppen
      </Button>
    </form>
  );
}

export function UndoMovement({ id, label }: { id: number; label: string }) {
  return (
    <form action={deleteMovement}>
      <input type="hidden" name="id" value={id} />
      <Button
        type="submit"
        variant="ghost"
        size="icon"
        aria-label={`${label} ongedaan maken`}
        className="size-8 text-muted-foreground"
      >
        <X aria-hidden />
      </Button>
    </form>
  );
}
