import "server-only";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { connectorKeys } from "@/db/schema";

const hash = (key: string) => crypto.createHash("sha256").update(key).digest("hex");

/** A new key for this account; the one before stops working. It can't be shown again. */
export async function newConnectorKey(userId: number): Promise<string> {
  const key = `volt_${crypto.randomBytes(32).toString("base64url")}`;
  const row = { keyHash: hash(key), createdAt: new Date(), lastUsedAt: null };
  await db.insert(connectorKeys).values({ userId, ...row }).onConflictDoUpdate({ target: connectorKeys.userId, set: row });
  return key;
}

/** Whose key a request carries, or null. */
export async function connectorUser(request: Request): Promise<number | null> {
  const key = /^Bearer\s+(volt_[\w-]{43})\s*$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!key) return null;
  const [row] = await db
    .update(connectorKeys)
    .set({ lastUsedAt: new Date() })
    .where(eq(connectorKeys.keyHash, hash(key)))
    .returning({ userId: connectorKeys.userId });
  return row?.userId ?? null;
}
