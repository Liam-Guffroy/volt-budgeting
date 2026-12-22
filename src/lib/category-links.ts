import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { categoryLinks } from "@/db/schema";
import type { CategoryLinks } from "./categories";

/** An account's name → category links, ready for lib/categories.ts. */
export const getCategoryLinks = cache(async (userId: number): Promise<CategoryLinks> => {
  const rows = await db
    .select({ key: categoryLinks.key, category: categoryLinks.category })
    .from(categoryLinks)
    .where(eq(categoryLinks.userId, userId));
  return new Map(rows.map((r) => [r.key, r.category]));
});
