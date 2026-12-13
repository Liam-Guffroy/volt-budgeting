import { currentMonth, formatMonth, type MonthKey } from "./month";

/** What a page is showing, for the line under the title in the header. */
export interface Where {
  /** E.g. "Oktober 2026". */
  label: string;
  /** Set when that isn't the current month/year: the way back to it. */
  resetHref?: string;
  resetLabel?: string;
}

export function monthWhere(month: MonthKey, basePath: string): Where {
  return month === currentMonth()
    ? { label: formatMonth(month) }
    : { label: formatMonth(month), resetHref: basePath, resetLabel: "Naar deze maand" };
}

export function yearWhere(year: number, thisYear: number): Where {
  return year === thisYear
    ? { label: String(year) }
    : { label: String(year), resetHref: "/jaar", resetLabel: "Naar dit jaar" };
}
