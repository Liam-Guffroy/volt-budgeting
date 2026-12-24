import { isDayKey, type DayKey } from "./month";
import { addDays } from "./wealth-rules";

const MONTHS = ["jan", "feb", "m(?:aa)?rt", "apr", "mei", "jun", "jul", "aug", "sep", "okt", "nov", "dec"];
const DAYS = ["zondag", "maandag", "dinsdag", "woensdag", "donderdag", "vrijdag", "zaterdag"];
const WORDS: Record<string, number> = { vandaag: 0, gisteren: -1, morgen: 1, overmorgen: 2 };

/**
 * Takes a date off the end of what was typed: "tandarts 80 15/1", "… 15 jan",
 * "… morgen", "… vrijdag" (the next one). Without a year it's the nearest such
 * day, sooner one to come than one gone by. Null when there's no date.
 */
export function takeDate(text: string, today: DayKey): { rest: string; day: DayKey } | null {
  const s = text.trim();
  const word = /^(.*?\S)\s+(?:op\s+)?([a-z]+)$/i.exec(s);
  if (word) {
    const w = word[2].toLowerCase();
    if (w in WORDS) return { rest: word[1], day: addDays(today, WORDS[w]) };
    const weekday = DAYS.indexOf(w);
    if (weekday >= 0) {
      const now = new Date(`${today}T00:00:00Z`).getUTCDay();
      return { rest: word[1], day: addDays(today, (weekday - now + 7) % 7 || 7) };
    }
  }
  const numbers = /^(.*?\S)\s+(?:op\s+)?(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?$/.exec(s);
  const named = numbers
    ? null
    : new RegExp(`^(.*?\\S)\\s+(?:op\\s+)?(\\d{1,2})\\s+(${MONTHS.join("|")})[a-z]*\\.?(?:\\s+(\\d{4}))?$`, "i").exec(s);
  const m = numbers ?? named;
  if (!m) return null;
  const month = numbers ? Number(m[3]) : MONTHS.findIndex((p) => new RegExp(`^${p}$`, "i").test(m[3])) + 1;
  const make = (year: number) => `${year}-${String(month).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  if (m[4]) return isDayKey(make(Number(m[4]))) ? { rest: m[1], day: make(Number(m[4])) } : null;

  const year = Number(today.slice(0, 4));
  const away = (day: DayKey) => {
    const days = (Date.parse(day) - Date.parse(today)) / 86400000;
    return days < 0 ? -days * 4 : days;
  };
  const [day] = [year - 1, year, year + 1].map(make).filter(isDayKey).sort((a, b) => away(a) - away(b));
  return day ? { rest: m[1], day } : null;
}
