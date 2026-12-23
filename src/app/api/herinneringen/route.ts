import { runJob } from "@/lib/cron";
import { sendReminders } from "@/lib/reminder-job";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Every morning: what's coming up. */
export const GET = (request: Request) => runJob(request, { from: 6 }, sendReminders);
