import { createKernel, defineModule, exportBackup, importBackup, NO_REPEAT } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { bestStreak, dayInfo, heat, indexLogs, normalizeHabit, planSuggestion, quotaState, scheduleLabel, seasonOverlaps, stackChain, stackCycle, stats, streak, targetOn, weekdayPattern } from "./engine";
import { habitReminders, habitsModule } from "./manifest";
import { createHabitsService } from "./service";
import type { Habit, HabitLog } from "./types";

vi.mock("./HabitsPage", () => ({ HabitsPage: () => null, HABITS_TABS: [{ value: "overview", label: "x", icon: "x" }] }));
vi.mock("./TodayHabitsWidget", () => ({ TodayHabitsWidget: () => null }));

const setup = async (extra: ReturnType<typeof defineModule>[] = []) => {
  const kernel = await createKernel({ modules: [habitsModule, ...extra], dbName: `hab-${Date.now()}-${Math.random()}` });
  return { kernel, s: createHabitsService(kernel.context("habits")) };
};

const hab = (over: Partial<Habit> = {}): Habit => normalizeHabit({ id: "h", name: "عادة", createdAt: "2026-11-01T10:00:00", updatedAt: "", deletedAt: null, startDate: "2026-11-01", ...over } as never);
const log = (date: string, value: number, extra: Partial<HabitLog> = {}): HabitLog => ({ id: `l-${date}`, habitId: "h", date, value, createdAt: "", updatedAt: date, deletedAt: null, ...extra });

/* ================================ engine ================================ */
describe("first-version habits", () => {
  it("read with their meaning and are never rewritten", () => {
    const old = normalizeHabit({ id: "o", name: "ماء", kind: "count", target: 8, unit: "أكواب", schedule: { type: "perWeek", times: 4 }, timeOfDay: "anytime", areaId: "health", order: 0, archivedAt: null, createdAt: "2026-10-01T09:00:00", updatedAt: "", deletedAt: null } as never);
    expect(old).toMatchObject({ measure: "quantity", targets: [{ from: "2026-10-01", value: 8 }], schedule: { kind: "quota", times: 4, per: "week" }, status: "active", startDate: "2026-10-01" });
    const wk = normalizeHabit({ id: "w", name: "x", kind: "check", target: 1, schedule: { type: "weekdays", days: [0, 2] }, createdAt: "2026-10-01T09:00:00", updatedAt: "", deletedAt: null, archivedAt: "2026-11-01T00:00:00" } as never);
    expect(wk.schedule).toMatchObject({ kind: "rule", rule: { freq: "weekly", days: [0, 2] } });
    expect(wk.status).toBe("archived");
    // a first-version log (value only) still reads as done/partial
    const h = hab({ measure: "quantity", targets: [{ from: "2026-11-01", value: 8 }] });
    const idx = indexLogs([log("2026-12-01", 8), log("2026-12-02", 3)]);
    expect(dayInfo(h, idx, "2026-12-01", "2026-12-10").state).toBe("done");
    expect(dayInfo(h, idx, "2026-12-02", "2026-12-10").state).toBe("partial");
  });
});

describe("what a day asks", () => {
  const today = "2026-12-10";
  it("tells missed from unrecorded, and never calls today missed", () => {
    const h = hab();
    const idx = indexLogs([log("2026-12-07", 1, { status: "done" }), log("2026-12-08", 0, { status: "missed" })]);
    expect(dayInfo(h, idx, "2026-12-07", today).state).toBe("done");
    expect(dayInfo(h, idx, "2026-12-08", today).state).toBe("missed");
    expect(dayInfo(h, idx, "2026-12-09", today).state).toBe("unrecorded");
    expect(dayInfo(h, idx, today, today).state).toBe("pending");
  });
  it("rest days, pauses, start and end are not asked for", () => {
    const h = hab({ pauses: [{ id: "p", from: "2026-12-03", to: "2026-12-05", reason: "سفر" }], endDate: "2026-12-20" });
    const idx = indexLogs([log("2026-12-06", 0, { status: "rest" })]);
    expect(dayInfo(h, idx, "2026-12-04", today)).toMatchObject({ state: "paused", required: false });
    expect(dayInfo(h, idx, "2026-12-06", today)).toMatchObject({ state: "rest", required: false });
    expect(dayInfo(h, idx, "2026-10-30", today).state).toBe("inactive");
    expect(dayInfo(h, idx, "2026-12-21", today).state).toBe("inactive");
    const s = stats(h, idx, "2026-12-01", "2026-12-09", today);
    expect(s.required).toBe(5); // 1,2,7,8,9 (3–5 paused, 6 rest)
  });
  it("chosen weekdays and every N days use the shared recurrence engine", () => {
    const wd = hab({ schedule: { kind: "rule", rule: { ...NO_REPEAT, freq: "weekly", days: [0, 3] } } });
    expect(dayInfo(wd, new Map(), "2026-12-06", today).required).toBe(true); // Sunday
    expect(dayInfo(wd, new Map(), "2026-12-07", today).state).toBe("off");
    const every3 = hab({ schedule: { kind: "rule", rule: { ...NO_REPEAT, freq: "daily", interval: 3 } } });
    expect(dayInfo(every3, new Map(), "2026-11-04", today).required).toBe(true);
    expect(dayInfo(every3, new Map(), "2026-11-05", today).required).toBe(false);
    expect(scheduleLabel(every3.schedule)).toBe("كل 3 أيام");
  });
  it("a postponed practice moves to its new day only", () => {
    const h = hab({ schedule: { kind: "rule", rule: { ...NO_REPEAT, freq: "weekly", days: [1] } } });
    const idx = indexLogs([log("2026-12-07", 0, { status: "postponed", movedTo: "2026-12-09" })]);
    expect(dayInfo(h, idx, "2026-12-07", today)).toMatchObject({ state: "postponed", required: false });
    expect(dayInfo(h, idx, "2026-12-09", today)).toMatchObject({ state: "unrecorded", required: true });
    expect(dayInfo(h, idx, "2026-12-14", today).required).toBe(true); // the next Monday as usual
  });
});

describe("flexible quotas (3 times a week, any days)", () => {
  const h = hab({ schedule: { kind: "quota", times: 3, per: "week" } });
  it("is not missed on Tuesday while the week can still be met", () => {
    // week of Sat 5 Dec – Fri 11 Dec; today Tuesday 8 Dec, one session done
    const idx = indexLogs([log("2026-12-06", 1, { status: "done" })]);
    const q = quotaState(h, idx, "2026-12-08", "2026-12-08")!;
    expect(q).toMatchObject({ done: 1, remaining: 2, daysLeft: 4, possible: true, met: false, ended: false });
    expect(dayInfo(h, idx, "2026-12-07", "2026-12-08").state).toBe("optional");
  });
  it("rates whole weeks only, after they end", () => {
    const idx = indexLogs([...["2026-11-28", "2026-11-30", "2026-12-02"].map((d) => log(d, 1, { status: "done" })), log("2026-12-06", 1, { status: "done" })]);
    const s = stats(h, idx, "2026-11-28", "2026-12-08", "2026-12-08");
    expect(s).toMatchObject({ windows: 1, windowsMet: 1, rate: 100, done: 4 });
    expect(streak(h, idx, "2026-12-08")).toBe(1);
  });
});

describe("criterion history", () => {
  it("a new criterion never rewrites past results", () => {
    const h = hab({ measure: "quantity", unit: "صفحات", targets: [{ from: "2026-11-01", value: 5 }, { from: "2026-12-05", value: 10 }] });
    const idx = indexLogs([log("2026-12-01", 6), log("2026-12-06", 6)]);
    expect(targetOn(h, "2026-12-01")).toBe(5);
    expect(dayInfo(h, idx, "2026-12-01", "2026-12-10").state).toBe("done");
    expect(dayInfo(h, idx, "2026-12-06", "2026-12-10").state).toBe("partial");
  });
  it("totals stay in the habit's own unit; rates explain themselves", () => {
    const h = hab({ measure: "duration", unit: "دقيقة", targets: [{ from: "2026-11-01", value: 20 }] });
    const idx = indexLogs([log("2026-12-01", 25), log("2026-12-02", 10), log("2026-12-03", 0, { status: "skipped" })]);
    const s = stats(h, idx, "2026-12-01", "2026-12-05", "2026-12-05");
    expect(s).toMatchObject({ total: 35, done: 1, partial: 1, skipped: 1, unrecorded: 1, pending: 1, rate: 33 });
    expect(s.explanation).toContain("بيانات ناقصة");
  });
});

describe("seasons, plans, stacking, streaks, patterns", () => {
  it("a season changes target and schedule only between its dates; overlaps are reported", () => {
    const h = hab({
      measure: "quantity", targets: [{ from: "2026-11-01", value: 5 }],
      seasons: [
        { id: "r", periodId: "s1", label: "رمضان", from: "2027-02-08", to: "2027-03-09", target: 20, schedule: null, rank: 1 },
        { id: "x", periodId: null, label: "عطلة", from: "2027-03-01", to: "2027-03-15", target: 2, schedule: null, rank: 1 },
      ],
    });
    expect(targetOn(h, "2027-02-01")).toBe(5);
    expect(targetOn(h, "2027-02-10")).toBe(20);
    expect(seasonOverlaps(h)).toHaveLength(1);
    const ranked = { ...h, seasons: h.seasons.map((s) => (s.id === "x" ? { ...s, rank: 2 } : s)) };
    expect(seasonOverlaps(ranked)).toHaveLength(0);
    expect(targetOn(ranked, "2027-03-05")).toBe(2);
    expect(targetOn(ranked, "2027-03-20")).toBe(5);
  });
  it("suggests the next stage, never moves by itself", () => {
    const h = hab({ measure: "quantity", targets: [{ from: "2026-11-01", value: 5 }], plan: { current: "", goal: "", minimum: 2, stages: [{ id: "a", target: 5, weeks: 2, criterion: "" }, { id: "b", target: 10, weeks: 2, criterion: "" }], stage: 0, stageSince: "2026-11-01", aids: "", reviewOn: null, paused: false } });
    const logs = Array.from({ length: 20 }, (_, i) => log(`2026-11-${String(i + 1).padStart(2, "0")}`, 5));
    expect(planSuggestion(h, indexLogs(logs), "2026-11-21")?.next).toBe(1);
    expect(planSuggestion(h, indexLogs(logs.slice(0, 5)), "2026-11-21")).toBeNull();
    expect(targetOn(h, "2026-11-21")).toBe(5);
  });
  it("habit stacking: chains, and loops are refused", () => {
    const list = [hab({ id: "a", after: null }), hab({ id: "b", after: "a" }), hab({ id: "c", after: "b" })];
    expect(stackChain(list, "b").map((x) => x.id)).toEqual(["a", "b", "c"]);
    expect(stackCycle(list, "a", "c")).toBe(true);
    expect(stackCycle(list, "c", "a")).toBe(false);
  });
  it("streaks skip rest and pauses, break on missed/unrecorded days", () => {
    const h = hab({ startDate: "2026-12-01" });
    const idx = indexLogs([log("2026-12-01", 1, { status: "done" }), log("2026-12-02", 1, { status: "done" }), log("2026-12-03", 0, { status: "rest" }), log("2026-12-04", 1, { status: "done" })]);
    expect(streak(h, idx, "2026-12-05")).toBe(3); // today pending doesn't break
    expect(streak(h, idx, "2026-12-06")).toBe(0); // 5th unrecorded breaks
    expect(bestStreak(h, idx, "2026-12-06")).toBe(3);
  });
  it("weekday pattern and heatmap from the same records", () => {
    const h = hab({ startDate: "2026-11-01" });
    const logs = ["2026-11-02", "2026-11-09", "2026-11-16"].map((d) => log(d, 1, { status: "done" })).concat(["2026-11-03", "2026-11-10"].map((d) => log(d, 0, { status: "missed" })));
    const p = weekdayPattern(h, indexLogs(logs), "2026-11-01", "2026-11-30", "2026-12-01");
    expect(p[1]!.rate).toBe(100); // Mondays
    expect(p[2]!.rate).toBe(0); // Tuesdays
    expect(p[3]!.rate).toBeNull(); // no data
    const cells = heat(h, indexLogs(logs), "2026-11-02", "2026-11-03", "2026-12-01");
    expect(cells.map((c) => c.level)).toEqual([3, 0]);
  });
});

/* ================================ service ================================ */
describe("habits service", () => {
  it("creates binary, quantity and duration habits; three-a-week without fixed days", async () => {
    const { s } = await setup();
    const a = await s.saveHabit({ name: " أذكار الصباح " });
    const b = await s.saveHabit({ name: "المطالعة", measure: "quantity", target: 10, unit: "صفحات" });
    const c = await s.saveHabit({ name: "الفرنسية", measure: "duration", target: 20 });
    const d = await s.saveHabit({ name: "تدريب إنشادي", schedule: { kind: "quota", times: 3, per: "week" } });
    expect([a.name, a.measure, a.targets[0]!.value]).toEqual(["أذكار الصباح", "binary", 1]);
    expect(b).toMatchObject({ measure: "quantity", unit: "صفحات", targets: [{ value: 10 }] });
    expect(c).toMatchObject({ measure: "duration", unit: "دقيقة" });
    expect(scheduleLabel(d.schedule)).toBe("3 مرات أسبوعياً (أي يوم)");
    await expect(s.saveHabit({ name: "x", schedule: { kind: "quota", times: 9, per: "week" } })).rejects.toThrow();
    await expect(s.saveHabit({ name: "x", schedule: { kind: "rule", rule: { ...NO_REPEAT, freq: "weekly", days: [] } } })).rejects.toThrow();
    await expect(s.saveHabit({ name: " " })).rejects.toThrow();
  });

  it("one record per day, whatever screen records it", async () => {
    const { s, kernel } = await setup();
    const done: string[] = [];
    kernel.events.on("habits.habit.completed", ({ name }) => { done.push(name); });
    const h = await s.saveHabit({ name: "المطالعة", measure: "quantity", target: 10, unit: "صفحات" });
    await s.addValue(h.id, "2026-12-13", 4); // Today page
    await s.addValue(h.id, "2026-12-13", 6); // habits page
    await s.log(h.id, "2026-12-13", { status: "done", value: 10 }); // calendar / assistant
    const rows = (await s.logs.list()).filter((l) => l.habitId === h.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ value: 10, status: "done" });
    expect(done).toEqual(["المطالعة"]); // completion announced once
    await s.toggle(h.id, "2026-12-13");
    expect((await s.logs.list()).filter((l) => l.habitId === h.id)).toHaveLength(0);
  });

  it("full and partial practice; correcting and postponing", async () => {
    const { s } = await setup();
    const h = await s.saveHabit({ name: "مشي", measure: "duration", target: 30, startDate: "2026-12-01" });
    await s.setValue(h.id, "2026-12-10", 15);
    const idx = await s.index();
    expect(dayInfo((await s.getHabit(h.id))!, idx, "2026-12-10", "2026-12-12").state).toBe("partial");
    await s.setValue(h.id, "2026-12-10", 30);
    expect(dayInfo((await s.getHabit(h.id))!, await s.index(), "2026-12-10", "2026-12-12").state).toBe("done");
    await s.postpone(h.id, "2026-12-11", "2026-12-12");
    const after = await s.index();
    expect(dayInfo((await s.getHabit(h.id))!, after, "2026-12-11", "2026-12-12").state).toBe("postponed");
    await expect(s.postpone(h.id, "2026-12-11", "2026-12-10")).rejects.toThrow();
  });

  it("changing the criterion or the schedule keeps past results", async () => {
    const { s } = await setup();
    const h = await s.saveHabit({ name: "صفحات", measure: "quantity", target: 5, startDate: "2026-11-01" });
    await s.setValue(h.id, "2026-11-10", 5);
    const changed = await s.saveHabit({ id: h.id, name: "صفحات", target: 15, targetFrom: "2026-12-01", schedule: { kind: "quota", times: 4, per: "week" } });
    expect(changed.targets.map((t) => [t.from, t.value])).toEqual([["2026-11-01", 5], ["2026-12-01", 15]]);
    expect(dayInfo(changed, await s.index(), "2026-11-10", "2026-12-13").state).toBe("done");
    expect(changed.history.map((x) => x.kind)).toEqual(["target", "schedule"]);
  });

  it("pause and resume: paused days are not missed; archive keeps history", async () => {
    const { s } = await setup();
    const h = await s.saveHabit({ name: "رياضة", startDate: "2026-12-01" });
    await s.addPause(h.id, { from: "2026-12-05", to: "2026-12-07", reason: "مرض" });
    const paused = await s.setStatus(h.id, "paused", "عطلة");
    expect(paused.status).toBe("paused");
    expect(paused.pauses.some((p) => p.to === null)).toBe(true);
    const resumed = await s.setStatus(h.id, "active");
    expect(resumed.pauses.every((p) => p.to !== null)).toBe(true);
    await s.setValue(h.id, "2026-12-02", 1);
    await s.setStatus(h.id, "archived");
    expect((await s.listHabits()).some((x) => x.id === h.id)).toBe(false);
    expect((await s.listHabits({ includeArchived: true })).some((x) => x.id === h.id)).toBe(true);
    expect(await s.logsOf(h.id)).toHaveLength(1);
  });

  it("seasons and plans: stages move only on request", async () => {
    const { s } = await setup();
    const h = await s.saveHabit({ name: "قرآن", measure: "quantity", target: 5, unit: "صفحات" });
    await s.saveSeason(h.id, { periodId: "ramadan", label: "رمضان", from: "2027-02-08", to: "2027-03-09", target: 20, schedule: null, rank: 1 });
    expect(targetOn((await s.getHabit(h.id))!, "2027-02-10")).toBe(20);
    await s.savePlan(h.id, { current: "5", goal: "20", minimum: 2, stages: [{ id: "", target: 10, weeks: 3, criterion: "" }, { id: "", target: 15, weeks: 3, criterion: "" }], stage: -1, stageSince: null, aids: "", reviewOn: null, paused: false });
    const staged = await s.goToStage(h.id, 0);
    expect(targetOn(staged, "2026-12-30")).toBe(10);
    expect(staged.history.at(-1)!.kind).toBe("stage");
    await expect(s.savePlan(h.id, { current: "", goal: "", minimum: null, stages: [{ id: "", target: 0, weeks: 1, criterion: "" }], stage: -1, stageSince: null, aids: "", reviewOn: null, paused: false })).rejects.toThrow();
  });

  it("stacking refuses loops; templates never carry records; copies start fresh", async () => {
    const { s } = await setup();
    const a = await s.saveHabit({ name: "أ" });
    const b = await s.saveHabit({ name: "ب", after: a.id });
    await expect(s.saveHabit({ id: a.id, name: "أ", after: b.id })).rejects.toThrow();
    await s.setValue(a.id, "2026-12-01", 1);
    const t = await s.saveAsTemplate(a.id, "spirit");
    expect(JSON.stringify(t)).not.toContain("2026-12-01");
    const copy = await s.copyHabit(a.id);
    expect(await s.logsOf(copy.id)).toHaveLength(0);
  });

  it("time from the calendar timer adds to a duration habit once per entry", async () => {
    const { s, kernel } = await setup();
    const h = await s.saveHabit({ name: "الفرنسية", measure: "duration", target: 20 });
    await kernel.events.emit("calendar.time.tracked", { entryId: "e1", minutes: 12, ref: { type: "habit", id: h.id } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "e1", minutes: 12, ref: { type: "habit", id: h.id } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "e2", minutes: 10, ref: { type: "habit", id: h.id } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "e3", minutes: 10, ref: { type: "task", id: "x" } });
    const rows = await s.logsOf(h.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ value: 22, status: "done" });
  });

  it("a routine step linked to a habit records the same practice", async () => {
    const { s } = await setup();
    const h = await s.saveHabit({ name: "أذكار الصباح" });
    const r = await s.saveRoutine({ name: "الصباح", timeOfDay: "morning", steps: [{ title: "أذكار", minutes: 5, habitId: h.id }, { title: "ماء", minutes: 1 }] });
    await s.toggleStep(r, "2026-12-13", r.steps[0]!.id);
    await s.toggle(h.id, "2026-12-13"); // already done → toggling from the habits page clears it
    await s.toggleStep(r, "2026-12-13", r.steps[0]!.id); // unchecking: nothing to clear
    await s.toggleStep(r, "2026-12-13", r.steps[0]!.id); // checking again
    expect(await s.logsOf(h.id)).toHaveLength(1);
  });

  it("reviews record decisions in the habit's history", async () => {
    const { s } = await setup();
    const h = await s.saveHabit({ name: "صفحات", measure: "quantity", target: 10 });
    await s.decide(h.id, "target", { target: 6, note: "أخف" });
    const after = await s.decide(h.id, "pause", { note: "امتحانات" });
    expect(after.status).toBe("paused");
    expect(after.history.filter((x) => x.kind === "review").map((x) => x.note)).toEqual(["مراجعة: تعديل المعيار — أخف", "مراجعة: تعليق — امتحانات"]);
  });

  it("reminders: open habits at 21:00, flexible only when the days just suffice", async () => {
    const h = hab({ id: "f", schedule: { kind: "quota", times: 3, per: "week" } });
    const d = hab({ id: "d", name: "يومية", reminder: { at: 7 * 60 } });
    // Thursday 10 Dec: 2 days left (Thu, Fri), 1 session done → remaining 2 = days left
    const idx = indexLogs([{ ...log("2026-12-05", 1, { status: "done" }), habitId: "f" }]);
    const r = habitReminders([h, d], idx, "2026-12-10");
    expect(r.map((x) => x.group).sort()).toEqual(["evening", "flexible", "practice"]);
  });

  it("goals can read a habit's progress; backups keep everything", async () => {
    const { s, kernel } = await setup();
    const h = await s.saveHabit({ name: "صفحات", measure: "quantity", target: 10, startDate: "2026-12-01" });
    await s.setValue(h.id, "2026-12-01", 10);
    await s.setValue(h.id, "2026-12-02", 4);
    const p = await kernel.runTool<{ completed: number; total: number }>("habits_progress", { habitId: h.id, from: "2026-12-01", to: "2026-12-31" });
    expect(p).toMatchObject({ completed: 1, total: 14 });
    const fresh = await setup();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect(await fresh.s.logsOf(h.id)).toHaveLength(2);
    expect((await fresh.s.getHabit(h.id))!.targets[0]!.value).toBe(10);
  });
});
