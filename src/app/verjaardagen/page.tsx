import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { loadPlans } from "@/lib/load-plans";
import { todayKey } from "@/lib/month";
import { nextBirthday } from "@/lib/plans";
import { requireUser } from "@/lib/session";
import { AppHeader } from "../app-header";
import { AnimatedList } from "../motion/animated-list";
import { BirthdayForm } from "../plans/birthday-form";
import { BirthdayItem } from "../plans/rows";

export const metadata: Metadata = { title: "Verjaardagen — Volt" };

/** Everyone's birthday, the next one first. */
export default async function BirthdaysPage() {
  const userId = await requireUser();
  const today = todayKey();
  const { birthdays } = await loadPlans(userId);
  const sorted = [...birthdays].sort(
    (a, b) => nextBirthday(a, today).day.localeCompare(nextBirthday(b, today).day) || a.name.localeCompare(b.name),
  );

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="verjaardagen" />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <Card className="p-5 lg:sticky lg:top-6 lg:order-last">
          <h2 className="mb-4 font-display text-lg font-bold">Nieuwe verjaardag</h2>
          <BirthdayForm />
        </Card>
        <Card className="min-w-0 p-5">
          <h2 className="font-display text-lg font-bold">Wie is er wanneer jarig</h2>
          {sorted.length > 0 ? (
            <AnimatedList className="mt-1">
              {sorted.map((b) => (
                <BirthdayItem key={b.id} birthday={b} today={today} />
              ))}
            </AnimatedList>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">
              Nog niemand. Ze komen elk jaar terug in je agenda, en een cadeaubudget telt mee in je verwachte saldo.
            </p>
          )}
        </Card>
      </div>
    </div>
  );
}
