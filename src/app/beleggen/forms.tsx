"use client";

import { useActionState, useId, useRef, useState } from "react";
import { FileUp, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import Link from "next/link";
import { Label } from "@/components/ui/label";
import { DatePicker } from "../date-picker";
import {
  clearInvestments,
  importBux,
  setSymbol,
  type ImportState,
  type SymbolState,
} from "./actions";

const initial: ImportState = {};

/** Pick the BUX export and read it in. */
export function ImportForm({ compact }: { compact?: boolean }) {
  const [state, formAction, pending] = useActionState(importBux, initial);
  const [fileName, setFileName] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const id = useId();

  return (
    <form ref={formRef} action={formAction} className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label
          htmlFor={id}
          className={cn(buttonVariants({ variant: "outline" }), "cursor-pointer focus-within:ring-2 focus-within:ring-ring")}
        >
          <FileUp aria-hidden />
          {fileName ?? (compact ? "Nieuwe export kiezen" : "CSV-bestand kiezen")}
          <input
            id={id}
            type="file"
            name="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={(e) => setFileName(e.target.files?.[0]?.name ?? null)}
          />
        </label>
        <Button type="submit" disabled={pending || !fileName}>
          {pending ? "Bezig met inlezen…" : "Importeren"}
        </Button>
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-[var(--color-negative)]">
          {state.error}
        </p>
      ) : state.message ? (
        <p role="status" className="text-sm text-[var(--color-positive)]">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}

/** Wipe the imported rows, after a confirmation. */
export function ClearForm() {
  return (
    <form
      action={clearInvestments}
      onSubmit={(e) => {
        if (!window.confirm("Alle ingelezen BUX-transacties wissen? Je kan ze daarna opnieuw importeren.")) {
          e.preventDefault();
        }
      }}
    >
      <Button type="submit" variant="ghost" size="sm" className="text-muted-foreground">
        <Trash2 aria-hidden />
        Ingelezen gegevens wissen
      </Button>
    </form>
  );
}

const noSymbol: SymbolState = {};

/** Change which listing prices a share. */
export function SymbolForm({
  assetId,
  symbol,
  label,
}: {
  assetId: string;
  symbol: string | null;
  label: string;
}) {
  const [state, formAction, pending] = useActionState(setSymbol, noSymbol);
  const id = useId();
  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="assetId" value={assetId} />
      <label htmlFor={id} className="sr-only">
        Ticker voor {label}
      </label>
      <input
        id={id}
        name="symbol"
        defaultValue={symbol ?? ""}
        placeholder="automatisch"
        autoCapitalize="characters"
        autoComplete="off"
        spellCheck={false}
        className="h-9 w-32 rounded-xl border border-border bg-card px-3 text-sm uppercase placeholder:normal-case focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />
      <Button type="submit" variant="outline" size="sm" disabled={pending}>
        {pending ? "Bezig…" : "Opslaan"}
      </Button>
      {state.error ? (
        <p role="alert" className="basis-full text-xs text-[var(--color-negative)]">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}

/**
 * Which stretch of time the page looks at: quick choices, or two dates. A
 * plain GET form, so the period is in the address and survives a reload.
 */
export function PeriodPicker({
  today,
  first,
  from,
  to,
  presets,
}: {
  today: string;
  first: string;
  from: string | null;
  to: string | null;
  presets: { key: string; label: string; href: string; active: boolean }[];
}) {
  const custom = (from !== null || to !== null) && !presets.some((p) => p.active);
  const [open, setOpen] = useState(custom);
  const ids = { from: useId(), to: useId() };
  const chip = (active: boolean) =>
    cn(
      "rounded-full border px-3 py-1.5 text-sm transition-colors",
      active
        ? "border-primary bg-primary text-primary-foreground"
        : "border-border bg-card hover:bg-muted",
    );
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 text-sm text-muted-foreground">Periode</span>
        {presets.map((p) => (
          <Link key={p.key} href={p.href} aria-current={p.active ? "page" : undefined} className={chip(p.active)}>
            {p.label}
          </Link>
        ))}
        <button type="button" className={chip(custom || open)} aria-expanded={open} onClick={() => setOpen(!open)}>
          Kies data
        </button>
      </div>
      {open ? (
        <form method="get" action="/beleggen" className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor={ids.from}>Van</Label>
            <DatePicker id={ids.from} name="van" defaultValue={from ?? first} min={first} max={today} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={ids.to}>Tot</Label>
            <DatePicker
              id={ids.to}
              name="tot"
              defaultValue={to ?? ""}
              min={first}
              max={today}
              optional
              placeholder="Vandaag"
            />
          </div>
          <Button type="submit">Toon</Button>
        </form>
      ) : null}
    </div>
  );
}
