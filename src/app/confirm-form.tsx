"use client";

import { useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/**
 * A quiet delete button that asks first, in the page itself: the browser's own
 * confirm() freezes everything until it's answered.
 */
export function ConfirmForm({
  action,
  id,
  label,
  question,
  confirmLabel,
}: {
  action: (formData: FormData) => Promise<void>;
  /** Sent along as `id`, when the action needs one. */
  id?: number;
  label: string;
  question: string;
  confirmLabel: string;
}) {
  const [asking, setAsking] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLButtonElement>(null);
  const opened = useRef(false);
  // Keep the keyboard where the question is, and back on the button after.
  useEffect(() => {
    if (asking) cancel.current?.focus();
    else if (opened.current) start.current?.focus();
    opened.current = asking;
  }, [asking]);

  if (!asking) {
    return (
      <Button
        ref={start}
        type="button"
        variant="ghost"
        size="sm"
        className="text-muted-foreground"
        onClick={() => setAsking(true)}
      >
        <Trash2 aria-hidden />
        {label}
      </Button>
    );
  }
  return (
    <form
      action={async (data) => {
        await action(data);
        setAsking(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setAsking(false);
      }}
      className="flex flex-wrap items-center gap-2"
    >
      {id !== undefined ? <input type="hidden" name="id" value={id} /> : null}
      <p role="alert" className="basis-full text-sm">
        {question}
      </p>
      <Yes label={confirmLabel} />
      <Button ref={cancel} type="button" variant="ghost" size="sm" onClick={() => setAsking(false)}>
        Annuleer
      </Button>
    </form>
  );
}

function Yes({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" size="sm" disabled={pending} className="text-[var(--color-negative)]">
      {pending ? "Bezig…" : label}
    </Button>
  );
}
