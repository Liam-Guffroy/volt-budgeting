import { sendReminders } from "@/lib/reminder-job";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const brusselsHour = new Intl.DateTimeFormat("nl-BE", { hour: "numeric", hourCycle: "h23", timeZone: "Europe/Brussels" });

/**
 * Called every morning by Vercel (vercel.json). Set CRON_SECRET there and only
 * Vercel can call it; without one it's still harmless: each account gets at
 * most one reminder a day, never before six, and the answer holds no details.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const hour = Number(brusselsHour.formatToParts(new Date()).find((p) => p.type === "hour")?.value);
  if (hour < 6 && !process.env.VOLT_LOCAL) return Response.json({ ok: true, waiting: true });

  const { failed } = await sendReminders();
  return Response.json({ ok: failed === 0 }, { status: failed === 0 ? 200 : 500 });
}
