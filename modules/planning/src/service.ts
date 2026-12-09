import { localDate, nowIso, type ModuleContext } from "@life-os/kernel";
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

export function isOverdue(task: Task, today = localDate()): boolean {
  return task.status === "todo" && task.dueDate !== null && task.dueDate < today;
}
