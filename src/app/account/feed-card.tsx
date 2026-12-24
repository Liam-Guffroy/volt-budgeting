import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarFeeds } from "@/db/schema";
import { siteUrl } from "@/lib/site-url";
import { FoldCard } from "../fold-card";
import { FeedControls } from "./feed-controls";

/** The agenda in the calendar app you already use. */
export async function FeedCard({ userId }: { userId: number }) {
  const [[feed], head] = await Promise.all([
    db.select().from(calendarFeeds).where(eq(calendarFeeds.userId, userId)),
    headers(),
  ]);
  return (
    <FoldCard
      id="agenda-koppeling"
      title="In je eigen agenda"
      description="Je afspraken, taken, verjaardagen, kosten en inkomsten van het komende jaar in Google Agenda, Apple Agenda of Outlook."
      summary={feed ? "Aan" : "Uit"}
    >
      <FeedControls
        link={feed ? `${siteUrl(head)}/api/agenda/${feed.token}.ics` : null}
        amounts={feed?.amounts ?? true}
      />
    </FoldCard>
  );
}
