/**
 * Phase-A audit: the six integration scenarios, run against the REAL modules
 * on an isolated in-memory database (fake-indexeddb). Nothing here touches the
 * user's data. Each assertion records what the system actually does today:
 * a failing expectation is a finding, not something to "make green".
 */
import { addDays, createKernel, exportBackup, importBackup, localDate } from "../packages/kernel/src";
import { describe, expect, it, vi } from "vitest";
import { areasModule } from "../modules/areas/src";
import { calendarModule } from "../modules/calendar/src";
import { createCalendarService } from "../modules/calendar/src/service";
import { goalsModule } from "../modules/goals/src";
import { createGoalsService } from "../modules/goals/src/service";
import { habitsModule } from "../modules/habits/src";
import { createRoutineService } from "../modules/habits/src/routineService";
import { createHabitsService } from "../modules/habits/src/service";
import { planningModule } from "../modules/planning/src";
import { createTasksService } from "../modules/planning/src/service";
import { reviewsModule } from "../modules/reviews/src";
import { visionModule } from "../modules/vision/src";

vi.mock("../modules/habits/src/HabitsPage", () => ({ HabitsPage: () => null, HABITS_TABS: [{ value: "overview", label: "x", icon: "x" }] }));

const boot = async () => {
  const kernel = await createKernel({ modules: [planningModule, calendarModule, habitsModule, visionModule, areasModule, goalsModule, reviewsModule], dbName: `audit-${Date.now()}-${Math.random()}` });
  const c = (id: string) => kernel.context(id);
  return {
    kernel,
    goals: createGoalsService(c("goals")),
    tasks: createTasksService(c("planning")),
    cal: createCalendarService(c("calendar")),
    habits: createHabitsService(c("habits")),
    routines: createRoutineService(c("habits")),
  };
};
const today = localDate();

describe("S1 — vision to execution", () => {
  it("goal tree → project → tasks → progress (and a task linked twice)", async () => {
    const { kernel, goals, tasks, cal } = await boot();
    const vision = await kernel.runTool<{ id: string }>("vision_link", {}).catch((e: Error) => ({ error: e.message }));
    const parent = await goals.saveGoal({ title: "أن أصبح مطوراً", measure: "children" });
    const child = await goals.saveGoal({ title: "إطلاق موقعي", measure: "linked", parentId: parent.id });
    const project = await goals.saveProject({ goalId: child.id, title: "تصميم الموقع" });
    const t1 = await tasks.create({ title: "الصفحة الرئيسية" });
    const t2 = await tasks.create({ title: "صفحة التواصل" });
    for (const t of [t1, t2]) await kernel.links.link({ type: "task", id: t.id }, { type: "project", id: project.id }, "belongs");
    // schedule a task in the calendar (by reference)
    await cal.save({ title: t1.title, date: today, start: 600, end: 660, kind: "block", ref: { type: "task", id: t1.id } });
    // the block ending does not complete the task
    let { engine, goals: all } = await goals.loadEngine();
    expect(engine.progress(all.find((g) => g.id === child.id)!).value).toBe(0);
    await tasks.setDone(t1.id, true);
    ({ engine, goals: all } = await goals.loadEngine());
    expect(engine.progress(all.find((g) => g.id === child.id)!).value).toBe(50);
    expect(engine.progress(all.find((g) => g.id === parent.id)!).value).toBe(50);
    // FINDING CHECK: the same task also linked directly to the goal
    await kernel.links.link({ type: "task", id: t1.id }, { type: "goal", id: child.id }, "serves");
    ({ engine, goals: all } = await goals.loadEngine());
    const r = engine.progress(all.find((g) => g.id === child.id)!);
    console.log("[S1] task in project + linked to goal → parts:", JSON.stringify(r.parts), "value:", r.value, "| vision_link:", JSON.stringify(vision).slice(0, 120));
  });
});

describe("S2 — habits", () => {
  it("habit for a goal, in the calendar and a routine; logged from Today; one record", async () => {
    const { kernel, goals, habits, routines, cal } = await boot();
    const h = await habits.saveHabit({ name: "قراءة", measure: "quantity", target: 10, unit: "صفحات", startDate: addDays(today, -3) });
    const goal = await goals.saveGoal({ title: "قراءة 300 صفحة", measure: "count", metric: { start: 0, current: 0, target: 300, unit: "صفحة", direction: "increase", source: { type: "habit", id: h.id, count: "total" } } as never, startDate: addDays(today, -3) });
    await kernel.links.link({ type: "habit", id: h.id }, { type: "goal", id: goal.id }, "serves");
    await cal.save({ title: "قراءة", date: today, start: 1200, end: 1230, kind: "block", ref: { type: "habit", id: h.id } });
    const r = await routines.saveRoutine({ name: "المساء", steps: [{ title: "قراءة", minutes: 20, ref: { type: "habit", id: h.id } }] });
    await kernel.runTool("habits_log", { habitId: h.id, date: today, value: 10 }); // from Today
    const { session } = await routines.startSession(r.id);
    await expect(routines.completeStep(session.id, r.steps[0]!.id, { habit: "existing" })).resolves.toBeTruthy();
    expect(await habits.logsOf(h.id)).toHaveLength(1);
    const { engine, goals: all } = await goals.loadEngine();
    const g = all.find((x) => x.id === goal.id)!;
    expect(g.metric!.current).toBe(10);
    expect(engine.progress(g).value).toBeCloseTo(3.3, 1);
  });
});

describe("S3 — projects and tasks", () => {
  it("workspace, project with area and phases", async () => {
    const { kernel, goals } = await boot();
    const tools = kernel.tools().map((t) => t.name);
    const project = await goals.saveProject({ goalId: null, title: "مشروع مستقل" });
    console.log("[S3] workspace tools:", tools.filter((n) => /workspace|responsib/.test(n)), "| project fields:", Object.keys(project).join(","));
    expect(Object.keys(project)).not.toContain("areaId"); // gap: area only through links
  });
});

describe("S4 — seasons", () => {
  it("one season id across goals, habits, routines; records kept after the season", async () => {
    const { kernel, goals, habits, routines } = await boot();
    const season = await goals.saveSeason({ name: "رمضان", start: addDays(today, -20), end: addDays(today, -1) });
    const g = await goals.saveGoal({ title: "ختمة", periodId: season.id, measure: "manual" });
    const h = await habits.saveHabit({ name: "ورد", startDate: season.start, endDate: season.end, periodId: season.id });
    await habits.log(h.id, addDays(today, -5), { status: "done", value: 1 });
    const r = await routines.saveRoutine({ name: "روتين رمضان", periodId: season.id, startDate: season.start, endDate: season.end, steps: [{ title: "تراويح", minutes: 60 }] });
    const periods = await kernel.runTool<{ seasons: { id: string }[] }>("goals_periods", {});
    expect(periods.seasons.map((s) => s.id)).toContain(season.id);
    expect(g.periodId).toBe(season.id);
    expect(await habits.logsOf(h.id)).toHaveLength(1); // kept after the season
    expect((await routines.listRoutines()).find((x) => x.id === r.id)!.endDate).toBe(season.end);
  });
});

describe("S5 — time", () => {
  it("one timer; routine session not double counted; planned vs tracked", async () => {
    const { kernel, cal, routines, tasks } = await boot();
    const t = await tasks.create({ title: "تقرير" });
    const run = await cal.startTimer({ title: "تقرير", ref: { type: "task", id: t.id } }, { now: new Date(`${today}T09:00:00`) });
    await cal.stopTimer(run.id, new Date(`${today}T09:30:00`));
    const r = await routines.saveRoutine({ name: "صباح", steps: [{ title: "أ", minutes: 10 }, { title: "ب", minutes: 10 }] });
    const { session } = await routines.startSession(r.id, { timer: true, now: new Date(`${today}T10:00:00`) });
    await routines.completeStep(session.id, r.steps[0]!.id, {}, new Date(`${today}T10:10:00`));
    await routines.completeStep(session.id, r.steps[1]!.id, {}, new Date(`${today}T10:20:00`));
    await routines.finish(session.id, {}, new Date(`${today}T10:20:00`));
    const sum = await kernel.runTool<{ perDay: { date: string; tracked: number; planned: number }[] }>("calendar_time_summary", { from: today, to: today });
    console.log("[S5] summary:", JSON.stringify(sum.perDay));
    const entries = await cal.listEntries(today, today);
    expect(entries).toHaveLength(2);
    // learning minutes are a separate record (finding F: time outside calendar entries)
  });
});

describe("S6 — review numbers come from the sources", () => {
  it("kernel.metrics equals the modules' own data", async () => {
    const { kernel, tasks, habits } = await boot();
    const t = await tasks.create({ title: "x" });
    await tasks.setDone(t.id, true);
    const h = await habits.saveHabit({ name: "ماء", startDate: addDays(today, -1) });
    await habits.toggle(h.id, today);
    const report = await kernel.metrics(today, today);
    const m = (id: string) => report.metrics.find((x) => x.id === id)?.value;
    console.log("[S6] metrics:", report.metrics.map((x) => `${x.id}=${x.value}`).join(" "));
    expect(m("tasks-done")).toBe(1);
    expect(m("habits-practiced")).toBe(1);
  });
});

describe("Backup & restore (isolated)", () => {
  it("round trip, invalid file, duplicate import", async () => {
    const a = await boot();
    const g = await a.goals.saveGoal({ title: "هدف", measure: "manual" });
    await a.tasks.create({ title: "مهمة" });
    const file = await exportBackup(a.kernel.db);
    const b = await boot();
    await importBackup(b.kernel.db, file, "replace");
    expect((await b.goals.getGoal(g.id))?.title).toBe("هدف");
    // invalid file
    const bad = await importBackup(b.kernel.db, { nope: true } as never, "replace").then(() => "accepted", (e: Error) => `rejected: ${e.message}`);
    console.log("[BK] invalid file →", bad);
    // merge twice: duplicates?
    await importBackup(b.kernel.db, file, "merge" as never).catch((e: Error) => console.log("[BK] merge →", e.message));
    await importBackup(b.kernel.db, file, "merge" as never).catch(() => undefined);
    console.log("[BK] tasks after 2 merges:", (await b.tasks.repo.list()).length);
    expect((await b.goals.getGoal(g.id))?.title).toBe("هدف");
  });
});
