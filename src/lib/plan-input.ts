import { z } from "zod";
import { isDayKey, todayKey, type DayKey } from "./month";
import { REPEAT_KEYS } from "./plans";

/** What a task, an appointment or a birthday may look like, from a form or from Claude. */

const empty = (v: unknown) => (v === "" || v === undefined || v === null ? null : v);
const name = (message: string) => z.string().trim().min(1, message).max(120, "Hoogstens 120 tekens.");
const text = (max: number) => z.preprocess(empty, z.string().trim().max(max, `Hoogstens ${max} tekens.`).nullable());
const time = z.preprocess(empty, z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Vul een uur in, zoals 14:30.").nullable());
const repeat = z.preprocess(empty, z.enum(REPEAT_KEYS, { message: "Kies hoe vaak." }).nullable());
const money = z.preprocess(
  (v) => (typeof v === "string" && v.trim() ? Number(v.replace(/[\s€]/g, "").replace(",", ".")) : null),
  z
    .number({ invalid_type_error: "Ongeldig bedrag." })
    .positive("Bedrag moet groter zijn dan nul.")
    .max(9_999_999, "Ongeldig bedrag.")
    .nullable(),
);
export const day = z.string({ invalid_type_error: "Kies een dag.", required_error: "Kies een dag." }).refine(isDayKey, "Kies een dag.");
export const id = z.coerce.number().int().positive();

export const taskSchema = z
  .object({ title: name("Vul in wat je moet doen."), date: z.preprocess(empty, day.nullable()), repeat, amount: money, note: text(1000) })
  .refine((t) => t.repeat === null || t.date !== null, { message: "Kies een dag om vanaf te tellen." });
export const appointmentSchema = z
  .object({ title: name("Vul een naam in."), date: day, time, endTime: time, place: text(200), repeat, note: text(1000) })
  .refine((a) => a.endTime === null || (a.time !== null && a.endTime > a.time), { message: "Het einde moet na het begin komen." });
export const birthdaySchema = z
  .object({
    name: name("Vul een naam in."),
    day: z.coerce.number().int().min(1, "Kies een dag.").max(31),
    month: z.coerce.number().int().min(1, "Kies een maand.").max(12),
    year: z.preprocess(empty, z.coerce.number({ invalid_type_error: "Ongeldig jaar." }).int("Ongeldig jaar.").min(1900, "Ongeldig jaar.").nullable()),
    gift: money,
  })
  // 2000 had a 29 February, so that one is allowed without a year.
  .refine((b) => isDayKey(dayOf(b.year ?? 2000, b.month, b.day)), { message: "Die dag bestaat niet." })
  .refine((b) => b.year === null || dayOf(b.year, b.month, b.day) <= todayKey(), { message: "Die geboortedag moet nog komen." });

const dayOf = (y: number, m: number, d: number): DayKey => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
