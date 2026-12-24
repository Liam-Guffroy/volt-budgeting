"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { REPEATS, type Repeat } from "@/lib/plans";
import { cn } from "@/lib/utils";

/** Small pieces the task, appointment and birthday forms share. */

export const SELECT =
  "h-11 w-full rounded-2xl border border-transparent bg-muted px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Field({ label, id, children, className }: { label: string; id: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

export function RepeatField({ value }: { value?: Repeat | null }) {
  const id = useId();
  return (
    <Field label="Hoe vaak" id={id}>
      <select id={id} name="repeat" defaultValue={value ?? ""} className={SELECT}>
        <option value="">Eén keer</option>
        {Object.entries(REPEATS).map(([key, label]) => (
          <option key={key} value={key}>
            {label}
          </option>
        ))}
      </select>
    </Field>
  );
}

export function NoteField({ value }: { value?: string | null }) {
  const id = useId();
  return (
    <Field label="Notitie" id={id}>
      <Input id={id} name="note" defaultValue={value ?? ""} maxLength={1000} autoComplete="off" />
    </Field>
  );
}

/** The fields most don't need, behind one button. */
export function MoreFields({ open: start, label, children }: { open: boolean; label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(start);
  if (open) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      className="-mx-1 flex min-h-11 items-center rounded-lg px-1 text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {label}
    </button>
  );
}

export const amountText = (v: number | null | undefined) => (v ? String(v).replace(".", ",") : "");
