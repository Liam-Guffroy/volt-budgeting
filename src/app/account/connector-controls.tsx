"use client";

import { useId, useState, useTransition } from "react";
import { Mic } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { showToast } from "../toaster";
import { createConnectorKey, removeConnectorKey } from "./connector-actions";

export function ConnectorControls({ address, on, lastUsed }: { address: string; on: boolean; lastUsed: string | null }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState<"new" | "off" | null>(null);
  // Only known right after making it: Volt keeps no copy.
  const [key, setKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (work: () => Promise<string | void>, done: string) => {
    setError(null);
    start(async () => {
      try {
        setKey((await work()) ?? null);
        setAsking(null);
        showToast({ tone: "success", message: done });
      } catch {
        setError("Dat is niet gelukt. Probeer het opnieuw.");
      }
    });
  };
  const problem = error ? (
    <p role="alert" className="text-sm text-[var(--color-negative)]">
      {error}
    </p>
  ) : null;

  if (!on) {
    return (
      <div className="space-y-4">
        <p className="max-w-prose text-sm">
          Claude kan dan je agenda, taken, saldo en budgetten lezen, iets toevoegen en taken afvinken. Iets wijzigen of
          verwijderen kan het niet, en je beleggingen en vermogen ziet het niet. Wat je vraagt, gaat naar Claude.
        </p>
        <Button type="button" disabled={pending} onClick={() => run(createConnectorKey, "Sleutel gemaakt")}>
          <Mic aria-hidden />
          {pending ? "Bezig…" : "Sleutel maken"}
        </Button>
        {problem}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {key ? (
        <>
          <ol className="max-w-prose list-decimal space-y-1.5 pl-5 text-sm">
            <li>
              Open op een computer{" "}
              <a
                href="https://claude.ai/customize/connectors"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-primary underline underline-offset-4"
              >
                de connectors van Claude
              </a>{" "}
              en voeg een eigen connector toe met de naam Volt.
            </li>
            <li>Plak het adres hieronder.</li>
            <li>Kies als aanmelding “API key”, verstuurd als “Authorization: Bearer”, en plak de sleutel.</li>
            <li>Daarna staat Volt ook in de Claude-app op je gsm.</li>
          </ol>
          <CopyField label="Adres" value={address} />
          <div className="space-y-2">
            <CopyField label="Sleutel" value={key} />
            <p className="max-w-prose text-sm text-muted-foreground">
              Kopieer hem nu, want Volt toont hem maar één keer. Wie de sleutel heeft, kan meelezen en dingen toevoegen,
              dus deel hem niet.
            </p>
          </div>
        </>
      ) : (
        <>
          <p className="text-sm">{lastUsed ? `Laatst gebruikt op ${lastUsed}.` : "Nog niet gebruikt."}</p>
          <CopyField label="Adres" value={address} />
        </>
      )}

      {asking ? (
        <div className="space-y-3 border-t border-border pt-4">
          <p className="max-w-prose text-sm">
            {asking === "new"
              ? "De oude sleutel stopt dan meteen. Je moet de nieuwe invullen bij de connector in Claude."
              : "De sleutel stopt meteen en Claude kan niet meer aan Volt. Wat al toegevoegd is, blijft staan."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={pending}
              onClick={() =>
                asking === "new" ? run(createConnectorKey, "Nieuwe sleutel gemaakt") : run(removeConnectorKey, "De koppeling is uit")
              }
            >
              {pending ? "Bezig…" : asking === "new" ? "Nieuwe sleutel maken" : "Koppeling uitzetten"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(null)}>
              Annuleer
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button type="button" size="sm" variant="outline" onClick={() => setAsking("new")}>
            Nieuwe sleutel
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setAsking("off")}>
            Uitzetten
          </Button>
        </div>
      )}
      {problem}
    </div>
  );
}

function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  async function copy() {
    const field = document.getElementById(id) as HTMLInputElement | null;
    field?.select();
    try {
      await navigator.clipboard.writeText(value);
      showToast({ tone: "success", message: `${label} gekopieerd` });
    } catch {
      showToast({ tone: "danger", message: "Kopiëren lukte niet. De tekst staat geselecteerd, kopieer hem zelf." });
    }
  }
  return (
    <div className="max-w-xl space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input id={id} readOnly value={value} autoComplete="off" onFocus={(e) => e.currentTarget.select()} className="min-w-0 flex-1" />
        <Button type="button" variant="outline" onClick={copy} aria-label={`${label} kopiëren`}>
          Kopieer
        </Button>
      </div>
    </div>
  );
}
