import { eq } from "drizzle-orm";
import { db } from "@/db";
import { pushDevices } from "@/db/schema";
import { pushKeys } from "@/lib/push";
import { loadReminders } from "@/lib/reminder-job";
import { FoldCard } from "../fold-card";
import { DeviceSwitch } from "./device-switch";
import { ReminderForm } from "./reminder-form";

/** Reminders on a phone or computer: which devices, and about what. */
export async function ReminderCard({ userId }: { userId: number }) {
  const [devices, { settings }] = await Promise.all([
    db
      .select({ endpoint: pushDevices.endpoint, label: pushDevices.label })
      .from(pushDevices)
      .where(eq(pushDevices.userId, userId))
      .orderBy(pushDevices.id),
    loadReminders(userId),
  ]);
  return (
    <FoldCard
      id="herinneringen"
      title="Herinneringen"
      description="’s Ochtends tussen 7 en 9 een melding op je gsm of computer met wat er die dag is en wat er afgaat, en op zondagavond hoe je week was."
      summary={devices.length > 0 ? "Aan" : "Uit"}
    >
      <DeviceSwitch publicKey={pushKeys().publicKey} devices={devices} />
      {devices.length > 0 ? (
        <ReminderForm
          settings={{
            daysBefore: settings.daysBefore,
            minAmount: settings.minAmount,
            incomes: settings.incomes,
            belowZero: settings.belowZero,
            weekly: settings.weekly,
            plans: settings.plans,
          }}
        />
      ) : null}
    </FoldCard>
  );
}
