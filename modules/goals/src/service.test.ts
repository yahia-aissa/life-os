import { z } from "zod";
import { createKernel, defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { ancestors, createEngine, krProgress, metricProgress, signals, weighted, wouldCycle } from "./engine";
import { goalsModule } from "./manifest";
import { calendarPeriod, currentPeriod, inPeriod, periodId, resolvePeriod, shiftPeriod, subPeriods } from "./periods";
import { completionsByMonth, dashboard, DEFAULT_FILTERS, filterGoals, progressByMonth, report, sortGoals, treeRoots } from "./query";
import { createGoalsService, normalizeGoal } from "./service";
import type { Goal, PeriodRow } from "./types";

/** Tasks for "linked" goals: a stand-in for the planning module (entities only). */
const tasks = new Map<string, { title: string; done: boolean }>();
const planningStub = defineModule({
  id: "planning-stub",
  name: "tasks",
  version: "0",
  entities: () => [{ type: "task", label: "مهمة", icon: "tasks", get: async (id) => { const t = tasks.get(id); return t ? { type: "task", id, title: t.title, icon: "tasks", path: "/tasks", done: t.done } : undefined; }, search: async () => [] }],
});

const setup = async () => {
  const kernel = await createKernel({ modules: [goalsModule, planningStub], dbName: `goals-${Date.now()}-${Math.random()}` });
  return { kernel, s: createGoalsService(kernel.context("goals")) };
};

const g = (over: Partial<Goal> = {}): Goal => normalizeGoal({ id: over.id ?? "g", title: "هدف", createdAt: "2026-01-01T09:00:00.000Z", updatedAt: "2026-01-01T09:00:00.000Z", deletedAt: null, level: "custom", measure: "manual", ...over } as never);

/* ============================== periods ============================== */
describe("planning periods", () => {
  it("derives calendar periods from their ids", () => {
    expect(periodId("year", "2026-12-13")).toBe("y-2026");
    expect(periodId("quarter", "2026-12-13")).toBe("q-2026-4");
    expect(periodId("month", "2026-02-10")).toBe("m-2026-02");
    expect(calendarPeriod("q-2026-1")).toMatchObject({ start: "2026-01-01", end: "2026-03-31" });
    expect(calendarPeriod("m-2028-02")?.end).toBe("2028-02-29");
    expect(calendarPeriod("m-2026-13")).toBeUndefined();
    const w = periodId("week", "2026-12-13");
    expect(calendarPeriod(w)!.end > calendarPeriod(w)!.start).toBe(true);
  });

  it("moves between periods and lists the inner ones", () => {
    expect(shiftPeriod("m-2026-12", 1)).toBe("m-2027-01");
    expect(shiftPeriod("q-2026-1", -1)).toBe("q-2025-4");
    expect(shiftPeriod("y-2026", 2)).toBe("y-2028");
    expect(subPeriods("y-2026")).toEqual(["q-2026-1", "q-2026-2", "q-2026-3", "q-2026-4"]);
    expect(subPeriods("q-2026-2")).toEqual(["m-2026-04", "m-2026-05", "m-2026-06"]);
    expect(subPeriods("m-2026-12").length).toBeGreaterThanOrEqual(4);
  });

  it("places goals in period views once, seasons overlapping calendar periods", () => {
    const ramadan = { id: "s1", kind: "season", name: "رمضان", start: "2027-02-08", end: "2027-03-09" } as PeriodRow;
    const seasons = [ramadan];
    const feb = resolvePeriod("m-2027-02", seasons)!;
    const year = resolvePeriod("y-2027", seasons)!;
    const seasonGoal = g({ id: "a", periodId: "s1" });
    expect(inPeriod(seasonGoal, feb, seasons, "own")).toBe(false);
    expect(inPeriod(seasonGoal, feb, seasons, "nested")).toBe(false); // crosses into March
    expect(inPeriod(seasonGoal, feb, seasons, "overlap")).toBe(true);
    expect(inPeriod(seasonGoal, year, seasons, "nested")).toBe(true);
    expect(resolvePeriod("s1", seasons)?.label).toBe("رمضان");
    const list = filterGoals([seasonGoal, g({ id: "b", periodId: "m-2027-02" })], { ...DEFAULT_FILTERS, status: null }, { period: year, seasons });
    expect(list.map((x) => x.id)).toEqual(["a", "b"]);
  });
});

/* ============================== engine ============================== */
describe("progress engine", () => {
  it("measures numbers upwards, downwards and in a range, and refuses bad data", () => {
    expect(metricProgress({ start: 0, current: 6, target: 24, unit: "كتاب", direction: "increase" })).toBe(25);
    expect(metricProgress({ start: 90, current: 87, target: 84, unit: "كغ", direction: "decrease" })).toBe(50);
    expect(metricProgress({ start: 0, current: 7, target: 0, unit: "", direction: "range", min: 6, max: 8 })).toBe(100);
    expect(metricProgress({ start: 0, current: 9, target: 0, unit: "", direction: "range", min: 6, max: 8 })).toBe(0);
    expect(metricProgress({ start: 5, current: 5, target: 5, unit: "", direction: "increase" })).toBeNull();
    expect(metricProgress({ start: 90, current: 80, target: 84, unit: "", direction: "increase" })).toBeNull(); // direction disagrees
    expect(metricProgress({ start: 0, current: Number.NaN, target: 10, unit: "", direction: "increase" })).toBeNull();
    expect(metricProgress({ start: 0, current: 30, target: 10, unit: "", direction: "increase" })).toBe(100); // capped
    expect(krProgress({ start: 0, current: 5, target: 10 })).toBe(50);
  });

  it("weights parts, ignores zero weights and parts without data", () => {
    expect(weighted([{ label: "a", value: 100, weight: 3 }, { label: "b", value: 0, weight: 1 }])).toBe(75);
    expect(weighted([{ label: "a", value: 100, weight: 0 }, { label: "b", value: 50, weight: 1 }])).toBe(50);
    expect(weighted([{ label: "a", value: 100, weight: 0 }, { label: "b", value: 0, weight: 0 }])).toBe(50); // all zero → equal
    expect(weighted([{ label: "a", value: null, weight: 1 }])).toBeNull();
  });

  it("rolls weighted sub-goals up through several levels, without counting anything twice", () => {
    const life = g({ id: "life", measure: "children", level: "lifetime" });
    const year = g({ id: "year", parentId: "life", measure: "children", weight: 3 });
    const m1 = g({ id: "m1", parentId: "year", measure: "numeric", metric: { start: 0, current: 10, target: 10, unit: "", direction: "increase" } });
    const m2 = g({ id: "m2", parentId: "year", measure: "manual", manualProgress: 0 });
    const side = g({ id: "side", parentId: "life", measure: "manual", manualProgress: 100, weight: 1 });
    const cancelled = g({ id: "x", parentId: "life", measure: "manual", manualProgress: 100, status: "cancelled" });
    const empty = g({ id: "e", parentId: "life", measure: "manual" }); // no data: left out, said so
    const engine = createEngine({ goals: [life, year, m1, m2, side, cancelled, empty] });
    expect(engine.progress(year).value).toBe(50);
    // (50×3 + 100×1) / 4 = 62.5 — cancelled and no-data children are not counted
    const r = engine.progress(life);
    expect(r.value).toBe(62.5);
    expect(r.explanation).toContain("مستبعد");
    expect(r.explanation).toContain("بلا بيانات");
    expect(engine.progress(empty).value).toBeNull();
  });

  it("never loops on a broken tree and reports it", () => {
    const a = g({ id: "a", parentId: "b", measure: "children" });
    const b = g({ id: "b", parentId: "a", measure: "children" });
    const engine = createEngine({ goals: [a, b] });
    expect(() => engine.progress(a)).not.toThrow();
    expect(ancestors([a, b], "a").map((x) => x.id)).toEqual(["b"]);
  });

  it("counts linked projects and tasks as units, habits not as a percentage", () => {
    const goal = g({ id: "l", measure: "linked" });
    const engine = createEngine({ goals: [goal], linked: () => ({ projects: [{ title: "p", progress: 50, done: false }], tasks: [{ title: "t", done: true }], habits: 2 }) });
    const r = engine.progress(goal);
    expect(r.value).toBe(75);
    expect(r.explanation).toContain("عادات");
    expect(createEngine({ goals: [goal] }).progress(goal).value).toBeNull(); // nothing linked → no number
  });

  it("keeps status, progress and schedule apart", () => {
    const binary = g({ measure: "binary", status: "active" });
    expect(createEngine({ goals: [binary] }).progress(binary).value).toBe(0);
    const late = g({ dueDate: "2026-12-01", status: "active", measure: "manual", manualProgress: 90 });
    const s = signals(late, "2026-12-13");
    expect(s.overdue).toBe(true);
    expect(createEngine({ goals: [late] }).progress(late).value).toBe(90); // time passing changes nothing
    expect(signals({ ...late, status: "done" }, "2026-12-13").overdue).toBe(false);
    expect(signals(g({ status: "active", obstacles: [{ id: "o", text: "x", solution: "", resolved: false }] }), "2026-12-13").blocked).toBe(true);
  });

  it("prevents cycles", () => {
    const list = [{ id: "a", parentId: null }, { id: "b", parentId: "a" }, { id: "c", parentId: "b" }];
    expect(wouldCycle(list, "a", "c")).toBe(true);
    expect(wouldCycle(list, "a", "a")).toBe(true);
    expect(wouldCycle(list, "c", "a")).toBe(false);
  });
});

/* ============================== legacy ============================== */
describe("goals written by the first version", () => {
  it("read with sensible defaults and keep their meaning", () => {
    const old = normalizeGoal({ id: "o", title: "قراءة", areaId: "learning", why: "", dueDate: "2026-12-31", status: "dropped", keyResults: [{ id: "k", title: "كتب", start: 0, current: 6, target: 24 }], focus: true, order: 0, createdAt: "", updatedAt: "", deletedAt: null } as never);
    expect(old).toMatchObject({ level: "annual", periodId: "y-2026", status: "cancelled", measure: "keyResults", method: "okr", focus: true });
    expect(old.keyResults[0]!.weight).toBe(1);
    const undated = normalizeGoal({ id: "u", title: "x", status: "active", keyResults: [], createdAt: "", updatedAt: "", deletedAt: null } as never);
    expect(undated).toMatchObject({ level: "long", periodId: null, measure: "linked" });
  });

  it("an old goal stored in the table still loads and can be edited", async () => {
    const { s } = await setup();
    await s.goals.table.add({ id: "old", title: "ختمة", areaId: "faith", why: "", dueDate: null, status: "active", keyResults: [], focus: false, order: 0, createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", deletedAt: null } as never);
    const [loaded] = await s.listGoals();
    expect(loaded).toMatchObject({ id: "old", level: "long", measure: "linked" });
    const edited = await s.saveGoal({ id: "old", title: "ختمة القرآن", measure: "milestones", milestones: [{ title: "الجزء 1" }] });
    expect(edited.milestones).toHaveLength(1);
    expect((await s.goals.get("old"))?.level).toBe("long");
  });
});

/* ============================== service ============================== */
describe("goals service", () => {
  it("creates standalone, parent and linked annual → monthly → weekly goals", async () => {
    const { s } = await setup();
    const alone = await s.saveGoal({ title: "  هدف مستقل " });
    expect(alone).toMatchObject({ title: "هدف مستقل", parentId: null, status: "idea" === alone.status ? "idea" : alone.status });
    const annual = await s.saveGoal({ title: "إطلاق المتجر", level: "annual", periodId: "y-2026", measure: "children" });
    const monthly = await s.saveGoal({ title: "تصميم المتجر", level: "monthly", periodId: "m-2026-12", parentId: annual.id, measure: "manual", manualProgress: 40, weight: 2 });
    const weekly = await s.saveGoal({ title: "الصفحة الرئيسية", level: "weekly", periodId: currentPeriod("week"), parentId: monthly.id, measure: "binary" });
    // a monthly goal may hang directly under a long-term one (levels can be skipped)
    const long = await s.saveGoal({ title: "حرية مالية", level: "long" });
    const skip = await s.saveGoal({ title: "ادخار ديسمبر", level: "monthly", parentId: long.id, measure: "manual", manualProgress: 100 });
    expect(skip.parentId).toBe(long.id);
    const { engine, goals } = await s.loadEngine();
    expect(engine.progress(goals.find((x) => x.id === annual.id)!).value).toBe(40);
    expect(ancestors(goals, weekly.id).map((x) => x.title)).toEqual(["إطلاق المتجر", "تصميم المتجر"]);
    await expect(s.saveGoal({ title: "x", parentId: "missing" })).rejects.toThrow();
    await expect(s.saveGoal({ title: "x", periodId: "m-2026-13" })).rejects.toThrow();
    await expect(s.saveGoal({ title: "x", startDate: "2026-12-10", dueDate: "2026-12-01" })).rejects.toThrow();
  });

  it("refuses circular moves and keeps sub-goals when a parent is deleted", async () => {
    const { s } = await setup();
    const a = await s.saveGoal({ title: "أ" });
    const b = await s.saveGoal({ title: "ب", parentId: a.id });
    const c = await s.saveGoal({ title: "ج", parentId: b.id });
    await expect(s.moveGoal(a.id, c.id)).rejects.toThrow(/فرعاً/);
    await expect(s.saveGoal({ id: a.id, title: "أ", parentId: a.id })).rejects.toThrow();
    await s.moveGoal(c.id, a.id);
    expect((await s.changeHistory(c.id))[0]).toMatchObject({ field: "parent", from: b.id, to: a.id });
    await s.removeGoal(a.id);
    const left = await s.listGoals();
    expect(left.map((x) => x.title).sort()).toEqual(["ب", "ج"]);
    expect(treeRoots(left).map((x) => x.title).sort()).toEqual(["ب", "ج"]); // their parent is gone: they show at the top
    await s.restoreGoal(a.id);
    expect(treeRoots(await s.listGoals()).map((x) => x.title)).toEqual(["أ"]);
  });

  it("updates progress only through the goal's measure and keeps a history", async () => {
    const { kernel, s } = await setup();
    const done: string[] = [];
    kernel.events.on("goals.goal.completed", ({ title }) => { done.push(title); });
    const weight = await s.saveGoal({ title: "الوزن", measure: "numeric", metric: { start: 90, current: 90, target: 84, unit: "كغ", direction: "decrease" } });
    expect(await s.setMetricValue(weight.id, 87)).toBe(50);
    await expect(s.setManualProgress(weight.id, 80)).rejects.toThrow(/طريقة القياس/);
    const okr = await s.saveGoal({ title: "OKR", measure: "keyResults", keyResults: [{ title: "أ", start: 0, current: 0, target: 10, weight: 3 }, { title: "ب", start: 0, current: 0, target: 4, weight: 1 }] });
    expect(await s.setKeyResult(okr.id, okr.keyResults[0]!.id, 10)).toBe(75);
    const ms = await s.saveGoal({ title: "مراحل", measure: "milestones", milestones: [{ title: "1", weight: 1 }, { title: "2", weight: 1 }] });
    expect(await s.toggleMilestone(ms.id, ms.milestones[0]!.id)).toBe(50);
    const history = await s.progressHistory(weight.id);
    expect(history[0]).toMatchObject({ value: 50, source: "metric" });
    // completing and reopening keeps the trail
    await s.setStatus(ms.id, "done", { result: "اكتمل", notes: "" });
    expect((await s.getGoal(ms.id))?.completion?.result).toBe("اكتمل");
    await s.setStatus(ms.id, "active");
    expect((await s.changeHistory(ms.id)).map((c) => c.field)).toEqual(["reopened", "status"]);
    expect(done).toEqual(["مراحل"]);
  });

  it("copies a plan with a fresh start, archives and deletes without losing links", async () => {
    const { kernel, s } = await setup();
    const goal = await s.saveGoal({ title: "قراءة", measure: "keyResults", keyResults: [{ title: "كتب", start: 0, current: 7, target: 24 }], obstacles: [{ text: "الوقت", solution: "الصباح" }] });
    const copy = await s.copyGoal(goal.id);
    expect(copy).toMatchObject({ title: "قراءة (نسخة)", status: "planned" });
    expect(copy.keyResults[0]).toMatchObject({ current: 0 });
    expect(copy.keyResults[0]!.id).not.toBe(goal.keyResults[0]!.id);
    tasks.set("t1", { title: "كتاب", done: false });
    await kernel.links.link({ type: "task", id: "t1" }, { type: "goal", id: goal.id }, "serves");
    await s.archive(goal.id);
    expect((await s.listGoals()).some((x) => x.id === goal.id)).toBe(false);
    expect((await s.listGoals({ includeArchived: true })).some((x) => x.id === goal.id)).toBe(true);
    await s.removeGoal(goal.id);
    await s.restoreGoal(goal.id);
    expect(await kernel.links.to({ type: "goal", id: goal.id })).toHaveLength(1);
  });

  it("measures linked work: tasks inside a project count once", async () => {
    const { kernel, s } = await setup();
    const goal = await s.saveGoal({ title: "المتجر", measure: "linked" });
    const p = await s.saveProject({ goalId: goal.id, title: "الدفع" });
    tasks.set("pa", { title: "أ", done: true });
    tasks.set("pb", { title: "ب", done: false });
    tasks.set("direct", { title: "مباشرة", done: true });
    await kernel.links.link({ type: "task", id: "pa" }, { type: "project", id: p.id }, "belongs");
    await kernel.links.link({ type: "task", id: "pb" }, { type: "project", id: p.id }, "belongs");
    await kernel.links.link({ type: "task", id: "direct" }, { type: "goal", id: goal.id }, "serves");
    const { engine, goals } = await s.loadEngine();
    // project 50% + direct task 100% → 75%, not 3 tasks averaged
    expect(engine.progress(goals.find((x) => x.id === goal.id)!).value).toBe(75);
    // AUD-02: a project task also linked to the goal directly still counts inside its project only
    await kernel.links.link({ type: "task", id: "pb" }, { type: "goal", id: goal.id }, "serves");
    const again = await s.loadEngine();
    expect(again.engine.progress(again.goals.find((x) => x.id === goal.id)!).value).toBe(75);
  });

  it("seasons, focus lists and moving goals between periods with their history", async () => {
    const { s } = await setup();
    const ramadan = await s.saveSeason({ name: "رمضان", start: "2027-02-08", end: "2027-03-09", priorities: ["القرآن", "القرآن", " "] });
    expect(ramadan.priorities).toEqual(["القرآن"]);
    await expect(s.saveSeason({ name: "x", start: "2027-03-01", end: "2027-02-01" })).rejects.toThrow();
    const goal = await s.saveGoal({ title: "ختمتان", level: "seasonal", periodId: ramadan.id, dueDate: "2027-03-09" });
    await s.addFocus(ramadan.id, goal.id);
    await s.addFocus(ramadan.id, goal.id);
    expect(await s.focusList(ramadan.id)).toHaveLength(1);
    await s.removeFocus(ramadan.id, goal.id);
    expect(await s.focusList(ramadan.id)).toHaveLength(0);
    expect((await s.getGoal(goal.id))?.status).not.toBe("cancelled"); // out of focus ≠ cancelled
    const moved = await s.movePeriod(goal.id, "m-2027-04", "بعد رمضان");
    expect(moved).toMatchObject({ periodId: "m-2027-04", level: "monthly", dueDate: "2027-04-30" });
    expect((await s.changeHistory(goal.id))[0]).toMatchObject({ field: "period", from: ramadan.id, to: "m-2027-04", note: "بعد رمضان" });
    await s.savePeriodNotes("y-2027", { focusText: "سنة البناء", priorities: ["المتجر"] });
    expect((await s.periods.get("y-2027"))).toMatchObject({ kind: "year", focusText: "سنة البناء" });
  });

  it("a period review keeps its snapshot when goals move afterwards", async () => {
    const { s } = await setup();
    const a = await s.saveGoal({ title: "أ", level: "monthly", periodId: "m-2026-11", measure: "manual", manualProgress: 30, status: "active" });
    const b = await s.saveGoal({ title: "ب", level: "monthly", periodId: "m-2026-11", measure: "binary", status: "done" });
    await expect(s.saveReview({ periodId: "m-2026-11", goalIds: [a.id], decisions: [{ goalId: a.id, decision: "move" }] })).rejects.toThrow();
    const review = await s.saveReview({ periodId: "m-2026-11", goalIds: [a.id, b.id], lessons: "ابدأ مبكراً", decisions: [{ goalId: a.id, decision: "move", toPeriodId: "m-2026-12" }] });
    expect(review.snapshot.map((x) => [x.title, x.progress])).toEqual([["أ", 30], ["ب", 100]]);
    expect((await s.getGoal(a.id))?.periodId).toBe("m-2026-12");
    expect((await s.listReviews("m-2026-11"))[0]!.snapshot[0]!.title).toBe("أ"); // unchanged history
    expect(review.periodLabel).toContain("2026");
  });

  it("reports real numbers and keeps completion rate apart from average progress", async () => {
    const { s } = await setup();
    await s.saveGoal({ title: "1", status: "done", measure: "binary", completion: { at: "2026-12-01", result: "", notes: "" } });
    await s.saveGoal({ title: "2", status: "active", measure: "manual", manualProgress: 40 });
    await s.saveGoal({ title: "3", status: "active", measure: "manual" }); // no data
    await s.saveGoal({ title: "4", status: "cancelled" });
    await s.saveGoal({ title: "5", status: "idea" });
    const { goals, engine } = await s.loadEngine();
    const r = report(goals, engine);
    expect(r.completionRate).toBe(33); // 1 done of 3 (ideas and cancelled left out)
    expect(r.activeAvg).toBe(40); // only measurable active goals
    expect(r.measurableActive).toBe(1);
    expect(completionsByMonth(goals, 3, "2026-12-13").at(-1)).toEqual({ key: "2026-12", count: 1 });
    expect(progressByMonth([{ goalId: "a", at: "2026-12-01T00:00:00Z", value: 10 }, { goalId: "a", at: "2026-12-05T00:00:00Z", value: 30 }, { goalId: "b", at: "2026-12-02T00:00:00Z", value: 50 }], 1, "2026-12-13")).toEqual([{ key: "2026-12", value: 40 }]);
    const d = dashboard(goals, engine, "2026-12-13");
    expect(d.done).toHaveLength(1);
    expect(sortGoals(goals, "progress", engine)[0]!.title).toBe("1");
  });

  it("survives a backup round trip", async () => {
    const { kernel, s } = await setup();
    const season = await s.saveSeason({ name: "صيف", start: "2027-07-01", end: "2027-08-31" });
    const goal = await s.saveGoal({ title: "سباحة", periodId: season.id, measure: "manual", manualProgress: 20 });
    await s.setManualProgress(goal.id, 30);
    await s.addFocus(season.id, goal.id);
    const backup = await exportBackup(kernel.db);
    const fresh = await setup();
    await importBackup(fresh.kernel.db, backup, "replace");
    expect((await fresh.s.getGoal(goal.id))?.manualProgress).toBe(30);
    expect(await fresh.s.progressHistory(goal.id)).toHaveLength(1);
    expect(await fresh.s.focusList(season.id)).toHaveLength(1);
  });

  it("exposes tools that ask before changing anything", async () => {
    const { kernel, s } = await setup();
    const parent = await s.saveGoal({ title: "الصحة", level: "long" });
    const tools = kernel.aiTools().filter((t) => t.moduleId === "goals");
    expect(tools.filter((t) => t.mutates).map((t) => t.name).sort()).toEqual(["goals_create", "goals_update_key_result", "goals_update_value"]);
    const created = await kernel.runTool<{ id: string }>("goals_create", { title: "المشي يومياً", level: "monthly", parentId: parent.id });
    const detail = await kernel.runTool<{ path: string[]; status: string }>("goals_get", { goalId: created.id });
    expect(detail.path).toEqual(["الصحة"]);
    expect(detail.status).toBe("مخطط له");
    const overview = await kernel.runTool<{ title: string }[]>("goals_overview", {});
    expect(overview.map((x) => x.title).sort()).toEqual(["الصحة", "المشي يومياً"]);
    const items = await kernel.areaItems();
    expect(items.filter((i) => i.type === "goal")).toHaveLength(0); // no area set
  });
});

describe("a goal measured by a habit's records", () => {
  it("takes its value from the habit only when chosen, and refuses typed values", async () => {
    const habitsStub = defineModule({
      id: "habits-stub", name: "habits", version: "0",
      aiTools: () => [{ name: "habits_progress", description: "", mutates: false, input: z.object({ habitId: z.string(), from: z.string(), to: z.string() }), execute: async () => ({ completed: 12, total: 180 }) }],
    });
    const kernel = await createKernel({ modules: [goalsModule, planningStub, habitsStub], dbName: `goals-h-${Date.now()}` });
    const s = createGoalsService(kernel.context("goals"));
    const g = await s.saveGoal({ title: "30 جلسة قراءة", measure: "count", startDate: "2026-12-01", dueDate: "2026-12-31", metric: { start: 0, current: 0, target: 30, unit: "جلسة", direction: "increase", source: { type: "habit", id: "h1", count: "completed" } } });
    const { engine, goals } = await s.loadEngine();
    expect(engine.progress(goals.find((x) => x.id === g.id)!).value).toBe(40); // 12 of 30
    expect((await s.getGoal(g.id))!.metric!.current).toBe(0); // nothing copied into the goal row
    await expect(s.setMetricValue(g.id, 5)).rejects.toThrow(/العادة/);
    const plain = await s.saveGoal({ title: "يدوي", measure: "count", metric: { start: 0, current: 3, target: 10, unit: "", direction: "increase" } });
    expect(engine.progress(plain).value).toBe(30);
  });
});

describe("period views", () => {
  it("a sub-goal without its own time belongs to its parent's period", () => {
    const year = g({ id: "y", periodId: "y-2026" });
    const month = g({ id: "m", parentId: "y", periodId: "m-2026-12" });
    const step = g({ id: "s", parentId: "m" });
    const loose = g({ id: "l" });
    const goals = [year, month, step, loose];
    const ids = (period: string, scope: "own" | "nested") => filterGoals(goals, { ...DEFAULT_FILTERS, status: null, scope }, { period: resolvePeriod(period, [])!, seasons: [] }).map((x) => x.id);
    expect(ids("y-2026", "nested")).toEqual(["y", "m", "s"]);
    expect(ids("m-2026-12", "nested")).toEqual(["m", "s"]);
    expect(ids("m-2026-12", "own")).toEqual(["m"]);
    expect(ids("m-2026-11", "nested")).toEqual([]);
  });
});

describe("goal value from a savings pot (ADR-0019)", () => {
  it("takes the amount saved now from the finance module's public tool", async () => {
    const financeStub = defineModule({ id: "finance-stub", name: "f", version: "0", aiTools: () => [
      { name: "finance_savings_progress", description: "", mutates: false, input: z.object({ id: z.string() }), execute: async (i) => ((i as { id: string }).id === "pot" ? { saved: 120000, target: 300000 } : null) },
    ] });
    const kernel = await createKernel({ modules: [goalsModule, financeStub], dbName: `goals-sav-${Math.random()}` });
    const s = createGoalsService(kernel.context("goals"));
    const goal = await s.saveGoal({ title: "صندوق الطوارئ", measure: "numeric", metric: { start: 0, current: 0, target: 300000, unit: "د.ج", direction: "increase", source: { type: "savings", id: "pot" } } as never });
    expect(goal.metric?.source).toEqual({ type: "savings", id: "pot" });
    const { engine, goals } = await s.loadEngine();
    expect(engine.progress(goals.find((g) => g.id === goal.id)!).value).toBe(40);
    // a missing pot leaves the stored value
    const other = await s.saveGoal({ title: "x", measure: "numeric", metric: { start: 0, current: 5, target: 10, unit: "", direction: "increase", source: { type: "savings", id: "gone" } } as never });
    const again = await s.loadEngine();
    expect(again.engine.progress(again.goals.find((g) => g.id === other.id)!).value).toBe(50);
  });
});
