"use client";

import { useActionState, useId, useRef, useState } from "react";
import { FileUp, Trash2 } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
