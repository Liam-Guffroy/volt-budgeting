import "server-only";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { and, eq, gte, lte } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { appointments, birthdays, budgets, oneTimeExpenses, oneTimeIncomes, tasks } from "@/db/schema";
import { budgetNotice } from "./budget-notice";
import { budgetProgress } from "./budgets";
import { inCategories } from "./categories";
import { getCategoryLinks } from "./category-links";
import { formatEUR, formatLongDay } from "./format";
import { loadPlans } from "./load-plans";
import { loadMoneyAhead } from "./money-ahead";
import { isDayKey, monthBounds, todayKey, type DayKey } from "./month";
import { appointmentSchema, birthdaySchema, taskSchema } from "./plan-input";
import { tickTask } from "./plan-store";
import { isDone, nextBirthday, overdue, planCost, plansBetween, REPEAT_KEYS, timeText, toBirthday, type DayPlan, type Task } from "./plans";
import { runBalance, upcoming } from "./upcoming";
import { bookMovements } from "./wealth-book";
import { addDays } from "./wealth-rules";

/** The most days Claude can ask for at once. */
const MAX_DAYS = 62;
/** Money is looked ahead at least this far, also at the end of a month. */
const AHEAD = 14;

const READ = { readOnlyHint: true, openWorldHint: false } as const;
const ADD = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false } as const;

const Day = z.string().refine(isDayKey, "Use a date that exists, as YYYY-MM-DD.");
const Amount = z.number().min(0.01).max(9_999_999);
const Name = z.string().trim().min(1).max(120);
const RepeatKey = z.enum(REPEAT_KEYS).optional().describe("Only when it comes back. It then repeats from its date.");

/** Something the user should hear, like a date that doesn't exist. */
class Refused extends Error {}

/** Checked by the same rules as the forms. */
function check<T extends z.ZodTypeAny>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Refused(parsed.error.issues[0]?.message ?? "Dat klopt niet.");
  return parsed.data;
}

/** With the weekday, so a day that was misheard is noticed. */
const full = (day: DayKey) => `${formatLongDay(day)} ${day.slice(0, 4)}`;
const saved = () => revalidatePath("/", "layout");

function taskLine(t: Task, today: DayKey): string {
  return [
    `- ${t.title} (id ${t.id}, due ${t.dueDay ?? "null"})`,
    t.dueDay !== null && t.dueDay < today ? "late" : "",
    t.repeat ? `repeats ${t.repeat}` : "",
    t.amount ? `costs ${formatEUR(t.amount)}` : "",
    t.note ?? "",
  ]
    .filter(Boolean)
    .join(", ");
}

function planLine(p: DayPlan, today: DayKey): string {
  if (p.kind === "task") {
    if (isDone(p.task)) return `- ${p.task.title}, task, done`;
    // Only the turn that's up can be ticked off.
    return p.day === p.task.dueDay ? taskLine(p.task, today) : `- ${p.task.title}, task, a later turn`;
  }
  if (p.kind === "appointment") {
    const a = p.appointment;
    return `- ${[a.title, `appointment, ${timeText(a)}`, a.place, a.note].filter(Boolean).join(", ")}`;
  }
  const age = p.birthday.year === null ? null : Number(p.day.slice(0, 4)) - p.birthday.year;
  const gift = planCost(p);
  return `- ${p.birthday.name}'s birthday${age ? `, turns ${age}` : ""}${gift ? `, gift budget ${formatEUR(gift)}` : ""}`;
}

async function readAgenda(userId: number, from: DayKey, to: DayKey): Promise<string> {
  const today = todayKey();
  if (to < from) throw new Refused("The last day is before the first.");
  if (to > addDays(from, MAX_DAYS)) throw new Refused(`Ask for at most ${MAX_DAYS} days at once.`);
  const plans = await loadPlans(userId);
  const listed = plansBetween(plans, from, to);
  // What's expected starts today; earlier money isn't part of a plan.
  const start = from < today ? today : from;
  const money = to < today ? [] : upcoming((await loadMoneyAhead(userId, start, to)).input, addDays(start, -1), to).items;
  const days = [...new Set([...listed.map((p) => p.day), ...money.map((m) => m.day)])].sort();
  const late = from <= today && to >= today ? overdue(plans.tasks, today) : [];
  return [
    `Today is ${full(today)}.`,
    ...days.map((day) =>
      [
        `${full(day)}:`,
        ...listed.filter((p) => p.day === day).map((p) => planLine(p, today)),
        // A task's price is on its own line already.
        ...money.filter((m) => m.day === day && m.kind !== "plan").map((m) => `- ${m.name}, ${m.amount > 0 ? "income" : "payment"} ${formatEUR(Math.abs(m.amount))}`),
      ].join("\n"),
    ),
    days.length === 0 ? "Nothing is planned." : "",
    late.length > 0 ? `Late tasks:\n${late.map((t) => taskLine(t, today)).join("\n")}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

async function readTasks(userId: number): Promise<string> {
  const today = todayKey();
  const open = (await loadPlans(userId)).tasks.filter((t) => !isDone(t));
  if (open.length === 0) return "There are no open tasks.";
  const sorted = [...open].sort((a, b) => (a.dueDay ?? "9999").localeCompare(b.dueDay ?? "9999") || a.id - b.id);
  return `Today is ${full(today)}. Open tasks:\n${sorted.map((t) => taskLine(t, today)).join("\n")}`;
}

async function readMoney(userId: number): Promise<string> {
  const today = todayKey();
  const { first, last } = monthBounds(today.slice(0, 7));
  const through = [last, addDays(today, AHEAD)].sort()[1];
  // The balance normally catches up when the app is opened; maybe nobody did today.
  await bookMovements(userId);
  const [{ input, account, balanceOn }, budgetRows, spent, links] = await Promise.all([
    loadMoneyAhead(userId, today, through),
    db.select().from(budgets).where(eq(budgets.userId, userId)),
    db
      .select({ name: oneTimeExpenses.name, amount: oneTimeExpenses.amount })
      .from(oneTimeExpenses)
      .where(and(eq(oneTimeExpenses.userId, userId), gte(oneTimeExpenses.entryDate, first), lte(oneTimeExpenses.entryDate, last))),
    getCategoryLinks(userId),
  ]);
  const costs = spent.map((s) => ({ name: s.name, amount: Number(s.amount) }));
  const coming = upcoming(input, today, through).items;
  const balance = balanceOn?.(today) ?? null;
  const run = balance === null ? null : runBalance(coming, balance);
  const progress = budgetProgress(
    budgetRows.map((b) => ({ id: b.id, name: b.name, key: b.key, amount: Number(b.amount) })),
    inCategories(costs, links),
  );
  return [
    `Today is ${full(today)}.`,
    balance === null ? "Volt doesn't know a balance: no account follows the budget." : `Balance of ${account?.name}: ${formatEUR(balance)}.`,
    run ? `Expected on ${full(through)}: ${formatEUR(run.end)}.` : "",
    run?.lowest && run.lowest.balance < 0 ? `It drops below zero: ${formatEUR(run.lowest.balance)} on ${full(run.lowest.day)}.` : "",
    `One-time costs this month: ${formatEUR(costs.reduce((sum, c) => sum + c.amount, 0))}.`,
    progress.length > 0
      ? `Budgets this month:\n${progress.map((b) => `- ${b.name}: ${formatEUR(b.spent)} of ${formatEUR(b.amount)} spent${b.state === "over" ? ", over budget" : ""}`).join("\n")}`
      : "",
    coming.length > 0
      ? `Still coming:\n${coming.map((m) => `- ${m.day} ${m.name}: ${m.amount > 0 ? "+" : ""}${formatEUR(m.amount)}`).join("\n")}`
      : "Nothing else is expected.",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * What Claude gets to see and do for one account: read the agenda, the tasks
 * and the balance, add things and tick tasks off. Nothing here changes or
 * deletes what exists, so something misheard costs one correction in the app.
 * Investments, net worth and bank imports are left out on purpose.
 */
export function createConnector(userId: number): McpServer {
  const server = new McpServer(
    { name: "volt", title: "Volt", version: "1.0.0" },
    {
      instructions: [
        "Volt is the user's own planner for their day and their money: appointments, tasks, birthdays, costs and income, in euros. The app is in Dutch.",
        "The user often speaks instead of typing. When they clearly want something added or ticked off, do it straight away, then say in one short sentence what was saved, with the weekday and the amount, so they can hear a mistake.",
        "Keep names short and in the user's own words, with a capital first. Something at a time is an appointment, something to do is a task, money already spent is a cost.",
        "Volt can't change or delete things from here: tell the user to do that in the app. It has no alarm at a set time; it sends one notification each morning.",
      ].join(" "),
    },
  );

  const run = async (what: string, work: () => Promise<string>) => {
    try {
      return { content: [{ type: "text" as const, text: await work() }] };
    } catch (error) {
      if (!(error instanceof Refused)) console.error(`Claude's connector: ${what} failed:`, error);
      const why = error instanceof Refused ? error.message : "Something went wrong in Volt. Tell the user it didn't work.";
      return { isError: true, content: [{ type: "text" as const, text: why }] };
    }
  };

  server.registerTool(
    "get_agenda",
    {
      title: "Read the agenda",
      description:
        "What is planned: appointments, tasks, birthdays and expected payments per day, plus late tasks when today is included. Without dates it reads today. Also use it to learn today's date.",
      inputSchema: {
        from: Day.optional().describe("First day, YYYY-MM-DD. Today when left out."),
        to: Day.optional().describe(`Last day, YYYY-MM-DD, at most ${MAX_DAYS} days later. The first day when left out.`),
      },
      annotations: READ,
    },
    ({ from, to }) => run("get_agenda", () => readAgenda(userId, from ?? todayKey(), to ?? from ?? todayKey())),
  );

  server.registerTool(
    "list_tasks",
    {
      title: "List the open tasks",
      description: "Every open task with its id and due day, also those without a date. Use it before complete_task.",
      inputSchema: {},
      annotations: READ,
    },
    () => run("list_tasks", () => readTasks(userId)),
  );

  server.registerTool(
    "get_money",
    {
      title: "Read the balance and budgets",
      description:
        "The balance, what is still expected to come in and go out, and the budgets of this month. Investments and net worth are not available here.",
      inputSchema: {},
      annotations: READ,
    },
    () => run("get_money", () => readMoney(userId)),
  );

  server.registerTool(
    "add_task",
    {
      title: "Add a task",
      description: "Add something to do. A price counts in the expected balance until the task is ticked off.",
      inputSchema: {
        title: Name,
        date: Day.optional().describe("YYYY-MM-DD. Leave out when the user names no day."),
        repeat: RepeatKey,
        amount: Amount.optional().describe("What it will cost, in euros."),
        note: z.string().max(1000).optional(),
      },
      annotations: ADD,
    },
    ({ title, date, repeat, amount, note }) =>
      run("add_task", async () => {
        const t = check(taskSchema, { title, date, repeat, amount: amount?.toFixed(2), note });
        await db
          .insert(tasks)
          .values({ userId, title: t.title, note: t.note, dueDay: t.date, anchorDay: t.date, repeat: t.repeat, amount: t.amount?.toFixed(2) ?? null });
        saved();
        return `Added the task “${t.title}”${t.date ? ` for ${full(t.date)}` : ", without a date"}${t.repeat ? `, repeats ${t.repeat}` : ""}${t.amount ? `, costs ${formatEUR(t.amount)}` : ""}.`;
      }),
  );

  server.registerTool(
    "add_appointment",
    {
      title: "Add an appointment",
      description: "Add something that happens on a day, at a time or all day.",
      inputSchema: {
        title: Name,
        date: Day.describe("YYYY-MM-DD."),
        time: z.string().optional().describe("Start, 24-hour HH:MM in Belgian time. Leave out for a whole day."),
        end_time: z.string().optional().describe("End on the same day, HH:MM. Only when the user says it."),
        place: z.string().max(200).optional(),
        repeat: RepeatKey,
        note: z.string().max(1000).optional(),
      },
      annotations: ADD,
    },
    ({ end_time, ...input }) =>
      run("add_appointment", async () => {
        const { date, ...a } = check(appointmentSchema, { ...input, endTime: end_time });
        await db.insert(appointments).values({ userId, day: date, ...a });
        saved();
        return `Added the appointment “${a.title}” on ${full(date)}, ${a.time ? timeText(a) : "all day"}${a.place ? `, ${a.place}` : ""}${a.repeat ? `, repeats ${a.repeat}` : ""}.`;
      }),
  );

  server.registerTool(
    "add_birthday",
    {
      title: "Add a birthday",
      description: "Add someone's birthday. It comes back every year.",
      inputSchema: {
        name: Name,
        day: z.number().int().min(1).max(31),
        month: z.number().int().min(1).max(12),
        birth_year: z.number().int().optional().describe("Only when the user says it."),
        gift_budget: Amount.optional().describe("In euros, only when the user says it."),
      },
      annotations: ADD,
    },
    ({ name, day, month, birth_year, gift_budget }) =>
      run("add_birthday", async () => {
        const b = check(birthdaySchema, { name, day, month, year: birth_year, gift: gift_budget?.toFixed(2) });
        const [row] = await db
          .insert(birthdays)
          .values({ userId, name: b.name, month: b.month, dayOfMonth: b.day, year: b.year, giftAmount: b.gift?.toFixed(2) ?? null })
          .returning();
        saved();
        return `Added ${b.name}'s birthday, next on ${full(nextBirthday(toBirthday(row), todayKey()).day)}${b.gift ? `, gift budget ${formatEUR(b.gift)}` : ""}.`;
      }),
  );

  const moneyInput = {
    name: Name.describe("What it was for or from. Use a budget's name when it clearly belongs to that budget."),
    amount: Amount.describe("In euros, always positive."),
    date: Day.optional().describe("YYYY-MM-DD. Today when left out; a later day plans it."),
  };
  const addMoney = async (table: typeof oneTimeExpenses | typeof oneTimeIncomes, input: { name: string; amount: number; date?: DayKey }) => {
    const day = input.date ?? todayKey();
    await db.insert(table).values({ userId, month: day.slice(0, 7), entryDate: day, name: input.name, amount: input.amount.toFixed(2) });
    saved();
    return day;
  };

  server.registerTool(
    "add_cost",
    {
      title: "Add a cost",
      description: "Add one payment that was made, or that is planned on a later day. It isn't for costs that come back every month.",
      inputSchema: moneyInput,
      annotations: ADD,
    },
    (input) =>
      run("add_cost", async () => {
        const day = await addMoney(oneTimeExpenses, input);
        const notice = await budgetNotice(userId, day.slice(0, 7), input.name).catch(() => undefined);
        return `Added the cost “${input.name}” of ${formatEUR(input.amount)} on ${full(day)}.${notice ? ` ${notice.text}.` : ""}`;
      }),
  );

  server.registerTool(
    "add_income",
    {
      title: "Add income",
      description: "Add money that came in once, or that is expected on a later day. It isn't for a monthly wage.",
      inputSchema: moneyInput,
      annotations: ADD,
    },
    (input) =>
      run("add_income", async () => {
        const day = await addMoney(oneTimeIncomes, input);
        return `Added the income “${input.name}” of ${formatEUR(input.amount)} on ${full(day)}.`;
      }),
  );

  server.registerTool(
    "complete_task",
    {
      title: "Tick off a task",
      description:
        "Mark a task as done. Take id and due from list_tasks or get_agenda; when several tasks could be meant, ask which one. A task with a price is booked as a cost of today, a repeating one moves to its next day.",
      inputSchema: {
        id: z.number().int().positive(),
        due: Day.nullable().describe("The due day exactly as listed, or null when it has none."),
      },
      annotations: ADD,
    },
    ({ id, due }) =>
      run("complete_task", async () => {
        const result = await tickTask(userId, id, due);
        if (!result.ok) throw new Refused("That task isn't open on that day. Read the tasks again: it may be done already.");
        saved();
        return `Ticked off “${result.title}”.${result.next ? ` It comes back on ${full(result.next)}.` : ""}${result.cost ? ` ${formatEUR(result.cost)} was added to the costs of today.` : ""}`;
      }),
  );

  return server;
}
