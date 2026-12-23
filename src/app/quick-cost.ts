import { formatDay, formatEUR } from "@/lib/format";
import { todayKey, type DayKey } from "@/lib/month";
import { takeDate } from "@/lib/when";
import { addOneTimeExpense } from "./actions";
import { isOffline, queueEntry } from "./offline-queue";
import { showToast } from "./toaster";

/** A cost typed as one line, for Ctrl+K and the sidebar. */

/**
 * "colruyt 23,50" as a cost, "tandarts 80 15/1" or "… vrijdag" on that day.
 * `exact` when it has cents or a day, so it can hardly be anything else.
 */
export function asCost(typed: string): { name: string; amount: number; exact: boolean; day: DayKey } | null {
  const today = todayKey();
  const dated = takeDate(typed, today);
  const text = dated?.rest ?? typed;
  const m = /^(.*\S)\s+€?\s?(\d{1,6})(?:[.,](\d{1,2}))?\s?€?$/.exec(text.trim());
  if (!m) return null;
  const amount = Number(`${m[2]}.${m[3] ?? "0"}`);
  if (amount <= 0) return null;
  return { name: m[1].charAt(0).toUpperCase() + m[1].slice(1), amount, exact: m[3] !== undefined || dated !== null, day: dated?.day ?? today };
}

/** Add it on its day, or keep it on this device without a connection. False when it's neither. */
export async function addCost(text: string): Promise<boolean> {
  const cost = asCost(text);
  if (!cost) return false;
  const data = new FormData();
  data.set("name", cost.name);
  data.set("amount", cost.amount.toFixed(2).replace(".", ","));
  data.set("date", cost.day);
  const later = () => {
    const kept = queueEntry("expense", data);
    showToast(
      kept
        ? { tone: "warning", message: "Geen verbinding: bewaard op dit toestel, wordt verstuurd zodra je online bent." }
        : { tone: "danger", message: "Geen verbinding, de kost is niet toegevoegd." },
    );
    return Boolean(kept);
  };
  if (isOffline()) return later();
  try {
    const result = await addOneTimeExpense({}, data);
    showToast(
      result.ok
        ? { tone: "success", message: `${cost.name} van ${formatEUR(cost.amount)} ${cost.day > todayKey() ? "gepland" : "toegevoegd"}${cost.day === todayKey() ? "" : `, op ${formatDay(cost.day)}`}` }
        : { tone: "danger", message: result.error ?? "De kost is niet toegevoegd." },
    );
    if (result.notice) showToast({ message: result.notice.text, tone: result.notice.tone });
    return result.ok === true;
  } catch {
    return later();
  }
}
