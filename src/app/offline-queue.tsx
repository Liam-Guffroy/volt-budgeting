"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CloudOff } from "lucide-react";
import { addOneTimeExpense, addOneTimeIncome } from "./actions";
import { showToast } from "./toaster";

/**
 * One-off costs and income added without a connection: kept in this browser's
 * localStorage and sent as soon as it's back online (on the `online` event, and
 * on every page load in case the app was closed in between).
 *
 * Each item remembers the account it was made under and is only ever sent by
 * that account, so a shared phone can't post one person's items to another.
 */

export type QueuedKind = "expense" | "income";

export interface QueuedEntry {
  id: string;
  account: number;
  kind: QueuedKind;
  name: string;
  amount: string;
  date: string;
  shared?: boolean;
}

const KEY = "volt_offline_queue";
const CHANGED = "volt:queue-changed";

/** The logged-in account, set by <OfflineSync> from the server. */
let currentAccount: number | null = null;
/** Set while a send is running, so overlapping triggers can't send twice. */
let flushing = false;

function read(): QueuedEntry[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function write(items: QueuedEntry[]) {
  try {
    if (items.length === 0) localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // Storage unavailable: nothing more we can do offline.
  }
  window.dispatchEvent(new Event(CHANGED));
}

/** True when the browser knows it has no connection. */
export function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Keep an entry for later. Returns false when it can't be kept. */
export function queueEntry(kind: QueuedKind, formData: FormData): boolean {
  if (currentAccount === null) return false;
  const name = String(formData.get("name") ?? "").trim();
  const amount = String(formData.get("amount") ?? "").trim();
  const date = String(formData.get("date") ?? "");
  if (!name || !amount || !date) return false;
  write([
    ...read(),
    {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      account: currentAccount,
      kind,
      name,
      amount,
      date,
      shared: formData.get("shared") === "on",
    },
  ]);
  return true;
}

const ACTIONS = {
  expense: addOneTimeExpense,
  income: addOneTimeIncome,
} as const;

/**
 * Sends the queue when possible and shows a small "n wachten op verbinding"
 * chip while anything is waiting. Rendered once, in the root layout.
 */
export function OfflineSync({ account }: { account: number | null }) {
  const router = useRouter();
  const [waiting, setWaiting] = useState(0);

  useEffect(() => {
    currentAccount = account;
  }, [account]);

  const count = useCallback(() => {
    setWaiting(
      account === null ? 0 : read().filter((e) => e.account === account).length,
    );
  }, [account]);

  const flush = useCallback(async () => {
    if (account === null || isOffline() || flushing) return;
    const mine = read().filter((e) => e.account === account);
    if (mine.length === 0) return;

    flushing = true;
    let sent = 0;
    try {
      for (const entry of mine) {
        const fd = new FormData();
        fd.set("name", entry.name);
        fd.set("amount", entry.amount);
        fd.set("date", entry.date);
        if (entry.shared) fd.set("shared", "on");
        let result;
        try {
          result = await ACTIONS[entry.kind]({}, fd);
        } catch {
          break; // Connection dropped again; try the rest next time.
        }
        // Sent, or refused for good (bad amount): either way it leaves the queue.
        write(read().filter((e) => e.id !== entry.id));
        if (result.ok) sent++;
        else
          showToast({
            tone: "danger",
            message: `“${entry.name}” niet bewaard: ${result.error ?? "ongeldig"}`,
          });
      }
    } finally {
      flushing = false;
    }

    if (sent > 0) {
      router.refresh();
      showToast({
        tone: "success",
        message:
          sent === 1
            ? "1 offline post verstuurd"
            : `${sent} offline posten verstuurd`,
      });
    }
  }, [account, router]);

  useEffect(() => {
    count();
    void flush();
    const onOnline = () => void flush();
    window.addEventListener(CHANGED, count);
    window.addEventListener("storage", count);
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener(CHANGED, count);
      window.removeEventListener("storage", count);
      window.removeEventListener("online", onOnline);
    };
  }, [count, flush]);

  if (waiting === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[calc(4.75rem+env(safe-area-inset-top))] z-40 flex justify-center px-4 lg:top-4">
      <p
        role="status"
        className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-md"
      >
        <CloudOff className="size-4 text-[var(--color-warning)]" aria-hidden />
        {waiting === 1
          ? "1 post wacht op verbinding"
          : `${waiting} posten wachten op verbinding`}
      </p>
    </div>
  );
}
