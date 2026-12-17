import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { planningModule } from "./manifest";
import { createTasksService, selectTasks } from "./service";

const boot = () =>
  createKernel({ modules: [planningModule], dbName: `planning-${Math.random()}` });

describe("tasks service", () => {
  it("quick-adds, completes and emits the completion event", async () => {
    const kernel = await boot();
    const service = createTasksService(kernel.context("planning"));
    const completed: string[] = [];
    kernel.events.on("planning.task.completed", ({ title }) => {
      completed.push(title);
    });

    const task = await service.quickAdd("مراجعة الميزانية اليوم !2 #مال");
    expect(task).toMatchObject({ title: "مراجعة الميزانية", priority: 2, tags: ["مال"], status: "todo" });

    await service.setDone(task!.id, true);
    expect(completed).toEqual(["مراجعة الميزانية"]);
    expect((await service.repo.get(task!.id))?.completedAt).not.toBeNull();

    await service.setDone(task!.id, false);
    expect((await service.repo.get(task!.id))?.status).toBe("todo");
    kernel.close();
  });

  it("ignores empty quick-add input", async () => {
    const kernel = await boot();
    expect(await createTasksService(kernel.context("planning")).quickAdd("  غداً ")).toBeNull();
    kernel.close();
  });

  it("exposes AI tools with validated input", async () => {
    const kernel = await boot();
    const tools = kernel.aiTools();
    const create = tools.find((t) => t.name === "planning_create_task")!;
    expect(create.mutates).toBe(true);
    expect(create.input.safeParse({ title: "" }).success).toBe(false);
    await create.execute(create.input.parse({ title: "من المساعد", dueDate: "2026-12-10" }));
    const list = tools.find((t) => t.name === "planning_list_tasks")!;
    const result = (await list.execute({ view: "all" })) as { title: string }[];
    expect(result.map((t) => t.title)).toEqual(["من المساعد"]);
    kernel.close();
  });
});

describe("selectTasks", () => {
  const base = { createdAt: "2026-01-01", updatedAt: "", deletedAt: null, tags: [], completedAt: null };
  const tasks = [
    { ...base, id: "1", title: "متأخرة", status: "todo", priority: 3, dueDate: "2026-12-01" },
    { ...base, id: "2", title: "اليوم عاجلة", status: "todo", priority: 1, dueDate: "2026-12-09" },
    { ...base, id: "3", title: "قادمة", status: "todo", priority: 4, dueDate: "2026-12-20" },
    { ...base, id: "4", title: "منجزة", status: "done", priority: 4, dueDate: null, completedAt: "x" },
    { ...base, id: "5", title: "محذوفة", status: "todo", priority: 1, dueDate: "2026-12-09", deletedAt: "x" },
  ] as const;

  it("today includes overdue, sorted by priority, excluding deleted", () => {
    expect(selectTasks([...tasks], "today", "2026-12-09").map((t) => t.id)).toEqual(["2", "1"]);
  });

  it("splits upcoming and done", () => {
    expect(selectTasks([...tasks], "upcoming", "2026-12-09").map((t) => t.id)).toEqual(["3"]);
    expect(selectTasks([...tasks], "done", "2026-12-09").map((t) => t.id)).toEqual(["4"]);
  });
});

describe("morning summary", () => {
  const t = (id: string, dueDate: string | null, status: "todo" | "done" = "todo") => ({
    id, title: id, status, priority: 3 as const, dueDate, completedAt: null, tags: [], createdAt: "", updatedAt: "", deletedAt: null,
  });
  it("counts today's and overdue tasks in natural Arabic", async () => {
    const { morningSummary } = await import("./service");
    const r = morningSummary([t("أ", "2026-12-10"), t("ب", "2026-12-08"), t("ج", "2026-12-12"), t("د", "2026-12-10", "done")], "2026-12-10");
    expect(r?.text).toBe("صباح الخير — لديك اليوم مهمتان (منها متأخرة واحدة): ب، أ");
    expect(r?.at).toBe(480);
    expect(morningSummary([t("ج", "2026-12-12")], "2026-12-10")).toBeNull();
  });
});

import { dayPriorities, tasksForDay } from "./service";

describe("a day's tasks for the home page (ADR-0022)", () => {
  const t = (id: string, over: Record<string, unknown>) => ({ id, title: id, status: "todo", priority: 3, dueDate: null, completedAt: null, tags: [], createdAt: "2026-12-01T09:00:00.000Z", updatedAt: "", deletedAt: null, ...over }) as never;
  const list = [
    t("late", { dueDate: "2026-12-15", priority: 1 }),
    t("today", { dueDate: "2026-12-17", priority: 2 }),
    t("low", { dueDate: "2026-12-17", priority: 4 }),
    t("tomorrow", { dueDate: "2026-12-18", priority: 1 }),
    t("done", { status: "done", dueDate: "2026-12-17", completedAt: new Date(2026, 11, 17, 10).toISOString() }),
    t("gone", { dueDate: "2026-12-17", deletedAt: "x" }),
  ];
  it("today includes overdue tasks; another day only what is due on it; done = finished that day", () => {
    const d = tasksForDay(list, "2026-12-17", "2026-12-17");
    expect(d.open.map((x: { id: string }) => x.id)).toEqual(["late", "today", "low"]);
    expect(d.done.map((x: { id: string }) => x.id)).toEqual(["done"]);
    expect(tasksForDay(list, "2026-12-18", "2026-12-17").open.map((x: { id: string }) => x.id)).toEqual(["tomorrow"]);
    expect(tasksForDay(list, "2026-12-16", "2026-12-17").open).toEqual([]);
  });
  it("priorities: open priority 1–2 tasks of the day, at most three", () => {
    expect(dayPriorities(list, "2026-12-17", "2026-12-17").map((x: { id: string }) => x.id)).toEqual(["late", "today"]);
    expect(dayPriorities(list, "2026-12-18", "2026-12-17").map((x: { id: string }) => x.id)).toEqual(["tomorrow"]);
  });
});
