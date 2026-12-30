import "server-only";
import { and, eq } from "drizzle-orm";
import type { Notice } from "@/app/actions";
import { db } from "@/db";
import { budgets, oneTimeExpenses } from "@/db/schema";
import { budgetProgress } from "./budgets";
import { categoryOf, inCategories } from "./categories";
import { getCategoryLinks } from "./category-links";
import { formatEUR } from "./format";
import { quickAddKey } from "./quick-adds";

/**
 * After a one-off cost is added: where its budget (same name, like the meters)
 * now stands that month. Undefined when the name has no budget.
 */
export async function budgetNotice(
  userId: number,
  month: string,
  name: string,
): Promise<Notice | undefined> {
  // The budget of the cost's category ("Lidl" may count toward "Boodschappen").
  const links = await getCategoryLinks(userId);
  const [budget] = await db
    .select()
    .from(budgets)
    .where(and(eq(budgets.userId, userId), eq(budgets.key, quickAddKey(categoryOf(name, links)))));
  if (!budget) return undefined;

  const entries = await db
    .select({ name: oneTimeExpenses.name, amount: oneTimeExpenses.amount })
    .from(oneTimeExpenses)
    .where(and(eq(oneTimeExpenses.userId, userId), eq(oneTimeExpenses.month, month)));
  const [b] = budgetProgress(
    [{ id: budget.id, name: budget.name, key: budget.key, amount: Number(budget.amount) }],
    inCategories(
      entries.map((e) => ({ name: e.name, amount: Number(e.amount) })),
      links,
    ),
  );

  if (b.state === "over") {
    return { tone: "danger", text: `${b.name}: ${formatEUR(-b.remaining)} over budget` };
  }
  if (b.state === "near") {
    return {
      tone: "warning",
      text: `${b.name} is bijna op: nog ${formatEUR(b.remaining)} van ${formatEUR(b.amount)}`,
    };
  }
  return {
    tone: "info",
    text: `${b.name}: nog ${formatEUR(b.remaining)} van ${formatEUR(b.amount)}`,
  };
}
