import { createKernel, defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { calendarModule } from "./manifest";
import {
  conflictKeys,
  distribution,
  entryMinutes,
  expand,
  findConflicts,
  freeSlots,
  layoutDay,
  normalizeEvent,
  occursOn,
  planTemplate,
  plannedVsTracked,
  programDays,
  programOverlaps,
  weekOf,
} from "./schedule";
import { calendarReminders, createCalendarService, TimerConflictError } from "./service";
import { NO_REPEAT, type CalendarEvent, type Recurrence, type SeasonalProgram } from "./types";

const tasks = new Map<string, { title: string; dueDate?: string }>();
const planningStub = defineModule({
  id: "planning-stub",
  name: "tasks",
  version: "0",
  entities: () => [{ type: "task", label: "مهمة", icon: "tasks", get: async (id) => (tasks.has(id) ? { type: "task", id, title: tasks.get(id)!.title, icon: "tasks", path: "/tasks" } : undefined), search: async () => [] }],
});
const setup = async () => {
  const kernel = await createKernel({ modules: [calendarModule, planningStub], dbName: `cal-${Date.now()}-${Math.random()}` });
  return { kernel, s: createCalendarService(kernel.context("calendar")) };
};

const ev = (id: string, date: string, start: number | null, end: number | null, rule: Partial<Recurrence> = {}, extra: Partial<CalendarEvent> = {}): CalendarEvent =>
  normalizeEvent({ id, title: id, date, start, end, createdAt: "", updatedAt: "", deletedAt: null, kind: "event", rule: { ...NO_REPEAT, ...rule }, ...extra } as CalendarEvent);

/* ============================== recurrence ============================== */
describe("recurrence engine", () => {
  const r = (x: Partial<Recurrence>): Recurrence => ({ ...NO_REPEAT, ...x });
  it("daily, every N days, weekly on chosen days, every other week", () => {
    expect(occursOn(r({ freq: "daily", interval: 2 }), "2026-12-01", "2026-12-03")).toBe(true);
    expect(occursOn(r({ freq: "daily", interval: 2 }), "2026-12-01", "2026-12-04")).toBe(false);
    // Sun + Thu
    expect(occursOn(r({ freq: "weekly", days: [0, 4] }), "2026-12-01", "2026-12-10")).toBe(true);
    expect(occursOn(r({ freq: "weekly", days: [0, 4] }), "2026-12-01", "2026-12-09")).toBe(false);
    // every other week on Tuesday, starting Tue 1 Dec
    expect(occursOn(r({ freq: "weekly", interval: 2, days: [2] }), "2026-12-01", "2026-12-15")).toBe(true);
    expect(occursOn(r({ freq: "weekly", interval: 2, days: [2] }), "2026-12-01", "2026-12-08")).toBe(false);
  });
  it("monthly skips months without the day; yearly handles 29 February", () => {
    expect(occursOn(r({ freq: "monthly" }), "2026-01-31", "2026-02-28")).toBe(false);
    expect(occursOn(r({ freq: "monthly" }), "2026-01-31", "2026-03-31")).toBe(true);
    expect(occursOn(r({ freq: "monthly", interval: 3 }), "2026-01-15", "2026-04-15")).toBe(true);
    expect(occursOn(r({ freq: "yearly" }), "2024-02-29", "2027-02-28")).toBe(false);
    expect(occursOn(r({ freq: "yearly" }), "2024-02-29", "2028-02-29")).toBe(true);
  });
  it("ends on a date or after a number of times", () => {
    expect(occursOn(r({ freq: "daily", until: "2026-12-05" }), "2026-12-01", "2026-12-06")).toBe(false);
    expect(occursOn(r({ freq: "daily", count: 3 }), "2026-12-01", "2026-12-03")).toBe(true);
    expect(occursOn(r({ freq: "daily", count: 3 }), "2026-12-01", "2026-12-04")).toBe(false);
  });
  it("reads first-version rows (repeat/until) without rewriting them", () => {
    const old = normalizeEvent({ id: "o", title: "x", date: "2026-12-01", start: 600, end: 660, createdAt: "", updatedAt: "", deletedAt: null, kind: "block", repeat: { type: "weekly", days: [2] }, until: "2026-12-31" } as CalendarEvent);
    expect(old.rule).toMatchObject({ freq: "weekly", days: [2], until: "2026-12-31" });
    expect(old).toMatchObject({ category: "focus", flex: "flexible", ref: null, allowOverlap: false, source: { kind: "local" } });
    expect(normalizeEvent({ ...old, kind: "event", category: undefined, flex: undefined } as never)).toMatchObject({ category: "appointment", flex: "fixed" });
  });
});

describe("expansion", () => {
  it("applies exceptions: one occurrence moved, one cancelled, series intact", () => {
    const daily = ev("d", "2026-12-07", 480, 510, { freq: "daily", until: "2026-12-10" });
    const exs = [
      { id: "x1", eventId: "d", date: "2026-12-08", cancelled: true, patch: null, status: null, doneRefs: [], createdAt: "", updatedAt: "", deletedAt: null },
      { id: "x2", eventId: "d", date: "2026-12-09", cancelled: false, patch: { start: 600, end: 630, title: "متأخر" }, status: null, doneRefs: [], createdAt: "", updatedAt: "", deletedAt: null },
      { id: "x3", eventId: "d", date: "2026-12-10", cancelled: false, patch: { date: "2026-12-20" }, status: null, doneRefs: [], createdAt: "", updatedAt: "", deletedAt: null },
    ];
    const got = expand([daily], exs, "2026-12-07", "2026-12-12").map((o) => `${o.date}@${o.start}:${o.title}`);
    expect(got).toEqual(["2026-12-07@480:d", "2026-12-09@600:متأخر"]);
    // the moved one shows on its new day, still keyed by its original day
    const moved = expand([daily], exs, "2026-12-19", "2026-12-21");
    expect(moved.map((o) => [o.date, o.origin])).toEqual([["2026-12-20", "2026-12-10"]]);
  });

  it("handles huge ranges quickly (the Today page asks from 0000-01-01)", () => {
    const t0 = Date.now();
    const got = expand([ev("w", "2026-12-01", 600, 660, { freq: "weekly", days: [2] })], [], "0000-01-01", "2026-12-31");
    expect(got.length).toBe(5);
    expect(Date.now() - t0).toBeLessThan(200);
  });

  it("splits activities that run past midnight", () => {
    const late = ev("late", "2026-12-12", 23 * 60, 25 * 60);
    const got = expand([late], [], "2026-12-12", "2026-12-13");
    expect(got.map((o) => [o.date, o.start, o.end, o.continued])).toEqual([["2026-12-12", 1380, 1500, false], ["2026-12-13", 0, 60, true]]);
    // asking only for the next day still shows the tail
    expect(expand([late], [], "2026-12-13", "2026-12-13")).toHaveLength(1);
  });

  it("lays out overlaps side by side", () => {
    const occ = expand([ev("a", "d1".replace("d1", "2026-12-01"), 600, 720), ev("b", "2026-12-01", 660, 690), ev("c", "2026-12-01", 700, 760)], [], "2026-12-01", "2026-12-01");
    const l = layoutDay(occ);
    expect([...l.values()].map((x) => x.lanes)).toEqual([2, 2, 2]);
  });
});

/* =============================== conflicts =============================== */
describe("conflicts", () => {
  const day = "2026-12-14";
  const occ = expand([
    ev("meeting", day, 600, 660, {}, { flex: "fixed" }),
    ev("study", day, 720, 780, {}, { kind: "block", flex: "flexible" }),
    ev("free", day, 900, 1020, {}, { kind: "block", flex: "open" }),
    ev("call", day, 840, 860, {}, { allowOverlap: true }),
  ], [], day, day);

  it("finds fixed and flexible overlaps, missing buffer, capacity, deadline and sleep", () => {
    const c = findConflicts(occ, { date: day, start: 630, end: 700, flex: "flexible" }, { buffer: 30, capacity: 90, dueDate: "2026-12-13", sleep: { from: 1380, to: 360 } });
    expect(c.map((x) => x.kind).sort()).toEqual(["buffer", "capacity", "deadline", "fixed"]);
    expect(findConflicts(occ, { date: day, start: 730, end: 760, flex: "flexible" }).map((x) => x.kind)).toEqual(["overlap"]);
    expect(findConflicts(occ, { date: day, start: 60, end: 120, flex: "flexible" }, { sleep: { from: 1380, to: 360 } }).map((x) => x.kind)).toEqual(["sleep"]);
  });
  it("ignores open time, allowed overlaps and the item being moved", () => {
    expect(findConflicts(occ, { date: day, start: 950, end: 1000, flex: "flexible" })).toEqual([]); // open time
    expect(findConflicts(occ, { date: day, start: 845, end: 850, flex: "flexible" })).toEqual([]); // allowed overlap
    expect(findConflicts(occ, { key: occ.find((o) => o.event.id === "study")!.key, date: day, start: 725, end: 790, flex: "flexible" })).toEqual([]);
    expect([...conflictKeys(occ)]).toEqual([]);
  });
  it("detects overlaps across midnight", () => {
    const night = expand([ev("n", "2026-12-14", 1380, 1500)], [], "2026-12-14", "2026-12-15");
    expect(findConflicts(night, { date: "2026-12-15", start: 30, end: 90, flex: "flexible" }).map((x) => x.kind)).toEqual(["fixed"]); // an event is a fixed commitment
  });
  it("computes free slots between commitments", () => {
    expect(freeSlots(occ, day, 480, 1200, 30)).toEqual([{ start: 480, end: 600 }, { start: 660, end: 720 }, { start: 780, end: 840 }, { start: 860, end: 1200 }]);
  });
});

/* ================================ templates =============================== */
describe("templates and programs (pure)", () => {
  const tpl = { id: "t", blocks: [{ id: "b1", weekday: 6, start: 480, end: 600, title: "عمل", kind: "block" as const, category: "work" as const, flex: "flexible" as const, ref: null, areaId: null, notes: "" }] };
  it("plans blocks for chosen days and never twice", () => {
    const days = weekOf("2026-12-14", 6);
    const first = planTemplate(tpl, days, new Set());
    expect(first.map((d) => d.date)).toEqual(["2026-12-12"]);
    expect(planTemplate(tpl, days, new Set(first.map((d) => d.key)))).toEqual([]);
  });
  const prog = (id: string, start: string, end: string, rank = 0, exceptions: { date: string; note: string }[] = []): SeasonalProgram => ({ id, name: id, periodId: null, start, end, templateId: "t", priorities: [], exceptions, rank, returnTemplateId: null, notes: "", archivedAt: null, createdAt: "", updatedAt: "", deletedAt: null });
  it("reports overlapping programs and lets the higher rank lead", () => {
    const ramadan = prog("ramadan", "2027-02-08", "2027-03-09", 2, [{ date: "2027-02-10", note: "سفر" }]);
    const term = prog("term", "2027-01-15", "2027-02-15", 1);
    expect(programOverlaps([ramadan, term])).toEqual([{ a: "ramadan", b: "term", from: "2027-02-08", to: "2027-02-15" }]);
    const termDays = programDays(term, [ramadan, term]);
    expect(termDays.includes("2027-02-09")).toBe(false); // Ramadan leads
    expect(termDays.includes("2027-02-10")).toBe(true); // Ramadan's exception day goes back to the term
    expect(programDays(ramadan, [ramadan, term]).includes("2027-02-10")).toBe(false);
  });
});

/* ================================ service ================================ */
describe("calendar service", () => {
  it("creates a standalone event and validates times (overnight allowed)", async () => {
    const { s } = await setup();
    const e = await s.save({ title: " اجتماع ", date: "2026-12-14", start: 600, end: 660 });
    expect(e).toMatchObject({ title: "اجتماع", kind: "event", flex: "fixed", category: "appointment" });
    const night = await s.save({ title: "سهر", date: "2026-12-14", start: 23 * 60, end: 60 });
    expect(night.end).toBe(25 * 60);
    await expect(s.save({ title: "x", date: "2026-13-01", start: 0, end: 10 })).rejects.toThrow();
  });

  it("schedules an existing task in several blocks without copying it", async () => {
    const { s, kernel } = await setup();
    tasks.set("t1", { title: "كتابة التقرير" });
    await s.schedule({ type: "task", id: "t1" }, "كتابة التقرير", "2026-12-14", 540, 600);
    await s.schedule({ type: "task", id: "t1" }, "كتابة التقرير", "2026-12-16", 540, 630);
    const blocks = await s.blocksFor({ type: "task", id: "t1" });
    expect(blocks).toHaveLength(2);
    expect(blocks.every((b) => b.ref?.id === "t1" && b.kind === "block" && b.category === "task")).toBe(true);
    // the task itself lives only in the tasks module
    expect(await kernel.db.table("calendar_events").count()).toBe(2);
    // a block that ends is not a completed task: status stays "planned" until the person says
    const { occ } = await s.load("2026-12-14", "2026-12-14");
    expect(occ[0]!.status).toBe("planned");
    await s.setStatus({ ...occ[0]!, eventId: occ[0]!.event.id }, "done", [{ type: "task", id: "t1" }]);
    const again = await s.load("2026-12-14", "2026-12-14");
    expect(again.occ[0]).toMatchObject({ status: "done" });
    expect(again.occ[0]!.exception?.doneRefs).toEqual([{ type: "task", id: "t1" }]);
  });

  it("edits one occurrence, this-and-following, or the series — done history stays", async () => {
    const { s } = await setup();
    const daily = await s.save({ title: "قراءة", date: "2026-12-01", start: 1200, end: 1230, kind: "block", rule: { ...NO_REPEAT, freq: "daily" } });
    const day = async (d: string) => (await s.load(d, d)).occ[0]!;
    const first = await day("2026-12-01");
    await s.setStatus({ ...first, eventId: daily.id }, "done");
    await s.editOccurrence({ eventId: daily.id, origin: "2026-12-03" }, { start: 1260, end: 1290 }, "this");
    expect((await day("2026-12-03")).start).toBe(1260);
    expect((await day("2026-12-04")).start).toBe(1200);
    await s.editOccurrence({ eventId: daily.id, origin: "2026-12-10" }, { start: 360, end: 390 }, "following");
    expect((await day("2026-12-09")).start).toBe(1200);
    expect((await day("2026-12-12")).start).toBe(360);
    await s.editOccurrence({ eventId: daily.id, origin: "2026-12-05" }, { title: "مطالعة", start: 1140, end: 1170 }, "all");
    expect(await day("2026-12-05")).toMatchObject({ title: "مطالعة", start: 1140 });
    // the done occurrence kept its time and status
    expect(await day("2026-12-01")).toMatchObject({ status: "done", start: 1200 });
    // cancel one, rule kept
    await s.cancelOccurrence({ eventId: daily.id, origin: "2026-12-06" });
    expect((await s.load("2026-12-06", "2026-12-06")).occ).toHaveLength(0);
    expect((await s.load("2026-12-07", "2026-12-07")).occ).toHaveLength(1);
  });

  it("reschedules an unfinished occurrence without touching the original series", async () => {
    const { s } = await setup();
    const wk = await s.save({ title: "رياضة", date: "2026-12-12", start: 1080, end: 1140, kind: "block", rule: { ...NO_REPEAT, freq: "weekly", days: [6] } });
    const o = (await s.load("2026-12-12", "2026-12-12")).occ[0]!;
    await s.reschedule(o, "2026-12-13", 1080, 1140);
    const after = (await s.load("2026-12-12", "2026-12-13")).occ;
    expect(after.map((x) => [x.date, x.status])).toEqual([["2026-12-12", "moved"], ["2026-12-13", "planned"]]);
    expect((await s.load("2026-12-19", "2026-12-19")).occ[0]!.event.id).toBe(wk.id);
  });

  it("applies a template to a week, never twice, and edits of the week don't touch the template", async () => {
    const { s } = await setup();
    const t = await s.saveTemplate({ name: "الأسبوع العادي", blocks: [
      { weekday: 6, start: 480, end: 720, title: "عمل عميق", kind: "block", category: "focus", flex: "flexible", ref: null, areaId: null, notes: "" },
      { weekday: 0, start: 1200, end: 1260, title: "وقت العائلة", kind: "block", category: "family", flex: "fixed", ref: null, areaId: null, notes: "" },
    ] });
    await s.save({ title: "طبيب", date: "2026-12-12", start: 540, end: 600 });
    const week = weekOf("2026-12-14", 6);
    const preview = await s.previewTemplate(t.id, week);
    expect(preview.drafts).toHaveLength(2);
    expect(preview.skippedExisting).toBe(0);
    expect([...preview.conflicts.values()].flat().map((c) => c.kind)).toEqual(["fixed"]); // the doctor (fixed) vs deep work
    const created = await s.applyTemplate(t.id, week);
    expect(created).toHaveLength(2);
    expect(await s.applyTemplate(t.id, week)).toHaveLength(0); // no duplicates
    expect((await s.previewTemplate(t.id, week)).skippedExisting).toBe(2);
    // change the week: delete one generated block → re-apply does not bring it back
    await s.remove(created[0]!.id);
    expect(await s.applyTemplate(t.id, week)).toHaveLength(0);
    // editing the applied block leaves the template as it was
    await s.save({ ...created[1]!, id: created[1]!.id, start: 1230, end: 1290 });
    expect((await s.templates.get(t.id))!.blocks.find((b) => b.weekday === 0)!.start).toBe(1200);
    // save the week as a new template
    const copy = await s.templateFromDays("أسبوع معدل", week);
    expect(copy.blocks.map((b) => b.title).sort()).toEqual(["طبيب", "وقت العائلة"]);
    const dup = await s.copyTemplate(t.id);
    expect(dup.name).toBe("الأسبوع العادي (نسخة)");
    await s.archiveTemplate(t.id);
    expect((await s.listTemplates()).map((x) => x.name)).not.toContain("الأسبوع العادي");
  });

  it("applies a seasonal program on its days only, respecting exceptions and rank", async () => {
    const { s } = await setup();
    const t = await s.saveTemplate({ name: "رمضان", blocks: [0, 1, 2, 3, 4, 5, 6].map((wd) => ({ weekday: wd, start: 240, end: 300, title: "سحور وقرآن", kind: "block" as const, category: "personal" as const, flex: "fixed" as const, ref: null, areaId: null, notes: "" })) });
    const p = await s.saveProgram({ name: "برنامج رمضان", periodId: "season-1", start: "2027-02-08", end: "2027-02-14", templateId: t.id, exceptions: [{ date: "2027-02-10", note: "سفر" }], rank: 1 });
    const created = await s.applyProgram(p.id);
    expect(created.map((e) => e.date)).toEqual(["2027-02-08", "2027-02-09", "2027-02-11", "2027-02-12", "2027-02-13", "2027-02-14"]);
    expect(created.every((e) => e.programId === p.id && e.source.kind === "program")).toBe(true);
    expect(await s.applyProgram(p.id)).toHaveLength(0);
    await expect(s.saveProgram({ name: "x", start: "2027-03-01", end: "2027-02-01" })).rejects.toThrow();
  });

  it("time tracking: timer with pause/resume, conflict, manual entry, survives reload", async () => {
    const { s, kernel } = await setup();
    const t0 = new Date("2026-12-14T08:00:00");
    const run = await s.startTimer({ title: "كتابة", ref: { type: "task", id: "t1" }, category: "work" }, { now: t0 });
    await s.pauseTimer(run.id, new Date("2026-12-14T08:30:00"));
    await s.resumeTimer(run.id, new Date("2026-12-14T09:00:00"));
    await expect(s.startTimer({ title: "آخر" }, { now: new Date("2026-12-14T09:10:00") })).rejects.toBeInstanceOf(TimerConflictError);
    // "reload": a fresh service on the same database still sees the running timer
    const again = createCalendarService(kernel.context("calendar"));
    expect((await again.activeTimer())!.id).toBe(run.id);
    const stopped = await again.stopTimer(run.id, new Date("2026-12-14T09:15:00"));
    expect(entryMinutes(stopped!)).toBe(45);
    const manual = await s.addEntry({ title: "قراءة", date: "2026-12-14", start: 1260, end: 1320, category: "learning" });
    expect(entryMinutes(manual)).toBe(60);
    // a new timer may start once the other stopped
    const other = await s.startTimer({ title: "استراحة" }, { now: new Date("2026-12-14T10:00:00") });
    await s.startTimer({ title: "اجتماع" }, { now: new Date("2026-12-14T10:20:00"), stopOthers: true });
    expect(entryMinutes((await s.entries.get(other.id))!)).toBe(20);
  });

  it("planned vs tracked; each minute counted once in a distribution", async () => {
    const { s } = await setup();
    await s.save({ title: "عمل", date: "2026-12-14", start: 480, end: 600, kind: "block", category: "work", areaId: "work" });
    await s.save({ title: "راحة", date: "2026-12-14", start: 600, end: 660, kind: "block", category: "rest" });
    await s.addEntry({ title: "عمل", date: "2026-12-14", start: 480, end: 570, category: "work", areaId: "work", ref: { type: "project", id: "p" } });
    const { occ } = await s.load("2026-12-14", "2026-12-14");
    const entries = await s.listEntries("2026-12-14", "2026-12-14");
    // rest is not counted as planned work
    expect(plannedVsTracked(occ, entries, ["2026-12-14"])).toEqual([{ date: "2026-12-14", planned: 120, tracked: 90 }]);
    const byArea = distribution(entries, (e) => e.areaId ?? "");
    const byCategory = distribution(entries, (e) => e.category);
    expect([...byArea.values()].reduce((a, b) => a + b, 0)).toBe(90);
    expect([...byCategory.values()].reduce((a, b) => a + b, 0)).toBe(90);
  });

  it("reminders for events, block starts and weekly planning", async () => {
    const rows = [ev("a", "2026-12-18", 600, 660), ev("b", "2026-12-18", 700, 760, {}, { kind: "block", flex: "flexible" }), ev("o", "2026-12-18", 800, 900, {}, { kind: "block", flex: "open" })];
    const out = calendarReminders("2026-12-18", rows, { cityId: "algiers", showPrayers: false, weekStart: 6, planningReminder: { weekday: 5, at: 20 * 60 } });
    expect(out.map((r) => r.group)).toEqual(["events", "blocks", "planning"]);
  });

  it("survives a backup round trip", async () => {
    const { s, kernel } = await setup();
    const t = await s.saveTemplate({ name: "ق", blocks: [{ weekday: 1, start: 60, end: 120, title: "x", kind: "block", category: "work", flex: "flexible", ref: null, areaId: null, notes: "" }] });
    const e = await s.save({ title: "y", date: "2026-12-01", start: 60, end: 120, rule: { ...NO_REPEAT, freq: "daily" } });
    await s.cancelOccurrence({ eventId: e.id, origin: "2026-12-02" });
    await s.addEntry({ title: "z", date: "2026-12-01", start: 0, end: 30 });
    await s.saveWeek("2026-12-12", { priorities: ["أ"] });
    const fresh = await setup();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect((await fresh.s.templates.get(t.id))!.name).toBe("ق");
    expect((await fresh.s.load("2026-12-02", "2026-12-02")).occ).toHaveLength(0);
    expect(await fresh.s.listEntries("2026-12-01", "2026-12-01")).toHaveLength(1);
    expect((await fresh.s.getWeek("2026-12-12"))!.priorities).toEqual(["أ"]);
  });
});
