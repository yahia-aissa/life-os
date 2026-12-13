import { localDate, uuidv7, type ModuleContext } from "@life-os/kernel";
import { outcome, targetOn } from "./engine";
import { availableSteps, finishStatus, newExecution, normalizeRoutine, normalizeSession, normalizeStep, stepsFor, type FullRoutine, type FullSession } from "./routine";
import { createHabitsService, isDay, validSchedule } from "./service";
import type { Routine, RoutineRun, RoutineStatus, RoutineStep, RoutineTemplate, RoutineVariant, StepExecution } from "./types";

export type RoutineInput = Partial<Omit<Routine, "id" | "createdAt" | "updatedAt" | "deletedAt" | "steps" | "order">> & {
  id?: string;
  name: string;
  steps: Array<Omit<RoutineStep, "id"> & { id?: string }>;
};

export interface CompleteInput {
  status?: "done" | "partial";
  /** quantity / minutes for a habit step (its own unit) */
  value?: number | null;
  note?: string;
  /** habit step: record a new practice, use the one already recorded today, or record nothing */
  habit?: "new" | "existing" | "none";
  /** task step: the person confirms the original task is finished */
  taskDone?: boolean;
}

const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
const ms = (a: string, b: Date) => Math.max(0, b.getTime() - new Date(a).getTime());

/** One write at a time per session: a double tap never records twice. */
const locks = new Map<string, Promise<unknown>>();
function serial<T>(key: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  locks.set(key, next);
  void next.finally(() => { if (locks.get(key) === next) locks.delete(key); }).catch(() => undefined);
  return next;
}

/**
 * Routines and their sessions (ADR-0013). Habit practices go through the
 * habits service's `log` (one record per habit and day); tasks and time go
 * through the tasks and calendar modules' public tools — never copied here.
 */
export function createRoutineService(ctx: ModuleContext, habits = createHabitsService(ctx)) {
  const routines = ctx.repository<Routine>("routines", "routine");
  const runs = ctx.repository<RoutineRun>("runs", "routine-run");
  const rtemplates = ctx.repository<RoutineTemplate>("routine_templates", "routine-template");

  const tool = async <T>(name: string, input: unknown): Promise<T> => ctx.runTool<T>(name, input);

  const listRoutines = async (opts: { includeArchived?: boolean } = {}) =>
    (await routines.list()).map(normalizeRoutine).filter((r) => opts.includeArchived || r.status !== "archived").sort((a, b) => a.order - b.order);
  const getRoutine = async (id: string) => {
    const r = await routines.get(id);
    return r && !r.deletedAt ? normalizeRoutine(r) : undefined;
  };
  const mustRoutine = async (id: string) => {
    const r = await getRoutine(id);
    if (!r) throw new Error("الروتين غير موجود");
    return r;
  };
  /** Sessions read with their routine (also archived or deleted ones: history stays). */
  const getSession = async (id: string): Promise<FullSession> => {
    const run = await runs.get(id);
    if (!run || run.deletedAt) throw new Error("الجلسة غير موجودة");
    const r = await routines.get(run.routineId);
    return normalizeSession(run, r ? normalizeRoutine(r) : undefined);
  };
  const save = (s: FullSession, patch: Partial<RoutineRun>) => runs.update(s.id, patch).then((row) => normalizeSession(row));
  const note = (r: FullRoutine, kind: NonNullable<Routine["history"]>[number]["kind"], text: string) => [...r.history, { date: localDate(), kind, note: text }];

  /** Banks the current step's running time (before switching, pausing or finishing). */
  const bank = (s: FullSession, now: Date): StepExecution[] =>
    s.steps.map((e) => (e.since ? { ...e, activeMs: e.activeMs + ms(e.since, now), since: null } : e));
  const focus = (steps: StepExecution[], id: string | null, now: Date, paused: boolean): StepExecution[] =>
    steps.map((e) => (e.stepId === id && !paused && (e.status === "pending" || e.status === "active") ? { ...e, status: "active", since: now.toISOString() } : e));
  /** After a change, the next step to show (by the flow), its clock started. */
  const advance = (s: FullSession, steps: StepExecution[], now: Date): Pick<RoutineRun, "steps" | "current"> => {
    const view = { ...s, steps } as FullSession;
    const keep = s.current && steps.find((e) => e.stepId === s.current && (e.status === "pending" || e.status === "active")) ? s.current : null;
    const next = keep ?? availableSteps(view)[0] ?? null;
    const paused = !!s.pausedAt || !!s.endedAt;
    return { current: next, steps: focus(steps.map((e) => (e.status === "active" && e.stepId !== next ? { ...e, status: "pending" } : e)), next, now, paused) };
  };

  const service = {
    routines, runs, rtemplates,
    listRoutines, getRoutine, getSession,

    /* ------------------------------ definitions ----------------------------- */
    async saveRoutine(input: RoutineInput): Promise<FullRoutine> {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم الروتين");
      if (input.startDate && !isDay(input.startDate)) throw new Error("تاريخ البداية غير صالح");
      if (input.endDate && (!isDay(input.endDate) || (input.startDate && input.endDate < input.startDate))) throw new Error("تاريخ النهاية قبل البداية");
      if (input.preferredAt != null && (input.preferredAt < 0 || input.preferredAt >= 1440)) throw new Error("الوقت المفضل غير صالح");
      const steps = input.steps.map((s) => {
        const title = s.title.trim();
        if (!title) throw new Error("لكل خطوة اسم");
        if (!(s.minutes >= 0 && s.minutes <= 600)) throw new Error(`مدة «${title}» بين 0 و600 دقيقة`);
        return normalizeStep({ ...s, title, id: s.id ?? uuidv7(), habitId: undefined });
      });
      const schedule = input.schedule ? (input.schedule.kind === "manual" ? input.schedule : validSchedule(input.schedule)) : undefined;
      const ids = new Set(steps.map((s) => s.id));
      const variants = input.variants?.map((v) => ({ ...v, stepIds: v.stepIds.filter((id) => ids.has(id)) }));
      const { id, steps: _s, ...rest } = input;
      const data: Partial<Routine> = { ...rest, name, steps, ...(schedule ? { schedule } : {}), ...(variants ? { variants } : {}) };
      if (input.status) data.archivedAt = input.status === "archived" ? new Date().toISOString() : null;
      if (id) {
        const before = await mustRoutine(id);
        const changed = JSON.stringify(before.steps.map((s) => [s.id, s.title, s.minutes, s.ref?.id ?? null])) !== JSON.stringify(steps.map((s) => [s.id, s.title, s.minutes, s.ref?.id ?? null]));
        const history = changed ? note(before, "steps", `${steps.length} خطوات`) : before.history;
        await routines.update(id, { ...data, history: JSON.stringify(before.schedule) !== JSON.stringify(schedule ?? before.schedule) ? [...history, { date: localDate(), kind: "schedule", note: "تغيير الجدولة" }] : history });
        return mustRoutine(id);
      }
      const row = await routines.create({ timeOfDay: "morning", status: "active", flow: "sequential", startDate: localDate(), ...data, steps, order: await routines.table.count(), history: [{ date: localDate(), kind: "created", note: "" }] } as Omit<Routine, keyof import("@life-os/kernel").BaseEntity>);
      return normalizeRoutine(row);
    },
    async copyRoutine(id: string) {
      const r = await mustRoutine(id);
      const { id: _i, createdAt: _c, updatedAt: _u, deletedAt: _d, history: _h, order: _o, ...rest } = r;
      return service.saveRoutine({ ...rest, name: `${r.name} (نسخة)`, favorite: false });
    },
    async reorderRoutines(ids: string[]) {
      await Promise.all(ids.map((id, order) => routines.update(id, { order })));
    },
    async setRoutineStatus(id: string, status: RoutineStatus) {
      const r = await mustRoutine(id);
      await routines.update(id, { status, archivedAt: status === "archived" ? new Date().toISOString() : null, history: note(r, "status", status) });
      return mustRoutine(id);
    },
    toggleFavorite: async (id: string) => routines.update(id, { favorite: !(await mustRoutine(id)).favorite }),
    /** Soft delete; its sessions stay in the history. */
    removeRoutine: (id: string) => routines.remove(id),
    restoreRoutine: (id: string) => routines.restore(id),

    async saveVariant(routineId: string, v: Omit<RoutineVariant, "id"> & { id?: string }) {
      const r = await mustRoutine(routineId);
      if (!v.name.trim()) throw new Error("اكتب اسم النسخة");
      if (!v.stepIds.length) throw new Error("اختر خطوة واحدة على الأقل");
      if ((v.from && !isDay(v.from)) || (v.to && !isDay(v.to)) || (v.from && v.to && v.to < v.from)) throw new Error("تواريخ النسخة غير صالحة");
      const row: RoutineVariant = { ...v, name: v.name.trim(), id: v.id ?? uuidv7(), stepIds: v.stepIds.filter((id) => r.steps.some((s) => s.id === id)) };
      await routines.update(routineId, { variants: [...r.variants.filter((x) => x.id !== row.id), row] });
      return mustRoutine(routineId);
    },
    async removeVariant(routineId: string, variantId: string) {
      const r = await mustRoutine(routineId);
      await routines.update(routineId, { variants: r.variants.filter((x) => x.id !== variantId) });
      return mustRoutine(routineId);
    },
    async decide(routineId: string, decision: string) {
      const r = await mustRoutine(routineId);
      await routines.update(routineId, { history: note(r, "review", decision.trim().slice(0, 500)) });
    },

    /* -------------------------------- sessions ------------------------------- */
    async listSessions(filter?: (r: RoutineRun) => boolean): Promise<FullSession[]> {
      const [rows, defs] = await Promise.all([runs.list(filter), routines.table.toArray()]);
      const byId = new Map(defs.map((r) => [r.id, normalizeRoutine(r)]));
      return rows.map((r) => normalizeSession(r, byId.get(r.routineId))).sort((a, b) => b.date.localeCompare(a.date) || (b.startedAt ?? "").localeCompare(a.startedAt ?? ""));
    },
    /** The open (running or paused) session of a routine, if any. */
    async openSession(routineId: string) {
      return (await service.listSessions((r) => r.routineId === routineId && (r.status === "running" || r.status === "paused")))[0];
    },

    /**
     * Starts a session (or returns the one already open: never two at once).
     * The steps are copied as they are now. With `timer`, the calendar's one
     * timer tracks the session — the only time record; steps are parts of it.
     */
    async startSession(routineId: string, opts: { date?: string; variantId?: string | null; timer?: boolean; now?: Date } = {}): Promise<{ session: FullSession; timerError?: string }> {
      return serial(`start:${routineId}`, async () => {
        const open = await service.openSession(routineId);
        if (open) return { session: open };
        const r = await mustRoutine(routineId);
        const now = opts.now ?? new Date();
        const variant = opts.variantId ? r.variants.find((v) => v.id === opts.variantId) ?? null : null;
        const steps = stepsFor(r, variant);
        if (!steps.length) throw new Error("أضف خطوة واحدة على الأقل");
        const base = { routineId, date: opts.date ?? localDate(now), done: [], status: "running" as const, variantId: variant?.id ?? null, snapshot: { name: r.name, flow: r.flow, variant: variant?.name ?? null, steps }, steps: steps.map((s) => newExecution(s.id)), current: null, startedAt: now.toISOString(), endedAt: null, pausedAt: null, pausedMs: 0, entryId: null, note: "" };
        const first = advance({ ...base } as unknown as FullSession, base.steps, now);
        let row = normalizeSession(await runs.create({ ...base, ...first }));
        let timerError: string | undefined;
        if (opts.timer) {
          try {
            const entry = await tool<{ id: string }>("calendar_start_timer", { title: r.name, refType: "routine", refId: r.id, category: "routine" });
            row = await save(row, { entryId: entry.id });
          } catch (e) {
            timerError = e instanceof Error ? e.message : "تعذّر تشغيل المؤقت";
          }
        }
        return { session: row, timerError };
      });
    },

    /** Shows a step (sequential: any step can be revisited; nothing is recorded by looking). */
    goTo(sessionId: string, stepId: string, now = new Date()) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        const steps = bank(s, now).map((e) => (e.status === "active" ? { ...e, status: "pending" as const } : e));
        return save(s, { current: stepId, steps: focus(steps, stepId, now, !!s.pausedAt || !!s.endedAt) });
      });
    },

    /**
     * Records a step. A habit step records the practice through the habit's own
     * log — once a day, the criterion checked — or uses the practice already there.
     * A task step completes the original task only when the person confirms it.
     */
    completeStep(sessionId: string, stepId: string, input: CompleteInput = {}, now = new Date()) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        const step = s.snapshot.steps.find((x) => x.id === stepId);
        if (!step) throw new Error("الخطوة غير موجودة");
        const cur = s.steps.find((e) => e.stepId === stepId) ?? newExecution(stepId);
        if (cur.status === "done" || cur.status === "partial") return s; // already recorded: a repeated tap changes nothing
        const status = input.status ?? "done";
        let habit: StepExecution["habit"] = null;
        let task: StepExecution["task"] = null;
        if (step.ref?.type === "habit" && input.habit !== "none") habit = await service.recordHabit(step.ref.id, s.date, status, input);
        if (step.ref?.type === "task" && input.taskDone) task = await service.finishTask(step.ref.id);
        const steps = bank(s, now).map((e) => (e.stepId === stepId ? { ...cur, ...e, status, doneAt: now.toISOString(), value: input.value ?? null, note: input.note ?? "", habit, task } : e));
        if (!steps.some((e) => e.stepId === stepId)) steps.push({ ...cur, status, doneAt: now.toISOString(), value: input.value ?? null, habit, task });
        const next = advance({ ...s, current: s.current === stepId ? null : s.current }, steps, now);
        const row = await save(s, s.endedAt ? { steps, status: finishStatus({ ...s, steps } as FullSession) } : next);
        return row;
      });
    },

    /** Skipping never touches the habit or the task: they may happen at another time. */
    skipStep(sessionId: string, stepId: string, now = new Date()) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        const step = s.snapshot.steps.find((x) => x.id === stepId);
        if (!step) throw new Error("الخطوة غير موجودة");
        if (step.skippable === false) throw new Error("هذه الخطوة غير قابلة للتخطي؛ يمكنك إنهاء الجلسة");
        const steps = bank(s, now).map((e) => (e.stepId === stepId ? { ...e, status: "skipped" as const, doneAt: now.toISOString() } : e));
        const next = advance({ ...s, current: s.current === stepId ? null : s.current }, steps, now);
        return save(s, s.endedAt ? { steps, status: finishStatus({ ...s, steps } as FullSession) } : next);
      });
    },

    /**
     * Undoes a step's record. The habit practice is removed only when this step
     * created it and the person agrees; a task is reopened only when asked.
     */
    undoStep(sessionId: string, stepId: string, opts: { revertHabit?: boolean; reopenTask?: boolean } = {}, now = new Date()) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        const e = s.steps.find((x) => x.stepId === stepId);
        if (!e || e.status === "pending" || e.status === "active") return s;
        if (opts.revertHabit && e.habit) await service.revertHabit(e.habit);
        if (opts.reopenTask && e.task?.changed) await tool("planning_set_done", { taskId: e.task.taskId, done: false }).catch(() => undefined);
        const steps = bank(s, now).map((x) => (x.stepId === stepId ? { ...newExecution(stepId), activeMs: x.activeMs } : x));
        if (s.endedAt) return save(s, { steps, status: finishStatus({ ...s, steps } as FullSession) });
        return save(s, { current: stepId, steps: focus(steps.map((x) => (x.status === "active" ? { ...x, status: "pending" as const } : x)), stepId, now, !!s.pausedAt) });
      });
    },

    pause(sessionId: string, now = new Date()) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        if (s.status !== "running") return s;
        if (s.entryId) await tool("calendar_pause_timer", { entryId: s.entryId }).catch(() => undefined);
        return save(s, { status: "paused", pausedAt: now.toISOString(), steps: bank(s, now) });
      });
    },
    resume(sessionId: string, now = new Date()) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        if (s.status !== "paused" || !s.pausedAt) return s;
        if (s.entryId) await tool("calendar_resume_timer", { entryId: s.entryId }).catch(() => undefined);
        const paused = { ...s, pausedAt: null, status: "running" as const };
        return save(s, { status: "running", pausedAt: null, pausedMs: s.pausedMs + ms(s.pausedAt, now), steps: focus(s.steps, s.current, now, false), current: s.current ?? advance(paused, s.steps, now).current });
      });
    },

    /** Closes the session: completed, partly completed or ended early — never "failed". */
    finish(sessionId: string, opts: { note?: string } = {}, now = new Date()) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        if (s.endedAt) return s;
        const pausedMs = s.pausedAt ? s.pausedMs + ms(s.pausedAt, now) : s.pausedMs;
        const steps = bank(s, now).map((e) => (e.status === "active" ? { ...e, status: "pending" as const } : e));
        const status = finishStatus({ ...s, steps } as FullSession);
        if (s.entryId) await tool("calendar_stop_timer", { entryId: s.entryId }).catch(() => undefined);
        const row = await save(s, { status, steps, current: null, endedAt: now.toISOString(), pausedAt: null, pausedMs, note: opts.note ?? s.note });
        await ctx.events.emit("habits.session.finished", { routineId: s.routineId, sessionId: s.id, date: s.date, status });
        if (status === "completed") await ctx.events.emit("habits.routine.completed", { routineId: s.routineId, name: s.snapshot.name, date: s.date });
        return row;
      });
    },

    /** "Not today": a skipped session (a choice, not a failure). */
    async skipDay(routineId: string, date: string) {
      const r = await mustRoutine(routineId);
      const existing = (await runs.list((x) => x.routineId === routineId && x.date === date))[0];
      if (existing) return normalizeSession(existing, r);
      const steps = r.steps.map((x) => stepsFor({ steps: [x] })[0]!);
      return normalizeSession(await runs.create({ routineId, date, done: [], status: "skipped", variantId: null, snapshot: { name: r.name, flow: r.flow, variant: null, steps }, steps: steps.map((x) => newExecution(x.id)), current: null, startedAt: null, endedAt: null, pausedAt: null, pausedMs: 0, entryId: null, note: "" }));
    },
    saveNote: (sessionId: string, text: string) => runs.update(sessionId, { note: text.slice(0, 2000) }),
    /** Removes a session from the history (soft). Habit practices and tasks keep their own records. */
    removeSession: (id: string) => runs.remove(id),

    /** Adds the session's time to the calendar's time tracking by hand (when no timer ran). */
    logTime(sessionId: string) {
      return serial(sessionId, async () => {
        const s = await getSession(sessionId);
        if (s.entryId) return s;
        if (!s.startedAt || !s.endedAt) throw new Error("أنهِ الجلسة أولاً");
        const start = new Date(s.startedAt), end = new Date(s.endedAt);
        const sameDay = localDate(end) === localDate(start);
        const entry = await tool<{ id: string }>("calendar_log_time", {
          title: s.snapshot.name, date: localDate(start), start: hhmm(start), end: sameDay ? hhmm(end) : "23:59", refType: "routine", refId: s.routineId, category: "routine",
        });
        return save(s, { entryId: entry.id });
      });
    },

    /* --------------------------- links to originals -------------------------- */
    /** Records (or reuses) the habit practice for a step. Never two records for one day. */
    async recordHabit(habitId: string, date: string, status: "done" | "partial", input: CompleteInput): Promise<StepExecution["habit"]> {
      const h = await habits.getHabit(habitId);
      if (!h) return null; // the habit no longer exists: the step is recorded on its own
      const existing = (await habits.logsOf(habitId)).find((l) => l.date === date);
      const target = targetOn(h, date);
      const already = outcome(existing, target);
      if (input.habit === "existing") {
        if (!existing) throw new Error("لا توجد ممارسة مسجلة اليوم لهذه العادة");
        return { habitId, date, added: null, created: false };
      }
      if (h.measure === "binary") {
        if (already === "done") return { habitId, date, added: null, created: false };
        await habits.log(habitId, date, { status, value: status === "done" ? target : 0, via: "routine" });
        return { habitId, date, added: null, created: !existing };
      }
      const v = input.value;
      if (v == null || !(v > 0)) throw new Error(`اكتب ${h.measure === "duration" ? "الدقائق" : "القيمة"} المنجزة لـ«${h.name}»`);
      await habits.log(habitId, date, { addValue: v, via: "routine" });
      return { habitId, date, added: v, created: !existing };
    },
    async revertHabit(link: NonNullable<StepExecution["habit"]>) {
      const existing = (await habits.logsOf(link.habitId)).find((l) => l.date === link.date);
      if (!existing) return;
      if (link.added) {
        const left = existing.value - link.added;
        if (left <= 0 && link.created) await habits.clear(link.habitId, link.date);
        else await habits.log(link.habitId, link.date, { addValue: -link.added });
      } else if (link.created) await habits.clear(link.habitId, link.date);
    },
    async finishTask(taskId: string): Promise<StepExecution["task"]> {
      const t = await tool<{ status: string } | null>("planning_get_task", { taskId }).catch(() => null);
      if (!t) return null;
      if (t.status === "done") return { taskId, changed: false };
      await tool("planning_set_done", { taskId, done: true });
      return { taskId, changed: true };
    },

    /* -------------------------------- templates ------------------------------ */
    listRoutineTemplates: async () => (await rtemplates.list((t) => !t.archivedAt)).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    async saveRoutineTemplate(t: Omit<RoutineTemplate, keyof import("@life-os/kernel").BaseEntity | "archivedAt"> & { id?: string }) {
      if (!t.name.trim()) throw new Error("اكتب اسم القالب");
      const data = { ...t, name: t.name.trim(), steps: t.steps.map((s) => ({ ...s, id: s.id || uuidv7() })), archivedAt: null };
      return t.id ? rtemplates.update(t.id, data) : rtemplates.create(data);
    },
    /** A template from a routine: steps without links to personal items, no sessions. */
    async routineToTemplate(routineId: string, name?: string) {
      const r = await mustRoutine(routineId);
      return service.saveRoutineTemplate({
        name: name?.trim() || r.name, description: r.description, kind: r.kind, timeOfDay: r.timeOfDay, flow: r.flow,
        steps: stepsFor(r).map(({ ref: _r, ...s }) => ({ ...s, id: uuidv7() })),
      });
    },
    archiveRoutineTemplate: (id: string) => rtemplates.update(id, { archivedAt: new Date().toISOString() }),
    async copyRoutineTemplate(id: string) {
      const t = await rtemplates.get(id);
      if (!t) throw new Error("القالب غير موجود");
      return service.saveRoutineTemplate({ name: `${t.name} (نسخة)`, description: t.description, kind: t.kind, timeOfDay: t.timeOfDay, flow: t.flow, steps: t.steps });
    },
  };
  return service;
}
export type RoutineService = ReturnType<typeof createRoutineService>;
