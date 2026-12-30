import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { db } from "@/db";
import { connectorKeys } from "@/db/schema";
import { formatDay } from "@/lib/format";
import { todayKey } from "@/lib/month";
import { siteUrl } from "@/lib/site-url";
import { FoldCard } from "../fold-card";
import { ConnectorControls } from "./connector-controls";

/** Volt in the Claude app, also by voice. */
export async function ConnectorCard({ userId }: { userId: number }) {
  const [[row], head] = await Promise.all([
    db.select().from(connectorKeys).where(eq(connectorKeys.userId, userId)),
    headers(),
  ]);
  return (
    <FoldCard
      id="claude-koppeling"
      title="Praten met Volt"
      description="Voeg taken, afspraken en kosten toe door het tegen Claude te zeggen, of vraag wat er vandaag op je planning staat."
      summary={row ? "Aan" : "Uit"}
    >
      <ConnectorControls
        address={`${siteUrl(head)}/api/mcp`}
        on={Boolean(row)}
        lastUsed={row?.lastUsedAt ? formatDay(todayKey(row.lastUsedAt)) : null}
      />
    </FoldCard>
  );
}
