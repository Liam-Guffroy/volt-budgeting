"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { connectorKeys } from "@/db/schema";
import { newConnectorKey } from "@/lib/connector-key";
import { requireUser } from "@/lib/session";

/** A key for Claude, shown this one time. Again replaces it. */
export async function createConnectorKey(): Promise<string> {
  const key = await newConnectorKey(await requireUser());
  revalidatePath("/account");
  return key;
}

export async function removeConnectorKey(): Promise<void> {
  const userId = await requireUser();
  await db.delete(connectorKeys).where(eq(connectorKeys.userId, userId));
  revalidatePath("/account");
}
