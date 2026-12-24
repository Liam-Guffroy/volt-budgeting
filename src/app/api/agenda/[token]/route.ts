import { eq } from "drizzle-orm";
import { db } from "@/db";
import { calendarFeeds, savingsGoals } from "@/db/schema";
import { buildAgenda } from "@/lib/agenda";
import { buildCalendar } from "@/lib/ical";
import { loadPlans } from "@/lib/load-plans";
import { plansBetween } from "@/lib/plans";
import { loadMoneyAhead } from "@/lib/money-ahead";
import { todayKey } from "@/lib/month";
import { siteUrl } from "@/lib/site-url";
import { addDays } from "@/lib/wealth-rules";

export const dynamic = "force-dynamic";

/** How far ahead the calendar goes. */
const DAYS = 366;

/**
 * The agenda for Google, Apple or Outlook. They can't sign in, so the secret in
 * the link is the key: read only, and gone once the link is replaced.
 */
export async function GET(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  const [feed] = /^[\w-]{43}$/.test(token)
    ? await db.select().from(calendarFeeds).where(eq(calendarFeeds.token, token))
    : [];
  if (!feed) return new Response("Deze link werkt niet meer.", { status: 404 });

  const today = todayKey();
  // This month from its start, so what just passed doesn't vanish the day after.
  const first = `${today.slice(0, 7)}-01`;
  const last = addDays(today, DAYS);
  const [{ input }, goals, plans] = await Promise.all([
    loadMoneyAhead(feed.userId, first, last),
    db.select().from(savingsGoals).where(eq(savingsGoals.userId, feed.userId)),
    loadPlans(feed.userId),
  ]);
  const { events } = buildAgenda(
    input,
    goals.map((g) => ({ ...g, target: Number(g.target) })),
    { first, last },
    today,
    null,
  );
  const body = buildCalendar(
    // Of what was entered by hand only what's still to come: not every bakery visit.
    // Tasks and presents come with the plans.
    events.filter((e) => e.kind !== "plan" && (!e.once || e.day > today)),
    { plans: plansBetween(plans, first, last), amounts: feed.amounts, site: siteUrl(request.headers), now: new Date() },
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="volt.ics"',
      "Cache-Control": "private, no-store",
      "X-Robots-Tag": "noindex",
    },
  });
}
