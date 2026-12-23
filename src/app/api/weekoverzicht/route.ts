import { runJob } from "@/lib/cron";
import { sendSummaries } from "@/lib/weekly-job";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Sunday evening: how the week went and what the next one brings. */
export const GET = (request: Request) => runJob(request, { from: 17, on: "Sun" }, sendSummaries);
