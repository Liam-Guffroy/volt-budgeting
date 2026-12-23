"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { calendarFeeds } from "@/db/schema";
import { requireUser } from "@/lib/session";

/** A link for other calendar apps. Again replaces it: the old one stops working. */
export async function createFeed(): Promise<void> {
  const userId = await requireUser();
  const token = crypto.randomBytes(32).toString("base64url");
  await db
    .insert(calendarFeeds)
    .values({ userId, token })
    .onConflictDoUpdate({ target: calendarFeeds.userId, set: { token, createdAt: new Date() } });
  revalidatePath("/account");
}

export async function removeFeed(): Promise<void> {
  const userId = await requireUser();
  await db.delete(calendarFeeds).where(eq(calendarFeeds.userId, userId));
  revalidatePath("/account");
}

export async function setFeedAmounts(amounts: boolean): Promise<void> {
  const userId = await requireUser();
  await db
    .update(calendarFeeds)
    .set({ amounts: z.boolean().parse(amounts) })
    .where(eq(calendarFeeds.userId, userId));
  revalidatePath("/account");
}
