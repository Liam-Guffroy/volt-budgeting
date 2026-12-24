"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { formatDay, formatEUR } from "@/lib/format";
import { todayKey } from "@/lib/month";
import { cn } from "@/lib/utils";
import { asPlan } from "@/lib/quick-plan";
import { addQuickPlan } from "./plan-actions";
import { describePlan } from "./plans/quick-plan";
import { addCost, asCost } from "./quick-cost";
import { showToast } from "./toaster";

interface Option {
  key: string;
  label: string;
  href: string;
}

/** Put the cursor in a field of the page being opened, once it's there. */
function focusSoon(id: string, tries = 40) {
  const field = document.getElementById(id);
  if (field) field.focus();
  else if (tries > 0) window.setTimeout(() => focusSoon(id, tries - 1), 100);
}

/** Without accents or case, so "categorieen" finds "Categorieën". */
const plain = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Ctrl+K (or ⌘K): type a page's name and press Enter to go there, or anything
 * else to search the one-time entries. "colruyt 23,50" adds that cost, "tandarts 80 15/1" plans it,
 * "tandarts vrijdag 14:00" is an appointment and anything else can be a task. No open or close animation: something
 * used by keyboard, many times a day, should just be there.
 */
export function CommandMenu({ pages }: { pages: { key: string; href: string; label: string }[] }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const id = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== "k") return;
      e.preventDefault();
      if (dialog.current?.open) return dialog.current.close();
      setText("");
      setAt(0);
      dialog.current?.showModal();
      input.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  const options = useMemo<Option[]>(() => {
    const q = plain(text.trim());
    const found: Option[] = [
      ...pages,
      { key: "nieuw", href: "/planner", label: "Kost toevoegen" },
    ].filter((p) => plain(p.label).includes(q));
    if (!q) return found;
    const search = { key: "zoek", href: `/zoeken?q=${encodeURIComponent(text.trim())}`, label: `Zoek “${text.trim()}” in je posten` };
    const cost = asCost(text);
    const plan = asPlan(text, todayKey());
    const plans: Option[] = plan ? [{ key: "plan", href: "", label: `Voeg toe: ${describePlan(plan)}` }] : [];
    // A time, a price or a day can only be a plan; one word is more likely a search.
    if (!cost || plan?.time) return plan && (plan.time || plan.amount || plan.day) ? [...found, ...plans, search] : [...found, search, ...plans];
    const add = { key: "voegtoe", href: "", label:
        cost.day > todayKey()
          ? `Plan ${cost.name} van ${formatEUR(cost.amount)} op ${formatDay(cost.day)}`
          : `Voeg ${cost.name} van ${formatEUR(cost.amount)} toe, ${cost.day === todayKey() ? "vandaag" : `op ${formatDay(cost.day)}`}` };
    // "iphone 15" is more likely a search than a cost of 15 euros.
    return cost.exact ? [...found, add, ...plans, search] : [...found, search, add, ...plans];
  }, [text, pages]);
  const current = Math.min(at, options.length - 1);

  function go(option: Option | undefined) {
    if (!option) return;
    dialog.current?.close();
    if (option.key === "plan") {
      return void addQuickPlan(text)
        .catch(() => ({ ok: false, message: "Geen verbinding: het is niet toegevoegd." }))
        .then((r) => showToast({ tone: r.ok ? "success" : "danger", message: r.message }));
    }
    if (option.key === "voegtoe") return void addCost(text);
    router.push(option.href);
    if (option.key === "nieuw") focusSoon("one-time-name");
  }

  return (
    <dialog
      ref={dialog}
      aria-label="Snel naar"
      onClick={(e) => {
        if (e.target === e.currentTarget) dialog.current?.close();
      }}
      className="mx-auto mt-[12dvh] w-[min(32rem,calc(100vw-2rem))] rounded-3xl border border-border bg-card p-0 text-foreground shadow-xl backdrop:bg-black/50"
    >
      <div className="p-2">
        <div className="flex items-center gap-3 px-3">
          <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
          <input
            ref={input}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setAt(0);
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                e.preventDefault();
                const step = e.key === "ArrowDown" ? 1 : -1;
                setAt((current + step + options.length) % options.length);
              } else if (e.key === "Enter") {
                e.preventDefault();
                go(options[current]);
              }
            }}
            role="combobox"
            aria-expanded
            aria-controls={`${id}-list`}
            aria-activedescendant={options[current] ? `${id}-${options[current].key}` : undefined}
            aria-label="Pagina of post zoeken"
            placeholder="Pagina, post of kost: tandarts 80 15/1"
            autoComplete="off"
            className="h-12 w-full bg-transparent text-base placeholder:text-muted-foreground focus:outline-none"
          />
        </div>
        <ul id={`${id}-list`} role="listbox" aria-label="Resultaten" className="mt-1 max-h-[50dvh] overflow-y-auto border-t border-border pt-2">
          {options.map((o, i) => (
            <li
              key={o.key}
              id={`${id}-${o.key}`}
              role="option"
              aria-selected={i === current}
              onPointerMove={() => setAt(i)}
              onClick={() => go(o)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center rounded-2xl px-3 text-sm font-medium",
                i === current && "bg-muted",
              )}
            >
              {o.label}
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
