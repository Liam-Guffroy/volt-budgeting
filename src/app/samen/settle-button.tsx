"use client";

import { useFormStatus } from "react-dom";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";

export function SettleButton() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="outline" size="sm" disabled={pending}>
      <Check aria-hidden />
      {pending ? "Bezig…" : "Is terugbetaald"}
    </Button>
  );
}
