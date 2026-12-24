"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import type { DayKey } from "@/lib/month";
import type { Task } from "@/lib/plans";
import { DatePicker } from "../date-picker";
import { deleteTask, saveTask } from "../plan-actions";
import { amountText, Field, MoreFields, NoteField, RepeatField } from "./fields";
import { PlanFormFrame } from "./plan-form";

/** Add a task, or change `task`. `day` fixes the day, for the agenda. */
export function TaskForm({ task, day, onClose }: { task?: Task; day?: DayKey; onClose?: () => void }) {
  const id = useId();
  return (
    <PlanFormFrame
      action={saveTask}
      submit={task ? "Bewaren" : "Taak toevoegen"}
      item={task && { id: task.id, label: task.title, remove: deleteTask }}
      onClose={onClose}
    >
      <Field label="Wat moet je doen?" id={`${id}-title`}>
        <Input id={`${id}-title`} name="title" defaultValue={task?.title} maxLength={120} autoComplete="off" placeholder="bv. Ketting smeren" />
      </Field>
      {day ? (
        <input type="hidden" name="date" value={day} />
      ) : (
        <Field label="Wanneer" id={`${id}-date`}>
          <DatePicker id={`${id}-date`} name="date" defaultValue={task?.dueDay ?? ""} optional placeholder="Geen datum" />
        </Field>
      )}
      <MoreFields open={Boolean(task)} label="Herhalen, bedrag of notitie">
        <div className="grid grid-cols-[1fr_7rem] gap-2">
          <RepeatField value={task?.repeat} />
          <Field label="Kost" id={`${id}-amount`}>
            <Input id={`${id}-amount`} name="amount" inputMode="decimal" autoComplete="off" defaultValue={amountText(task?.amount)} placeholder="Geen" />
          </Field>
        </div>
        <NoteField value={task?.note} />
        <p className="text-xs text-muted-foreground">
          Een kost telt mee in je verwachte saldo. Vink je de taak af, dan staat hij bij je eenmalige kosten.
        </p>
      </MoreFields>
    </PlanFormFrame>
  );
}
