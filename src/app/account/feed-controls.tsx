"use client";

import { useId, useState, useTransition } from "react";
import { CalendarPlus } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { showToast } from "../toaster";
import { createFeed, removeFeed, setFeedAmounts } from "./feed-actions";

export function FeedControls({ link, amounts }: { link: string | null; amounts: boolean }) {
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState<"new" | "off" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = useId();

  const run = (work: () => Promise<void>, done?: string) => {
    setError(null);
    start(async () => {
      try {
        await work();
        setAsking(null);
        if (done) showToast({ tone: "success", message: done });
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

  if (!link) {
    return (
      <div className="space-y-4">
        <p className="max-w-prose text-sm">
          Volt maakt een geheime link die je agenda volgt. Wat je hier verandert, komt daar vanzelf bij. Wie de link
          heeft, kan meelezen, dus deel hem niet.
        </p>
        <Button type="button" disabled={pending} onClick={() => run(createFeed)}>
          <CalendarPlus aria-hidden />
          {pending ? "Bezig…" : "Link maken"}
        </Button>
        {problem}
      </div>
    );
  }

  const webcal = link.replace(/^https?:/, "webcal:");
  async function copy(field: HTMLInputElement | null) {
    field?.select();
    try {
      await navigator.clipboard.writeText(link!);
      showToast({ tone: "success", message: "Link gekopieerd" });
    } catch {
      setError("Kopiëren lukte niet. De link staat geselecteerd, kopieer hem zelf.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <a
          href={`https://calendar.google.com/calendar/u/0/r?cid=${encodeURIComponent(webcal)}`}
          target="_blank"
          rel="noreferrer"
          className={buttonVariants()}
        >
          Google Agenda
        </a>
        <a href={webcal} className={buttonVariants({ variant: "outline" })}>
          Apple Agenda of Outlook
        </a>
      </div>
      <p className="max-w-prose text-sm text-muted-foreground">
        Google Agenda koppel je het best op een computer; daarna staat het ook op je gsm. Google haalt wijzigingen maar
        een paar keer per dag op, dus iets nieuws kan er een dag over doen.
      </p>

      <div className="max-w-xl space-y-2">
        <Label htmlFor={`${id}-link`}>Of voeg deze link zelf toe</Label>
        <div className="flex gap-2">
          <Input
            id={`${id}-link`}
            readOnly
            value={link}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1"
          />
          <Button
            type="button"
            variant="outline"
            onClick={() => copy(document.getElementById(`${id}-link`) as HTMLInputElement | null)}
          >
            Kopieer
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">Wie deze link heeft, kan meelezen. Deel hem niet.</p>
      </div>

      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input
          key={String(amounts)}
          type="checkbox"
          className="check"
          defaultChecked={amounts}
          disabled={pending}
          onChange={(e) => {
            const on = e.currentTarget.checked;
            run(() => setFeedAmounts(on), on ? "Bedragen staan erbij" : "Alleen de namen staan erbij");
          }}
        />
        <span>Zet de bedragen erbij</span>
      </label>

      {asking ? (
        <div className="space-y-3 border-t border-border pt-4">
          <p className="max-w-prose text-sm">
            {asking === "new"
              ? "De oude link stopt dan meteen. Je moet de nieuwe opnieuw toevoegen in je agenda."
              : "De link stopt meteen en je agenda krijgt niets nieuws meer. Haal Volt daar ook zelf weg."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              disabled={pending}
              onClick={() =>
                asking === "new" ? run(createFeed, "Nieuwe link gemaakt") : run(removeFeed, "De koppeling is uit")
              }
            >
              {pending ? "Bezig…" : asking === "new" ? "Nieuwe link maken" : "Koppeling uitzetten"}
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={pending} onClick={() => setAsking(null)}>
              Annuleer
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button type="button" size="sm" variant="outline" onClick={() => setAsking("new")}>
            Nieuwe link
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
