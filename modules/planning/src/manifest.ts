import { defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { parseQuickAdd } from "./quick-add";
import { createTasksService, selectTasks, morningSummary } from "./service";
import { TasksPage } from "./TasksPage";
import { PrioritiesWidget, TodayTasksWidget } from "./TodayTasksWidget";
import { MODULE_ID } from "./types";

/**
 * Planning module — the REFERENCE MODULE.
 * New modules should copy this structure: types → service (+tests) → hooks →
 * components → manifest. See docs/ARCHITECTURE.md.
 */
export const planningModule = defineModule({
  id: MODULE_ID,
  name: "التخطيط",
  version: "0.1.0",
  description: "المهام والأولويات (التقويم لاحقاً)",

  storage: {
    tables: {
      tasks: "id, status, dueDate, priority, updatedAt",
    },
  },

  nav: [{ label: "المهام", icon: "tasks", path: "/tasks", order: 20, group: "execution", keywords: ["مهمة"] }],
  routes: [{ path: "/tasks", component: TasksPage }],
  widgets: [
    { id: "priorities", title: "أولويات اليوم", slots: ["today"], size: "md", order: 6, anyDay: true, component: PrioritiesWidget },
    { id: "today-tasks", title: "مهام اليوم", slots: ["today"], size: "lg", order: 10, anyDay: true, component: TodayTasksWidget },
  ],

  reviewQuestions: [
    { id: "planning-wins", prompt: "ما أهم ثلاث مهام أنجزتها؟", periods: ["daily", "weekly"] },
    { id: "planning-carry", prompt: "ما المهام التي تأجلت أكثر من مرة، ولماذا؟", periods: ["weekly"] },
  ],

  metrics: (ctx) => {
    const service = createTasksService(ctx);
    return metricsProvider(
      () => service.repo.list(),
      (all, from, to) => {
        const done = all.filter((t) => t.completedAt && localDate(new Date(t.completedAt)) >= from && localDate(new Date(t.completedAt)) <= to);
        const overdue = all.filter((t) => t.status === "todo" && t.dueDate !== null && t.dueDate < to).length;
        return {
          metrics: [
            { id: "tasks-done", label: "مهام منجزة", icon: "tasks", value: done.length, format: "count" },
            { id: "tasks-overdue", label: "مهام متأخرة", icon: "flag", value: overdue, format: "count", higherIsBetter: false },
          ],
          highlights: done.filter((t) => t.priority <= 2).slice(0, 5).map((t) => `أنجزت «${t.title}»`),
        };
      },
    );
  },

  agenda: (ctx) => {
    const service = createTasksService(ctx);
    return {
      items: async (from, to) =>
        (await service.repo.list((t) => t.dueDate !== null && t.dueDate >= from && t.dueDate <= to)).map((t) => ({
          key: `task:${t.id}`, date: t.dueDate!, title: t.title, icon: "tasks", path: "/tasks", done: t.status === "done", ref: { type: "task", id: t.id },
        })),
    };
  },

  reminders: (ctx) => {
    const service = createTasksService(ctx);
    return {
      groups: [{ id: "morning", label: "ملخص المهام الصباحي", description: "في الثامنة صباحاً: ما ينتظرك اليوم وما تأخر", icon: "tasks", defaultLead: 0 }],
      items: async (date) => {
        const r = morningSummary(await service.repo.list(), date);
        return r ? [r] : [];
      },
    };
  },

  entities: (ctx) => {
    const service = createTasksService(ctx);
    const info = (t: { id: string; title: string; status: string; dueDate: string | null }) => ({
      type: "task", id: t.id, title: t.title, icon: "tasks", path: "/tasks", done: t.status === "done",
      subtitle: t.status === "done" ? "منجزة" : t.dueDate ? `مهمة · ${t.dueDate}` : "مهمة",
    });
    return [{
      type: "task", label: "مهمة", plural: "المهام", icon: "tasks",
      get: async (id) => { const t = await service.repo.get(id); return t && !t.deletedAt ? info(t) : undefined; },
      // one read for many tasks (a goal's linked work, a project's tasks)
      getMany: async (ids) => (await service.repo.table.bulkGet(ids)).filter((t) => !!t && !t.deletedAt).map((t) => info(t!)),
      search: async (q, limit) =>
        (await service.repo.list((t) => matchesSearch(t.title, q)))
          .sort((a, b) => (a.status === b.status ? b.updatedAt.localeCompare(a.updatedAt) : a.status === "todo" ? -1 : 1))
          .slice(0, limit).map(info),
    }];
  },

  commands: (ctx) => {
    const service = createTasksService(ctx);
    return [{
      id: "new-task", label: "مهمة جديدة", icon: "tasks", needsText: true, keywords: ["مهمة"],
      // same parsing as the quick-add box: "غداً"، "#وسم"، "!1"…
      run: async ({ text }) => {
        const parsed = parseQuickAdd(text);
        await service.create({ ...parsed, title: parsed.title || text });
        return "/tasks";
      },
    }];
  },

  aiTools: (ctx) => {
    const service = createTasksService(ctx);
    return [
      {
        name: "planning_create_task",
        description: "إنشاء مهمة جديدة للمستخدم",
        mutates: true,
        input: z.object({
          title: z.string().min(1),
          dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
          priority: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
          tags: z.array(z.string()).optional(),
        }),
        execute: (input) => service.create(input as Parameters<typeof service.create>[0]),
      },
      {
        name: "planning_set_done",
        description: "تعليم مهمة كمنجزة أو إعادة فتحها",
        mutates: true,
        input: z.object({ taskId: z.string(), done: z.boolean() }),
        execute: async (input) => {
          const { taskId, done } = input as { taskId: string; done: boolean };
          return service.setDone(taskId, done);
        },
      },
      {
        name: "planning_get_task",
        description: "قراءة مهمة واحدة وحالتها",
        mutates: false,
        input: z.object({ taskId: z.string() }),
        execute: async (input) => {
          const t = await service.repo.get((input as { taskId: string }).taskId);
          return t && !t.deletedAt ? { id: t.id, title: t.title, status: t.status, dueDate: t.dueDate } : null;
        },
      },
      {
        name: "planning_list_tasks",
        description: "عرض مهام المستخدم حسب العرض: today | upcoming | all | done",
        mutates: false,
        input: z.object({ view: z.enum(["today", "upcoming", "all", "done"]) }),
        execute: async (input) => {
          const { view } = input as { view: "today" | "upcoming" | "all" | "done" };
          return selectTasks(await service.repo.list(), view).map(({ id, title, dueDate, priority, status, tags }) => ({
            id, title, dueDate, priority, status, tags,
          }));
        },
      },
    ];
  },
});
