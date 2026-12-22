"use client";

import Link from "next/link";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { FileUp } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { explain, nameFor, parseBank, type BankLine } from "@/lib/bank";
import { formatDay, formatEUR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ShowMore } from "../show-more";
import { importLines, reviewContext, undoImport, type ImportResult } from "./actions";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_LINES = 3000;

interface Row extends BankLine {
  key: string;
  name: string;
  picked: boolean;
  /** Why it starts unticked. */
  because: string | null;
}

/** Banks still export in the old Windows encoding now and then. */
async function readText(file: File): Promise<string> {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** A fingerprint per line; two identical lines get different ones. */
async function fingerprints(lines: BankLine[]): Promise<string[]> {
  const times = new Map<string, number>();
  return Promise.all(
    lines.map(async ({ raw }) => {
      const n = (times.get(raw) ?? 0) + 1;
      times.set(raw, n);
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${n}|${raw}`));
      return [...new Uint8Array(hash)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
    }),
  );
}

/**
 * Pick a bank export, go through its lines, add the chosen ones. The file is
 * read here in the browser; only what is added goes to the server.
 */
export function BankImport() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    setResult(null);
    setRows(null);
    setNote(null);
    start(async () => {
      try {
        if (file.size > MAX_BYTES) return setError("Dat bestand is te groot (meer dan 8 MB).");
        const parsed = parseBank(await readText(file));
        if (!parsed.ok) return setError(parsed.error);
        if (parsed.lines.length > MAX_LINES) {
          return setError(`Dat zijn ${parsed.lines.length} verrichtingen. Exporteer een kortere periode, tot ${MAX_LINES}.`);
        }
        if (parsed.lines.length === 0) return setError("Er staan geen verrichtingen in euro in dit bestand.");
        const lines = [...parsed.lines].sort((a, b) => b.day.localeCompare(a.day));
        const keys = await fingerprints(lines);
        const context = await reviewContext({ keys, from: lines[lines.length - 1].day, to: lines[0].day });
        if (!context) return setError("Dit bestand kon niet nagekeken worden. Probeer het opnieuw.");

        const seen = new Set(context.seen);
        const fresh = lines.flatMap((l, i) => (seen.has(keys[i]) ? [] : [{ ...l, key: keys[i] }]));
        const reasons = explain(fresh, context.entries, context.fixed);
        setRows(
          fresh.map((l, i) => {
            const r = reasons[i];
            return {
              ...l,
              name: r?.name ?? nameFor(l, context.names),
              picked: r === null,
              because: r === null ? null : r.kind === "fixed" ? `lijkt je vaste “${r.name}”` : `staat er al als “${r.name}”`,
            };
          }),
        );
        setNote(
          [
            seen.size > 0 ? `${seen.size} ${seen.size === 1 ? "verrichting" : "verrichtingen"} van een vorige keer overgeslagen.` : "",
            parsed.otherCurrency > 0 ? `${parsed.otherCurrency} in een andere munt overgeslagen.` : "",
          ]
            .filter(Boolean)
            .join(" ") || null,
        );
      } catch {
        setError("Het bestand kon niet gelezen worden. Controleer je verbinding en probeer het opnieuw.");
      } finally {
        // So choosing the same file again counts as a change.
        if (input.current) input.current.value = "";
      }
    });
  }

  const change = (key: string, patch: Partial<Row>) =>
    setRows((all) => all?.map((r) => (r.key === key ? { ...r, ...patch } : r)) ?? null);

  const picked = useMemo(() => rows?.filter((r) => r.picked) ?? [], [rows]);
  const fresh = rows?.filter((r) => r.because === null) ?? [];
  const known = rows?.filter((r) => r.because !== null) ?? [];
  const nameless = picked.some((r) => !r.name.trim());
  const out = picked.reduce((t, r) => t + Math.min(r.amount, 0), 0);
  const inn = picked.reduce((t, r) => t + Math.max(r.amount, 0), 0);

  function save() {
    if (!rows) return;
    setError(null);
    start(async () => {
      try {
        const done = await importLines({
          add: picked.map(({ key, day, name, amount }) => ({ key, day, name, amount })),
          skip: rows.filter((r) => !r.picked).map((r) => r.key),
        });
        if (done.error) return setError(done.error);
        setResult(done);
        setRows(null);
        setNote(null);
      } catch {
        setError("Er is niets toegevoegd: de verbinding viel weg. Probeer het opnieuw.");
      }
    });
  }

  function undo() {
    if (!result?.undo) return;
    const { undo: what } = result;
    start(async () => {
      if (await undoImport(what).catch(() => false)) {
        setResult(null);
        setNote("Alles van daarnet is weer weg.");
      } else setError("Terugdraaien lukte niet. Probeer het opnieuw.");
    });
  }

  const added = (result?.costs ?? 0) + (result?.incomes ?? 0);

  return (
    <div className="space-y-6">
      <Card className="p-6">
        <h2 className="font-display text-lg font-bold">Kies de export van je bank</h2>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Download in de app of website van je bank je verrichtingen als CSV. Het bestand wordt op je eigen
          toestel gelezen; alleen wat je toevoegt, wordt bewaard.
        </p>
        <label
          htmlFor={id}
          className={cn(
            buttonVariants({ variant: rows ? "outline" : "default" }),
            "mt-5 cursor-pointer focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background",
            pending && "pointer-events-none opacity-50",
          )}
        >
          <FileUp aria-hidden />
          {pending && !rows ? "Bezig…" : rows ? "Ander bestand kiezen" : "CSV-bestand kiezen"}
          <input
            ref={input}
            id={id}
            type="file"
            accept=".csv,.txt,text/csv"
            disabled={pending}
            className="sr-only"
            onChange={(e) => choose(e.target.files?.[0])}
          />
        </label>
        {note ? (
          <p role="status" className="mt-3 text-sm text-muted-foreground">
            {note}
          </p>
        ) : null}
        {error && !rows ? (
          <p role="alert" className="mt-3 text-sm text-[var(--color-negative)]">
            {error}
          </p>
        ) : null}
      </Card>

      {result ? (
        <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
          <p role="status" className="text-sm">
            {added === 0
              ? "Niets toegevoegd. Deze verrichtingen komen de volgende keer niet meer terug."
              : `${added} ${added === 1 ? "post" : "posten"} toegevoegd${
                  result.incomes ? `, waarvan ${result.incomes} ${result.incomes === 1 ? "inkomst" : "inkomsten"}` : ""
                }.`}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" size="sm" disabled={pending} onClick={undo}>
              {pending ? "Bezig…" : "Ongedaan maken"}
            </Button>
            <Link href="/" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Naar de planner
            </Link>
          </div>
        </Card>
      ) : null}

      {rows && rows.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Alles uit dit bestand heb je al eerder ingelezen.
        </Card>
      ) : null}

      {rows && rows.length > 0 ? (
        <Card className="overflow-clip">
          <div className="p-6 pb-4">
            <h2 className="font-display text-lg font-bold">Kijk na wat erbij komt</h2>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Pas de naam aan waar nodig. Wat je niet aanvinkt, wordt overgeslagen en komt de volgende keer
              niet meer terug.
            </p>
          </div>
          {fresh.length > 0 ? (
            <ul className="divide-y divide-border border-t border-border">
              {fresh.map((r) => (
                <Line key={r.key} row={r} onChange={change} />
              ))}
            </ul>
          ) : (
            <p className="border-t border-border px-6 py-4 text-sm text-muted-foreground">
              Niets nieuws: alles hieronder lijkt er al in te zitten.
            </p>
          )}
          {known.length > 0 ? (
            <div className="border-t border-border">
              <p className="px-6 pt-4 text-sm font-medium">Zit er waarschijnlijk al in</p>
              <ShowMore count={known.length} className="px-6 pt-1">
                <ul className="divide-y divide-border border-t border-border">
                  {known.map((r) => (
                    <Line key={r.key} row={r} onChange={change} />
                  ))}
                </ul>
              </ShowMore>
            </div>
          ) : null}
          {/* Stays in reach while going through a long list. */}
          <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card px-6 py-4 max-lg:bottom-[calc(5.5rem+env(safe-area-inset-bottom))]">
            <p className="text-sm text-muted-foreground tabular-nums">
              {formatEUR(-out)} kosten{inn > 0 ? `, ${formatEUR(inn)} inkomsten` : ""}
            </p>
            <Button disabled={pending || nameless} onClick={save}>
              {pending
                ? "Bezig…"
                : picked.length === 0
                  ? "Alles overslaan"
                  : `${picked.length} ${picked.length === 1 ? "post" : "posten"} toevoegen`}
            </Button>
            {error || nameless ? (
              <p role="alert" className="basis-full text-sm text-[var(--color-negative)]">
                {error ?? "Geef elke aangevinkte post een naam."}
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function Line({ row, onChange }: { row: Row; onChange: (key: string, patch: Partial<Row>) => void }) {
  const said = [row.party, row.details].filter(Boolean).join(", ");
  return (
    <li className={cn("flex items-start gap-3 px-6 py-3", !row.picked && "text-muted-foreground")}>
      <label className="-m-3 flex size-11 shrink-0 cursor-pointer items-center justify-center">
        <input
          type="checkbox"
          checked={row.picked}
          onChange={(e) => onChange(row.key, { picked: e.target.checked })}
          aria-label={`${row.name} van ${formatDay(row.day)}, ${formatEUR(row.amount)}`}
          className="size-[1.125rem] cursor-pointer accent-primary"
        />
      </label>
      <div className="min-w-0 flex-1">
        <Input
          value={row.name}
          maxLength={120}
          onChange={(e) => onChange(row.key, { name: e.target.value })}
          aria-label={`Naam voor de verrichting van ${formatDay(row.day)}, ${formatEUR(row.amount)}`}
          aria-invalid={row.picked && !row.name.trim() ? true : undefined}
          className="h-9 rounded-xl px-3 font-medium pointer-coarse:h-11"
        />
        <p className="mt-1.5 line-clamp-2 break-words px-3 text-xs text-muted-foreground" title={said}>
          {formatDay(row.day)}
          {row.because ? `, ${row.because}` : ""}
          {said ? `. ${said}` : ""}
        </p>
      </div>
      <p
        className={cn(
          "shrink-0 pt-2 text-sm font-medium tabular-nums",
          row.amount > 0 && row.picked && "text-[var(--color-positive)]",
        )}
      >
        {row.amount > 0 ? "+" : ""}
        {formatEUR(row.amount)}
      </p>
    </li>
  );
}
