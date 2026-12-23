"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDay, formatEUR } from "@/lib/format";
import { todayKey } from "@/lib/month";
import { addCost, asCost } from "./quick-cost";

/** Add a cost from any page: "bakker 5", "colruyt 23,50 gisteren", "tandarts 80 15/1". */
export function SideAdd() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(false);
  const cost = asCost(text);

  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy) return;
        if (!cost) return setWrong(true);
        setBusy(true);
        const added = await addCost(text);
        setBusy(false);
        if (added) setText("");
      }}
    >
      <label htmlFor="side-add" className="text-[13px] font-semibold">
        Kost toevoegen
      </label>
      <Input
        id="side-add"
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setWrong(false);
        }}
        placeholder="bv. bakker 5 morgen"
        autoComplete="off"
        aria-describedby="side-add-hint"
        aria-invalid={wrong || undefined}
        className="mt-1.5"
      />
      <p id="side-add-hint" role={wrong ? "alert" : undefined} className={`mt-1.5 truncate text-xs ${wrong ? "text-[var(--color-negative)]" : "text-muted-foreground"}`}>
        {wrong
          ? "Zet er een bedrag bij: bakker 5"
          : cost
            ? `${formatEUR(cost.amount)}, ${cost.day === todayKey() ? "vandaag" : formatDay(cost.day)}`
            : "Een dag erbij mag ook"}
      </p>
      <Button type="submit" size="sm" disabled={busy} className="mt-2 w-full">
        {busy ? "Bezig…" : "Toevoegen"}
      </Button>
    </form>
  );
}
