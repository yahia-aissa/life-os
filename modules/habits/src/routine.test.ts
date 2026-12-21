import { createKernel, defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { habitsModule, routineReminders } from "./manifest";
import { availableSteps, currentStep, finishStatus, groupSteps, normalizeRoutine, normalizeSession, progress, routineDay, routineOverlaps, routineStats, stepsFor, variantsOn } from "./routine";
import { createRoutineService } from "./routineService";
import { createHabitsService } from "./service";
import type { Routine, RoutineRun } from "./types";

vi.mock("./HabitsPage", () => ({ HabitsPage: () => null, HABITS_TABS: [{ value: "overview", label: "x", icon: "x" }] }));
vi.mock("./TodayHabitsWidget", () => ({ TodayHabitsWidget: () => null }));
vi.mock("./TodayRoutinesWidget", () => ({ TodayRoutinesWidget: () => null }));

/** Stand-ins for the tasks module and the calendar's timer (their public tools only). */
function stubs() {
  const tasks = new Map<string, { id: string; title: string; status: "todo" | "done" }>([["t1", { id: "t1", title: "إرسال التقرير", status: "todo" }]]);
  const timer = { calls: [] as string[], entries: [] as { id: string; title: string; ref: unknown }[], running: false };
  const planning = defineModule({
    id: "planning", name: "p", version: "1",
    aiTools: () => [
      { name: "planning_get_task", description: "", mutates: false, input: z.object({ taskId: z.string() }), execute: async (i) => tasks.get((i as { taskId: string }).taskId) ?? null },
      { name: "planning_set_done", description: "", mutates: true, input: z.object({ taskId: z.string(), done: z.boolean() }), execute: async (i) => { const { taskId, done } = i as { taskId: string; done: boolean }; tasks.get(taskId)!.status = done ? "done" : "todo"; return tasks.get(taskId); } },
    ],
  });
  const calendar = defineModule({
    id: "calendar", name: "c", version: "1",
    aiTools: () => [
      { name: "calendar_start_timer", description: "", mutates: true, input: z.any(), execute: async (i) => { if (timer.running) throw new Error("مؤقت آخر يعمل"); timer.running = true; timer.calls.push("start"); const e = { id: `e${timer.entries.length + 1}`, title: (i as { title: string }).title, ref: i }; timer.entries.push(e); return e; } },
      { name: "calendar_pause_timer", description: "", mutates: true, input: z.any(), execute: async () => { timer.calls.push("pause"); return null; } },
      { name: "calendar_resume_timer", description: "", mutates: true, input: z.any(), execute: async () => { timer.calls.push("resume"); return null; } },
      { name: "calendar_stop_timer", description: "", mutates: true, input: z.any(), execute: async () => { timer.calls.push("stop"); timer.running = false; return null; } },
      { name: "calendar_log_time", description: "", mutates: true, input: z.any(), execute: async (i) => { timer.calls.push("log"); const e = { id: `m${timer.entries.length + 1}`, title: (i as { title: string }).title, ref: i }; timer.entries.push(e); return e; } },
      { name: "calendar_blocks_for", description: "", mutates: false, input: z.any(), execute: async () => [] },
    ],
  });
  return { tasks, timer, modules: [planning, calendar] };
}

const setup = async () => {
  const st = stubs();
  const kernel = await createKernel({ modules: [habitsModule, ...st.modules], dbName: `rt-${Date.now()}-${Math.random()}` });
  const ctx = kernel.context("habits");
  const h = createHabitsService(ctx);
  return { kernel, h, r: createRoutineService(ctx, h), ...st };
};

const at = (hhmm: string, day = "2026-12-14") => new Date(`${day}T${hhmm}:00`);
const routine = (over: Partial<Routine> = {}) => normalizeRoutine({ id: "r", name: "الصباح", timeOfDay: "morning", steps: [], order: 0, createdAt: "2026-12-01T08:00:00", updatedAt: "", deletedAt: null, ...over });

/* ================================ engine ================================ */
describe("routine definitions", () => {
  it("first-version routines read as daily, sequential, with habit steps as references", () => {
    const r = routine({ steps: [{ id: "a", title: "أذكار", minutes: 5, habitId: "h1" }, { id: "b", title: "ماء", minutes: 2 }] });
    expect(r).toMatchObject({ status: "active", flow: "sequential", schedule: { kind: "rule", rule: { freq: "daily" } }, startDate: "2026-12-01" });
    expect(r.steps[0]).toMatchObject({ kind: "habit", ref: { type: "habit", id: "h1" }, optional: false, skippable: true });
    // a first-version run (checked ids) reads as a session with its outcome
    const run = normalizeSession({ id: "x", routineId: "r", date: "2026-12-02", done: ["a"], createdAt: "", updatedAt: "", deletedAt: null } as RoutineRun, r);
    expect(run.status).toBe("partial");
    expect(run.steps.map((e) => e.status)).toEqual(["done", "pending"]);
  });

  it("versions reuse the routine's own steps; overlapping versions are left to the person", () => {
    const r = routine({
      steps: [{ id: "a", title: "أ", minutes: 10 }, { id: "b", title: "ب", minutes: 20 }, { id: "c", title: "ج", minutes: 5 }],
      variants: [
        { id: "short", name: "مختصرة", stepIds: ["c", "a"], minutes: { a: 4 }, weekdays: [], from: "2026-12-01", to: "2026-12-31", periodId: null },
        { id: "we", name: "العطلة", stepIds: ["b"], minutes: {}, weekdays: [5, 6], from: null, to: null, periodId: null },
        { id: "manual", name: "يدوية", stepIds: ["a"], minutes: {}, weekdays: [], from: null, to: null, periodId: null },
      ],
    });
    expect(stepsFor(r, r.variants[0]).map((s) => [s.id, s.minutes])).toEqual([["c", 5], ["a", 4]]);
    expect(variantsOn(r, "2026-12-14").map((v) => v.id)).toEqual(["short"]); // Monday
    expect(variantsOn(r, "2026-12-19").map((v) => v.id)).toEqual(["short", "we"]); // Saturday: both → the person chooses
  });

  it("groups are one level of consecutive steps (nothing can nest)", () => {
    const g = groupSteps([{ group: "أذكار" }, { group: "أذكار" }, { group: null }, { group: "أذكار" }]);
    expect(g.map((x) => [x.label, x.steps.length])).toEqual([["أذكار", 2], [null, 1], ["أذكار", 1]]);
  });

  it("schedule: fixed days, flexible quota, on demand; overlaps of preferred times", () => {
    const daily = routine({ preferredAt: 6 * 60, steps: [{ id: "a", title: "أ", minutes: 30 }] });
    const weekly = routine({ id: "w", schedule: { kind: "rule", rule: { freq: "weekly", interval: 1, days: [1], until: null, count: null } }, preferredAt: 6 * 60 + 20, steps: [{ id: "a", title: "أ", minutes: 10 }] });
    const flex = routine({ id: "f", schedule: { kind: "quota", times: 3, per: "week" } });
    const manual = routine({ id: "m", schedule: { kind: "manual" } });
    const paused = routine({ id: "p", status: "paused" });
    expect(routineDay(weekly, [], "2026-12-14").due).toBe(true); // Monday
    expect(routineDay(weekly, [], "2026-12-15").due).toBe(false);
    const sess = { id: "s", routineId: "f", date: "2026-12-13", done: [], status: "completed", createdAt: "", updatedAt: "", deletedAt: null } as RoutineRun;
    expect(routineDay(flex, [sess], "2026-12-14").quota).toEqual({ done: 1, times: 3, per: "week" });
    expect(routineDay(manual, [], "2026-12-14")).toMatchObject({ due: false, manual: true });
    expect(routineDay(paused, [], "2026-12-14").due).toBe(false);
    expect(routineOverlaps([daily, weekly], [], "2026-12-14").length).toBe(1);
    expect(routineOverlaps([daily, weekly], [], "2026-12-15").length).toBe(0);
  });
});

describe("flows", () => {
  const steps = [{ id: "a", title: "أ", minutes: 5 }, { id: "b", title: "ب", minutes: 5, fixed: true }, { id: "c", title: "ج", minutes: 5 }, { id: "d", title: "د", minutes: 5 }];
  const sess = (flow: "sequential" | "flexible" | "mixed", done: string[] = []) => normalizeSession({
    id: "s", routineId: "r", date: "2026-12-14", done: [], status: "running", createdAt: "", updatedAt: "", deletedAt: null,
    snapshot: { name: "x", flow, variant: null, steps: steps.map((s) => ({ ...s, optional: false, skippable: true })) },
    steps: steps.map((s) => ({ stepId: s.id, status: done.includes(s.id) ? "done" : "pending", activeMs: 0, since: null, doneAt: null })),
  });
  it("sequential offers the next step, flexible any, mixed respects fixed steps", () => {
    expect(availableSteps(sess("sequential"))).toEqual(["a"]);
    expect(availableSteps(sess("flexible"))).toEqual(["a", "b", "c", "d"]);
    expect(availableSteps(sess("mixed"))).toEqual(["a"]); // b is fixed: a first; c, d wait for b
    expect(availableSteps(sess("mixed", ["a"]))).toEqual(["b"]);
    expect(availableSteps(sess("mixed", ["a", "b"]))).toEqual(["c", "d"]);
    expect(currentStep(sess("sequential", ["a"]))?.id).toBe("b");
  });
});

/* ================================ service ================================ */
describe("routine sessions", () => {
  it("builds, reorders, runs in order; partial, optional skip and early end", async () => {
    const { r } = await setup();
    const saved = await r.saveRoutine({ name: "روتين الصباح", kind: "روتين الصباح", steps: [{ title: "ماء", minutes: 2 }, { title: "تمدد", minutes: 10 }, { title: "قراءة", minutes: 15, optional: true }] });
    const reordered = await r.saveRoutine({ ...saved, id: saved.id, steps: [saved.steps[1]!, saved.steps[0]!, saved.steps[2]!] });
    expect(reordered.steps.map((s) => s.title)).toEqual(["تمدد", "ماء", "قراءة"]);
    expect(reordered.history.map((x) => x.kind)).toEqual(["created", "steps"]);

    const { session } = await r.startSession(saved.id, { now: at("06:00") });
    expect(session.current).toBe(reordered.steps[0]!.id);
    let s = await r.completeStep(session.id, reordered.steps[0]!.id, { status: "partial" }, at("06:08"));
    s = await r.completeStep(session.id, reordered.steps[1]!.id, {}, at("06:10"));
    s = await r.skipStep(session.id, reordered.steps[2]!.id, at("06:11"));
    s = await r.finish(session.id, {}, at("06:12"));
    expect(s.status).toBe("partial"); // a required step was only partly done
    const p = progress(s);
    expect(p).toMatchObject({ done: 1, partial: 1, skipped: 1, remaining: 0, requiredDone: 1, plannedMin: 27, actualMin: 12 });
    expect(s.steps[0]!.activeMs).toBe(8 * 60000);

    // all required done, optional skipped → completed
    const two = await r.startSession(saved.id, { now: at("07:00") });
    await r.completeStep(two.session.id, reordered.steps[0]!.id);
    await r.completeStep(two.session.id, reordered.steps[1]!.id);
    await r.skipStep(two.session.id, reordered.steps[2]!.id);
    expect((await r.finish(two.session.id)).status).toBe("completed");

    // ended early: steps left
    const three = await r.startSession(saved.id, { now: at("08:00") });
    await r.completeStep(three.session.id, reordered.steps[0]!.id);
    expect((await r.finish(three.session.id)).status).toBe("ended");
  });

  it("one open session per routine; double taps record once; pause/resume and reload keep the state", async () => {
    const { r, kernel } = await setup();
    const saved = await r.saveRoutine({ name: "المساء", flow: "flexible", steps: [{ title: "أ", minutes: 5 }, { title: "ب", minutes: 5 }] });
    const a = await r.startSession(saved.id, { now: at("20:00") });
    const b = await r.startSession(saved.id, { now: at("20:01") });
    expect(b.session.id).toBe(a.session.id);
    const id = a.session.id;
    await Promise.all([r.completeStep(id, saved.steps[1]!.id, {}, at("20:02")), r.completeStep(id, saved.steps[1]!.id, {}, at("20:02"))]);
    await r.pause(id, at("20:05"));
    // a "reload": a fresh service on the same database
    const again = createRoutineService(kernel.context("habits"));
    const resumed = await again.resume(id, at("20:35"));
    expect(resumed).toMatchObject({ status: "running", pausedMs: 30 * 60000, current: saved.steps[0]!.id });
    const done = await again.completeStep(id, saved.steps[0]!.id, {}, at("20:40"));
    const fin = await again.finish(id, {}, at("20:40"));
    expect(progress(fin).actualMin).toBe(10); // 40 minutes minus the 30-minute pause
    expect(done.steps.filter((e) => e.status === "done")).toHaveLength(2);
  });

  it("editing the routine never changes past sessions; archiving keeps them", async () => {
    const { r } = await setup();
    const saved = await r.saveRoutine({ name: "التعلم", steps: [{ title: "مراجعة", minutes: 20 }] });
    const { session } = await r.startSession(saved.id);
    await r.completeStep(session.id, saved.steps[0]!.id);
    await r.finish(session.id);
    await r.saveRoutine({ ...saved, id: saved.id, steps: [{ title: "حفظ جديد", minutes: 45 }] });
    await r.setRoutineStatus(saved.id, "archived");
    const past = await r.getSession(session.id);
    expect(past.snapshot.steps.map((s) => [s.title, s.minutes])).toEqual([["مراجعة", 20]]);
    expect(past.status).toBe("completed");
    expect(await r.listRoutines()).toHaveLength(0);
    expect((await r.listSessions()).length).toBe(1);
  });
});

describe("habits inside a routine", () => {
  it("records the habit's own practice once, checks the criterion, and reuses a practice already there", async () => {
    const { r, h } = await setup();
    const read = await h.saveHabit({ name: "قراءة", measure: "quantity", target: 10, unit: "صفحات", startDate: "2026-12-01" });
    const azkar = await h.saveHabit({ name: "أذكار", startDate: "2026-12-01" });
    const saved = await r.saveRoutine({ name: "الصباح", flow: "flexible", steps: [{ title: "قراءة", minutes: 15, ref: { type: "habit", id: read.id } }, { title: "أذكار", minutes: 5, ref: { type: "habit", id: azkar.id } }] });
    // the practice of «أذكار» was already recorded from the habits page
    await h.toggle(azkar.id, "2026-12-14");
    const { session } = await r.startSession(saved.id, { date: "2026-12-14" });
    // a quantity habit needs its value: finishing the step alone is not the criterion
    await expect(r.completeStep(session.id, saved.steps[0]!.id, {})).rejects.toThrow(/القيمة/);
    await r.completeStep(session.id, saved.steps[0]!.id, { value: 6, status: "partial" });
    const s = await r.completeStep(session.id, saved.steps[1]!.id, { habit: "existing" });
    expect(s.steps.map((e) => e.habit)).toEqual([
      { habitId: read.id, date: "2026-12-14", added: 6, created: true },
      { habitId: azkar.id, date: "2026-12-14", added: null, created: false },
    ]);
    const readLogs = await h.logsOf(read.id);
    expect(readLogs).toHaveLength(1);
    expect(readLogs[0]).toMatchObject({ value: 6, status: "partial", via: "routine" });
    expect(await h.logsOf(azkar.id)).toHaveLength(1);

    // undo without reverting keeps the practice; undo with reverting removes only what the step added
    await r.undoStep(session.id, saved.steps[1]!.id, { revertHabit: true });
    expect(await h.logsOf(azkar.id)).toHaveLength(1); // not created by the routine → kept
    await r.undoStep(session.id, saved.steps[0]!.id, { revertHabit: true });
    expect(await h.logsOf(read.id)).toHaveLength(0);
  });

  it("a binary habit done earlier is never recorded twice; skipping a step leaves the habit alone", async () => {
    const { r, h } = await setup();
    const hb = await h.saveHabit({ name: "ماء", startDate: "2026-12-01" });
    const saved = await r.saveRoutine({ name: "x", steps: [{ title: "ماء", minutes: 1, ref: { type: "habit", id: hb.id } }, { title: "مشي", minutes: 1 }] });
    const one = await r.startSession(saved.id, { date: "2026-12-14" });
    await r.skipStep(one.session.id, saved.steps[0]!.id);
    expect(await h.logsOf(hb.id)).toHaveLength(0);
    await r.finish(one.session.id);
    await h.toggle(hb.id, "2026-12-15");
    const two = await r.startSession(saved.id, { date: "2026-12-15" });
    const s = await r.completeStep(two.session.id, saved.steps[0]!.id, { habit: "new" });
    expect(s.steps[0]!.habit).toMatchObject({ created: false });
    expect(await h.logsOf(hb.id)).toHaveLength(1);
  });
});

describe("tasks and time", () => {
  it("completes the original task only when confirmed; undo reopens only when asked", async () => {
    const { r, tasks } = await setup();
    const saved = await r.saveRoutine({ name: "بداية العمل", steps: [{ title: "التقرير", minutes: 30, ref: { type: "task", id: "t1" } }, { title: "مشروع", minutes: 30, ref: { type: "project", id: "p1" } }] });
    const { session } = await r.startSession(saved.id);
    await r.completeStep(session.id, saved.steps[0]!.id, { status: "partial" });
    expect(tasks.get("t1")!.status).toBe("todo"); // worked on it, not finished
    await r.undoStep(session.id, saved.steps[0]!.id);
    await r.completeStep(session.id, saved.steps[0]!.id, { taskDone: true });
    expect(tasks.get("t1")!.status).toBe("done");
    await r.completeStep(session.id, saved.steps[1]!.id); // a project step changes nothing in the project
    await r.undoStep(session.id, saved.steps[0]!.id);
    expect(tasks.get("t1")!.status).toBe("done");
    await r.completeStep(session.id, saved.steps[0]!.id, { taskDone: true });
    await r.undoStep(session.id, saved.steps[0]!.id, { reopenTask: true });
    expect(tasks.get("t1")!.status).toBe("done"); // the task was already done before this record → not reopened
  });

  it("one timer for the whole session (steps are parts of it, never extra entries)", async () => {
    const { r, timer } = await setup();
    const saved = await r.saveRoutine({ name: "التركيز", steps: [{ title: "أ", minutes: 25 }, { title: "استراحة", minutes: 5, kind: "break" }] });
    const { session } = await r.startSession(saved.id, { timer: true, now: at("09:00") });
    expect(session.entryId).toBe("e1");
    await r.completeStep(session.id, saved.steps[0]!.id, {}, at("09:25"));
    await r.pause(session.id, at("09:26"));
    await r.resume(session.id, at("09:30"));
    await r.completeStep(session.id, saved.steps[1]!.id, {}, at("09:36"));
    const fin = await r.finish(session.id, {}, at("09:36"));
    expect(timer.calls).toEqual(["start", "pause", "resume", "stop"]);
    expect(timer.entries).toHaveLength(1);
    expect(progress(fin)).toMatchObject({ actualMin: 32, breakMin: 7 });
    await expect(r.logTime(fin.id)).resolves.toMatchObject({ entryId: "e1" }); // already tracked → nothing added
    expect(timer.entries).toHaveLength(1);
    // another timer running: the session still starts, without a timer
    timer.running = true;
    const other = await r.startSession((await r.saveRoutine({ name: "ب", steps: [{ title: "x", minutes: 1 }] })).id, { timer: true });
    expect(other.timerError).toBeTruthy();
    expect(other.session.entryId).toBeNull();
  });
});

describe("templates, stats, reminders, backup", () => {
  it("a routine becomes a template without links or sessions; a copy and a template-based routine are independent", async () => {
    const { r, h } = await setup();
    const hb = await h.saveHabit({ name: "أذكار" });
    const saved = await r.saveRoutine({ name: "الصباح", steps: [{ title: "أذكار", minutes: 5, ref: { type: "habit", id: hb.id } }] });
    const t = await r.routineToTemplate(saved.id, "صباح متوازن");
    expect(t.steps[0]).not.toHaveProperty("ref");
    const copy = await r.copyRoutine(saved.id);
    expect(copy.name).toBe("الصباح (نسخة)");
    expect(copy.steps[0]!.ref).toEqual({ type: "habit", id: hb.id });
    expect(await r.listSessions()).toHaveLength(0);
  });

  it("stats count recorded sessions only; often-skipped steps; reminders; backup keeps sessions", async () => {
    const { r, kernel } = await setup();
    // a fixed start day: without it the routine starts on the day the test runs
    const saved = await r.saveRoutine({ name: "الصباح", startDate: "2026-12-01", reminder: { at: 330 }, steps: [{ title: "أ", minutes: 5 }, { title: "ب", minutes: 5, optional: true }] });
    for (const d of ["2026-12-14", "2026-12-15"]) {
      const { session } = await r.startSession(saved.id, { date: d, now: at("06:00", d) });
      await r.completeStep(session.id, saved.steps[0]!.id, {}, at("06:05", d));
      await r.skipStep(session.id, saved.steps[1]!.id, at("06:06", d));
      await r.finish(session.id, {}, at("06:06", d));
    }
    await r.skipDay(saved.id, "2026-12-16");
    const st = routineStats(await r.listSessions());
    expect(st).toMatchObject({ sessions: 2, requiredRate: 100, avgActual: 6, avgPlanned: 10 });
    expect(st.byStatus.skipped).toBe(1);
    expect(st.skippedSteps).toEqual([{ title: "ب", skipped: 2, of: 2 }]);
    expect(finishStatus(await r.getSession((await r.listSessions())[1]!.id))).toBe("completed");

    const list = await r.listRoutines();
    const sessions = await r.listSessions();
    expect(routineReminders(list, sessions, "2026-12-17").map((x) => x.group)).toEqual(["routine-start"]);
    expect(routineReminders(list, sessions, "2026-12-14").map((x) => x.group)).toEqual([]); // done that day

    const fresh = await setup();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect(await fresh.r.listSessions()).toHaveLength(3);
    expect((await fresh.r.getRoutine(saved.id))!.steps).toHaveLength(2);
  });
});
