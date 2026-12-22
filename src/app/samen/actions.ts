"use server";

import { revalidatePath } from "next/cache";
import { and, eq, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { settlements } from "@/db/schema";
import { householdOf } from "@/lib/household";
import { todayKey } from "@/lib/month";
import { requireUser } from "@/lib/session";

const id = z.coerce.number().int().positive();

/**
 * Write down that one member paid another back. Only by one of the two, and
 * only within the household.
 */
export async function settle(formData: FormData): Promise<void> {
  const userId = await requireUser();
  const parsed = z
    .object({ from: id, to: id, amount: z.coerce.number().positive().max(1e9) })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return;
  const { from, to, amount } = parsed.data;
  if (from === to || (from !== userId && to !== userId)) return;
  const household = await householdOf(userId);
  const members = new Set(household?.members.map((m) => m.id));
  if (!members.has(from) || !members.has(to)) return;

  await db
    .insert(settlements)
    .values({ fromUserId: from, toUserId: to, amount: amount.toFixed(2), day: todayKey() });
  revalidatePath("/samen");
}

/** Take a settlement back, by either of the two. */
export async function undoSettle(formData: FormData): Promise<void> {
  const userId = await requireUser();
  const parsed = id.safeParse(formData.get("id"));
  if (!parsed.success) return;
  await db
    .delete(settlements)
    .where(
      and(
        eq(settlements.id, parsed.data),
        or(eq(settlements.fromUserId, userId), eq(settlements.toUserId, userId)),
      ),
    );
  revalidatePath("/samen");
}
