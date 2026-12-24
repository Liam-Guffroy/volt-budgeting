"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import type { DayKey } from "@/lib/month";
import type { Appointment } from "@/lib/plans";
import { DatePicker } from "../date-picker";
import { deleteAppointment, saveAppointment } from "../plan-actions";
import { Field, MoreFields, NoteField, RepeatField } from "./fields";
import { PlanFormFrame } from "./plan-form";

/** Add an appointment on `day`, or change `appointment`. */
export function AppointmentForm({ appointment: a, day, onClose }: { appointment?: Appointment; day?: DayKey; onClose?: () => void }) {
  const id = useId();
  return (
    <PlanFormFrame
      action={saveAppointment}
      submit={a ? "Bewaren" : "Afspraak toevoegen"}
      item={a && { id: a.id, label: a.title, remove: deleteAppointment }}
      onClose={onClose}
    >
      <Field label="Afspraak" id={`${id}-title`}>
        <Input id={`${id}-title`} name="title" defaultValue={a?.title} maxLength={120} autoComplete="off" placeholder="bv. Tandarts" />
      </Field>
      {day ? (
        <input type="hidden" name="date" value={day} />
      ) : (
        <Field label={a?.repeat ? "Eerste keer" : "Dag"} id={`${id}-date`}>
          <DatePicker id={`${id}-date`} name="date" defaultValue={a?.day ?? ""} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Field label="Van" id={`${id}-time`}>
          <Input id={`${id}-time`} name="time" type="time" defaultValue={a?.time ?? ""} />
        </Field>
        <Field label="Tot" id={`${id}-end`}>
          <Input id={`${id}-end`} name="endTime" type="time" defaultValue={a?.endTime ?? ""} />
        </Field>
      </div>
      <MoreFields open={Boolean(a)} label="Plaats, herhalen of notitie">
        <Field label="Plaats" id={`${id}-place`}>
          <Input id={`${id}-place`} name="place" defaultValue={a?.place ?? ""} maxLength={200} autoComplete="off" />
        </Field>
        <RepeatField value={a?.repeat} />
        <NoteField value={a?.note} />
      </MoreFields>
      {a?.repeat ? <p className="text-xs text-muted-foreground">Wat je hier verandert, geldt voor elke keer.</p> : null}
    </PlanFormFrame>
  );
}
