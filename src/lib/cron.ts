import "server-only";

const clock = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  hour: "numeric",
  hourCycle: "h23",
  timeZone: "Europe/Brussels",
});

/**
 * For the jobs Vercel calls (vercel.json). Set CRON_SECRET there and only
 * Vercel can call them; without one a call is still harmless, since a job runs
 * at most once a day, not before its time, and its answer holds no details.
 */
export async function runJob(
  request: Request,
  { from, on }: { from: number; on?: "Sun" },
  job: () => Promise<{ failed: number }>,
): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const parts = clock.formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  const early = Number(part("hour")) < from || (on !== undefined && part("weekday") !== on);
  if (early && !process.env.VOLT_LOCAL) return Response.json({ ok: true, waiting: true });

  const { failed } = await job();
  return Response.json({ ok: failed === 0 }, { status: failed === 0 ? 200 : 500 });
}
