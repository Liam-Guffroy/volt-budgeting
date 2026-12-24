"use client";

import Link from "next/link";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { FileUp } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { bankText, betweenAccounts, explain, nameFor, parseBank, type BankLine } from "@/lib/bank";
import { formatDay, formatEUR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ShowMore } from "../show-more";
import { importLines, reviewContext, undoImport, type ImportResult } from "./actions";

const MAX_BYTES = 8 * 1024 * 1024;
const MAX_LINES = 10000;
/** Lines on screen at first, and per "Toon meer". */
const PAGE = 100;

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

interface ReadFile {
  name: string;
  error?: string;
  lines: BankLine[];
  keys: string[];
  otherCurrency: number;
}

/** One export: its lines with their fingerprints, or what's wrong with it. */
async function readFile(file: File): Promise<ReadFile> {
  const none = { name: file.name, lines: [], keys: [], otherCurrency: 0 };
  if (file.size > MAX_BYTES) return { ...none, error: "Dat bestand is te groot (meer dan 8 MB)." };
  try {
    const parsed = parseBank(await readText(file));
    if (!parsed.ok) return { ...none, error: parsed.error };
    return { ...none, lines: parsed.lines, keys: await fingerprints(parsed.lines), otherCurrency: parsed.otherCurrency };
  } catch {
    return { ...none, error: "Dit bestand kon niet gelezen worden." };
  }
}

/**
 * Pick one or more bank exports, go through their lines, add the chosen ones.
 * The files are read here in the browser; only what is added goes to the server.
 */
export function BankImport() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [pending, start] = useTransition();
  const [shown, setShown] = useState(PAGE);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  function choose(files: File[]) {
    if (files.length === 0) return;
    setError(null);
    setResult(null);
    setRows(null);
    setNote(null);
    setShown(PAGE);
    start(async () => {
      try {
        const read = await Promise.all(files.map(readFile));
        // One bad file doesn't hold up the others.
        const bad = read.flatMap((r) => (r.error ? [files.length > 1 ? `${r.name}: ${r.error}` : r.error] : []));
        const good = read.filter((r) => !r.error);
        if (good.length === 0) return setError(bad.join(" "));

        // The same line in two exports that overlap counts once.
        const all = new Map<string, BankLine & { key: string; file: number }>();
        let twice = 0;
        good.forEach((r, file) =>
          r.lines.forEach((l, i) => {
            if (all.has(r.keys[i])) twice++;
            else all.set(r.keys[i], { ...l, key: r.keys[i], file });
          }),
        );
        if (all.size > MAX_LINES) {
          return setError(`Dat zijn samen ${all.size} verrichtingen. Kies minder bestanden tegelijk, tot ${MAX_LINES}.`);
        }
        if (all.size === 0) return setError(`Er staan geen verrichtingen in euro in ${files.length > 1 ? "deze bestanden" : "dit bestand"}.`);
        const lines = [...all.values()].sort((a, b) => b.day.localeCompare(a.day));
        const keys = lines.map((l) => l.key);
        const otherCurrency = good.reduce((t, r) => t + r.otherCurrency, 0);
        const context = await reviewContext({ keys, from: lines[lines.length - 1].day, to: lines[0].day });
        if (!context) return setError("De verrichtingen konden niet nagekeken worden. Probeer het opnieuw.");

        const seen = new Set(context.seen);
        const fresh = lines.filter((l) => !seen.has(l.key));
        const reasons = explain(fresh, context.entries, context.fixed);
        const own = betweenAccounts(fresh);
        setRows(
          fresh.map(({ file: _, ...l }, i) => {
            const r = reasons[i];
            return {
              ...l,
              name: r?.name ?? nameFor(l, context.names),
              picked: r === null && !own[i],
              because: r === null ? (own[i] ? "lijkt een overschrijving tussen je eigen rekeningen" : null) : r.kind === "fixed" ? `lijkt je vaste “${r.name}”` : `staat er al als “${r.name}”`,
            };
          }),
        );
        setNote(
          [
            files.length > 1 ? `${good.length} van ${files.length} bestanden ingelezen.` : "",
            ...bad,
            twice > 0 ? `${twice} ${twice === 1 ? "verrichting stond" : "verrichtingen stonden"} in meer dan één bestand en ${twice === 1 ? "telt" : "tellen"} één keer.` : "",
            seen.size > 0 ? `${seen.size} ${seen.size === 1 ? "verrichting" : "verrichtingen"} van een vorige keer overgeslagen.` : "",
            otherCurrency > 0 ? `${otherCurrency} in een andere munt overgeslagen.` : "",
          ]
            .filter(Boolean)
            .join(" ") || null,
        );
      } catch {
        setError(files.length > 1 ? "De bestanden konden niet gelezen worden. Controleer je verbinding en probeer het opnieuw." : "Het bestand kon niet gelezen worden. Controleer je verbinding en probeer het opnieuw.");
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
      <Card
        className={cn("p-6 transition-shadow", over && "ring-2 ring-primary")}
        onDragOver={(e) => {
          if (pending || !e.dataTransfer.types.includes("Files")) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (!pending) choose([...e.dataTransfer.files]);
        }}
      >
        <h2 className="font-display text-lg font-bold">Kies de export van je bank</h2>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          Download in de app of website van je bank je verrichtingen als CSV. Je kunt meerdere
          bestanden tegelijk kiezen of hierheen slepen, ook van verschillende rekeningen. Ze worden op je eigen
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
          {pending && !rows ? "Bezig…" : rows ? "Andere bestanden kiezen" : "CSV-bestanden kiezen"}
          <input
            ref={input}
            id={id}
            type="file"
            multiple
            accept=".csv,.txt,text/csv"
            disabled={pending}
            className="sr-only"
            onChange={(e) => choose([...(e.target.files ?? [])])}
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
            <Link href="/planner" className={buttonVariants({ variant: "outline", size: "sm" })}>
              Naar de planner
            </Link>
          </div>
        </Card>
      ) : null}

      {rows && rows.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          Dit heb je allemaal al eerder ingelezen.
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
          {fresh.length > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-6 py-2">
              <p className="text-xs text-muted-foreground">{fresh.length} nieuwe verrichtingen</p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  const on = !fresh.every((r) => r.picked);
                  setRows(rows.map((r) => (r.because === null ? { ...r, picked: on } : r)));
                }}
              >
                {fresh.every((r) => r.picked) ? "Alles uitvinken" : "Alles aanvinken"}
              </Button>
            </div>
          ) : null}
          {fresh.length > 0 ? (
            <>
              <ul className="divide-y divide-border border-t border-border">
                {fresh.slice(0, shown).map((r) => (
                  <Line key={r.key} row={r} onChange={change} />
                ))}
              </ul>
              {fresh.length > shown ? (
                <div className="flex flex-wrap items-center gap-3 border-t border-border px-6 py-3">
                  <Button variant="outline" size="sm" onClick={() => setShown(shown + PAGE)}>
                    Toon er nog {Math.min(PAGE, fresh.length - shown)}
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    {shown} van {fresh.length} op het scherm. De andere tellen ook mee.
                  </p>
                </div>
              ) : null}
            </>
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
  const said = bankText(row);
  return (
    <li className={cn("flex items-start gap-3 px-6 py-3", !row.picked && "text-muted-foreground")}>
      <label className="-m-3 flex size-11 shrink-0 cursor-pointer items-center justify-center">
        <input
          type="checkbox"
          checked={row.picked}
          onChange={(e) => onChange(row.key, { picked: e.target.checked })}
          aria-label={`${row.name} van ${formatDay(row.day)}, ${formatEUR(row.amount)}`}
          className="check size-[1.125rem]"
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
