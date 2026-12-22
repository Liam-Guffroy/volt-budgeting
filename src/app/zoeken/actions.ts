"use server";

import { z } from "zod";
import { isDayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";
import { ENTRY_KINDS, PAGE_SIZE, searchEntries, type FoundEntry } from "./search";

const input = z.object({
  filters: z.object({
    query: z.string().max(120),
    kind: z.enum(ENTRY_KINDS),
    from: z.string().refine(isDayKey).optional(),
    to: z.string().refine(isDayKey).optional(),
    min: z.number().nonnegative().optional(),
    max: z.number().nonnegative().optional(),
  }),
  after: z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    id: z.number().int().positive(),
    kind: z.enum(["kosten", "inkomsten"]),
  }),
});

/** The next page of search results, following the last entry on screen. */
export async function moreEntries(raw: z.input<typeof input>): Promise<FoundEntry[]> {
  const userId = await requireUser();
  const { filters, after } = input.parse(raw);
  return searchEntries(userId, filters, { limit: PAGE_SIZE, after });
}
