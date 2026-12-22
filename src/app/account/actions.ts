"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { users } from "@/db/schema";
import { hashPassword, verifyPassword } from "@/lib/password";
import { requireUser, startSession } from "@/lib/session";

export interface PasswordState {
  error?: string;
  ok?: boolean;
}

/** Change your own password. Every other device is logged out. */
export async function changePassword(_prev: PasswordState, formData: FormData): Promise<PasswordState> {
  const userId = await requireUser();
  const parsed = z
    .object({
      current: z.string().min(1, "Vul je huidige wachtwoord in."),
      next: z.string().min(8, "Kies een nieuw wachtwoord van minstens 8 tekens.").max(200, "Dat wachtwoord is te lang."),
    })
    .safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Er ging iets mis." };
  const { current, next } = parsed.data;

  const all = await db.select({ id: users.id, passwordHash: users.passwordHash }).from(users);
  const me = all.find((u) => u.id === userId);
  if (!me || !verifyPassword(current, me.passwordHash)) return { error: "Je huidige wachtwoord klopt niet." };
  if (current === next) return { error: "Dat is je huidige wachtwoord. Kies een ander." };
  // Logging in goes by password alone, so two accounts can't have the same
  // one. The message doesn't say that somebody has it.
  if (all.some((u) => u.id !== userId && verifyPassword(next, u.passwordHash))) {
    return { error: "Kies een ander wachtwoord, dit kan niet gebruikt worden." };
  }

  await db
    .update(users)
    .set({ passwordHash: hashPassword(next), sessionsFrom: new Date() })
    .where(eq(users.id, userId));
  await startSession(userId);
  return { ok: true };
}
