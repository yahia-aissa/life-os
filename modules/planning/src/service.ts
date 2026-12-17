import { localDate, nowIso, type ModuleContext, countAr, type Reminder } from "@life-os/kernel";
import { parseQuickAdd } from "./quick-add";
import { TASK_ENTITY, type Priority, type Task } from "./types";

export type TaskView = "today" | "upcoming" | "all" | "done";

/**
 * Business logic for tasks. UI components and AI tools both go through this
 * service — never through the table directly.
 */
export function createTasksService(ctx: ModuleContext) {
  const repo = ctx.repository<Task>("tasks", TASK_ENTITY);

  return {
    repo,

    async quickAdd(text: string, now = new Date()) {
      const parsed = parseQuickAdd(text, now);
      if (!parsed.title) return null;
      return repo.create({ ...parsed, status: "todo", completedAt: null });
    },

    async create(input: { title: string; dueDate?: string | null; priority?: Priority; tags?: string[] }) {
      return repo.create({
        title: input.title,
        dueDate: input.dueDate ?? null,
        priority: input.priority ?? 4,
        tags: input.tags ?? [],
        status: "todo",
        completedAt: null,
      });
    },

    async setDone(id: string, done: boolean) {
      const task = await repo.update(id, {
        status: done ? "done" : "todo",
        completedAt: done ? nowIso() : null,
      });
      if (done) {
        await ctx.events.emit("planning.task.completed", { taskId: id, title: task.title, tags: task.tags });
      } else {
        await ctx.events.emit("planning.task.reopened", { taskId: id });
      }
      return task;
    },

    remove: (id: string) => repo.remove(id),
  };
}

export type TasksService = ReturnType<typeof createTasksService>;

const byPriorityThenDate = (a: Task, b: Task) =>
  a.priority - b.priority ||
  (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") ||
  a.createdAt.localeCompare(b.createdAt);

/** Pure view selector — easy to test and reuse in widgets. */
export function selectTasks(tasks: Task[], view: TaskView, today = localDate()): Task[] {
  const live = tasks.filter((t) => t.deletedAt === null);
  switch (view) {
    case "today":
      return live
        .filter((t) => t.status === "todo" && t.dueDate !== null && t.dueDate <= today)
        .sort(byPriorityThenDate);
    case "upcoming":
      return live
        .filter((t) => t.status === "todo" && t.dueDate !== null && t.dueDate > today)
        .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!) || a.priority - b.priority);
    case "all":
      return live.filter((t) => t.status === "todo").sort(byPriorityThenDate);
    case "done":
      return live
        .filter((t) => t.status === "done")
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));
  }
}

/**
 * A day's open tasks for the home page (ADR-0022): for today, everything due
 * by today (overdue included, as the Today view always showed); for another
 * day, what is due that day. Done = finished that day.
 */
export function tasksForDay(tasks: Task[], date: string, today = localDate()) {
  const live = tasks.filter((t) => t.deletedAt === null);
  const open = date === today ? selectTasks(live, "today", today) : live.filter((t) => t.status === "todo" && t.dueDate === date).sort(byPriorityThenDate);
  const done = live.filter((t) => t.status === "done" && t.completedAt !== null && localDate(new Date(t.completedAt)) === date);
  return { open, done };
}

/** The day's priorities: its most important open tasks (priority 1 and 2), at most `n`. */
export function dayPriorities(tasks: Task[], date: string, today = localDate(), n = 3): Task[] {
  return tasksForDay(tasks, date, today).open.filter((t) => t.priority <= 2).slice(0, n);
}

export function isOverdue(task: Task, today = localDate()): boolean {
  return task.status === "todo" && task.dueDate !== null && task.dueDate < today;
}

export const MORNING_AT = 8 * 60;

/** The 08:00 summary of what is due today (nothing when the day is clear). */
export function morningSummary(tasks: Task[], date: string): Reminder | null {
  const open = selectTasks(tasks, "today", date);
  if (open.length === 0) return null;
  const overdue = open.filter((t) => isOverdue(t, date)).length;
  const names = open.slice(0, 3).map((t) => t.title).join("، ") + (open.length > 3 ? "…" : "");
  const count = countAr(open.length, "مهمة واحدة", "مهمتان", "مهام");
  const late = overdue ? ` (منها ${countAr(overdue, "متأخرة واحدة", "متأخرتان", "متأخرة")})` : "";
  return { key: `morning:${date}`, date, at: MORNING_AT, group: "morning", text: `صباح الخير — لديك اليوم ${count}${late}: ${names}`.slice(0, 300), label: "ملخص المهام", path: "/tasks" };
}
