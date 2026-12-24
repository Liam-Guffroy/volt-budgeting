"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import type { Birthday } from "@/lib/plans";
import { deleteBirthday, saveBirthday } from "../plan-actions";
import { amountText, Field, SELECT } from "./fields";
import { PlanFormFrame } from "./plan-form";

const MONTHS = ["januari", "februari", "maart", "april", "mei", "juni", "juli", "augustus", "september", "oktober", "november", "december"];

export function BirthdayForm({ birthday: b, onClose }: { birthday?: Birthday; onClose?: () => void }) {
  const id = useId();
  return (
    <PlanFormFrame
      action={saveBirthday}
      submit={b ? "Bewaren" : "Verjaardag toevoegen"}
      item={b && { id: b.id, label: b.name, remove: deleteBirthday }}
      onClose={onClose}
    >
      <Field label="Wie" id={`${id}-name`}>
        <Input id={`${id}-name`} name="name" defaultValue={b?.name} maxLength={120} autoComplete="off" />
      </Field>
      <div className="grid grid-cols-[5rem_1fr] gap-2">
        <Field label="Dag" id={`${id}-day`}>
          <select id={`${id}-day`} name="day" defaultValue={b?.dayOfMonth ?? 1} className={SELECT}>
            {Array.from({ length: 31 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Maand" id={`${id}-month`}>
          <select id={`${id}-month`} name="month" defaultValue={b?.month ?? 1} className={SELECT}>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Geboortejaar" id={`${id}-year`}>
          <Input id={`${id}-year`} name="year" inputMode="numeric" autoComplete="off" defaultValue={b?.year ?? ""} placeholder="Niet nodig" />
        </Field>
        <Field label="Cadeaubudget" id={`${id}-gift`}>
          <Input id={`${id}-gift`} name="gift" inputMode="decimal" autoComplete="off" defaultValue={amountText(b?.giftAmount)} placeholder="Geen" />
        </Field>
      </div>
    </PlanFormFrame>
  );
}
