import type { Metadata } from "next";
import { Card } from "@/components/ui/card";
import { DONE_DAYS, loadPlans } from "@/lib/load-plans";
import { todayKey } from "@/lib/month";
import { isDone, overdue, type Task } from "@/lib/plans";
import { requireUser } from "@/lib/session";
import { AppHeader } from "../app-header";
import { FoldCard } from "../fold-card";
import { AnimatedList } from "../motion/animated-list";
import { QuickPlan } from "../plans/quick-plan";
import { TaskItem } from "../plans/rows";
import { TaskForm } from "../plans/task-form";

export const metadata: Metadata = { title: "Taken — Volt" };

/** Every open task by when it's for, and what was done lately. */
export default async function TasksPage() {
  const userId = await requireUser();
  const today = todayKey();
  const { tasks } = await loadPlans(userId);
  const open = tasks.filter((t) => !isDone(t));
  const byDay = (a: Task, b: Task) => a.dueDay!.localeCompare(b.dueDay!) || a.id - b.id;
  const groups = [
    { title: "Te laat", tasks: overdue(tasks, today) },
    { title: "Vandaag", tasks: open.filter((t) => t.dueDay === today) },
    { title: "Later", tasks: open.filter((t) => t.dueDay !== null && t.dueDay > today).sort(byDay) },
    { title: "Zonder datum", tasks: open.filter((t) => t.dueDay === null) },
  ].filter((g) => g.tasks.length > 0);
  const done = tasks.filter(isDone).sort((a, b) => b.doneOn!.localeCompare(a.doneOn!) || b.id - a.id);

  return (
    <div className="page mx-auto max-w-5xl px-4 py-8">
      <AppHeader active="taken" />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="min-w-0 space-y-6">
          <QuickPlan />
          {groups.length > 0 ? (
            <Card className="space-y-6 p-5">
              {groups.map((g) => (
                <section key={g.title}>
                  <h2 className="flex items-baseline justify-between font-display text-lg font-bold">
                    {g.title}
                    <span className="font-sans text-sm font-normal tabular-nums text-muted-foreground">{g.tasks.length}</span>
                  </h2>
                  <AnimatedList className="mt-1">
                    {g.tasks.map((t) => (
                      <TaskItem key={t.id} task={t} today={today} />
                    ))}
                  </AnimatedList>
                </section>
              ))}
            </Card>
          ) : (
            <Card className="p-5">
              <h2 className="font-display text-lg font-bold">Alles is gedaan</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Voeg een taak toe met of zonder datum. Een taak kan ook terugkomen, of iets kosten.
              </p>
            </Card>
          )}
          {done.length > 0 ? (
            <FoldCard
              id="taken-gedaan"
              title="Gedaan"
              description={`De voorbije ${DONE_DAYS} dagen. Haal het vinkje weg om een taak terug te zetten.`}
              summary={String(done.length)}
              closed
            >
              <ul>
                {done.map((t) => (
                  <TaskItem key={t.id} task={t} today={today} on={t.dueDay ?? today} />
                ))}
              </ul>
            </FoldCard>
          ) : null}
        </div>
        <Card className="p-5 lg:sticky lg:top-6">
          <h2 className="mb-4 font-display text-lg font-bold">Nieuwe taak</h2>
          <TaskForm />
        </Card>
      </div>
    </div>
  );
}
