import { addDays, localDate, NO_REPEAT, nowIso, uuidv7, type ModuleContext } from "@life-os/kernel";
import { indexLogs, logOf, normalizeHabit, outcome, stackCycle, targetOn, type StoredHabit } from "./engine";
import type { Habit, HabitLog, HabitPlan, HabitSchedule, HabitStatus, HabitTemplate, LogStatus, Pause, Routine, RoutineRun, RoutineStep, SeasonOverride } from "./types";

const isDay = (d: unknown): d is string => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, x] = d.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, x));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === x;
};

/** Editable fields of a habit; `target` sets the criterion (a new version when it changes). */
export type HabitInput = Partial<Omit<Habit, "id" | "createdAt" | "updatedAt" | "deletedAt" | "targets" | "history" | "kind">> & {
  name: string;
  target?: number;
  /** the day a changed criterion starts to apply (default: today) */
  targetFrom?: string;
};

export const STARTER_ROUTINE: { name: string; timeOfDay: Routine["timeOfDay"]; steps: Omit<RoutineStep, "id">[] } = {
  name: "روتين الصباح",
  timeOfDay: "morning",
  steps: [
    { title: "صلاة الفجر", minutes: 10 },
    { title: "أذكار الصباح", minutes: 5 },
    { title: "كوب ماء + تمارين خفيفة", minutes: 15 },
    { title: "مراجعة أولويات اليوم", minutes: 5 },
  ],
};

function validSchedule(s: HabitSchedule): HabitSchedule {
  if (s.kind === "quota") {
    const max = s.per === "week" ? 7 : 31;
    if (!Number.isFinite(s.times) || s.times < 1 || s.times > max) throw new Error(`العدد المطلوب بين 1 و${max}`);
    return { kind: "quota", per: s.per, times: Math.floor(s.times) };
  }
  const r = { ...NO_REPEAT, ...s.rule, interval: Math.max(1, Math.floor(s.rule.interval || 1)) };
  if (r.freq === "none") throw new Error("اختر تكراراً للعادة");
  if (r.freq === "weekly" && !r.days.length) throw new Error("اختر يوماً واحداً على الأقل");
  return { kind: "rule", rule: r };
}

export function createHabitsService(ctx: ModuleContext) {
  const habits = ctx.repository<Habit>("habits", "habit");
  const logs = ctx.repository<HabitLog>("logs", "habit-log");
  const routines = ctx.repository<Routine>("routines", "routine");
  const runs = ctx.repository<RoutineRun>("runs", "routine-run");
  const templates = ctx.repository<HabitTemplate>("templates", "habit-template");

  const listHabits = async (opts: { includeArchived?: boolean } = {}) =>
    (await habits.list()).map((h) => normalizeHabit(h as StoredHabit)).filter((h) => opts.includeArchived || (h.status !== "archived" && h.status !== "stopped")).sort((a, b) => a.order - b.order);
  const getHabit = async (id: string) => {
    const h = await habits.get(id);
    return h && !h.deletedAt ? normalizeHabit(h as StoredHabit) : undefined;
  };
  const mustGet = async (id: string) => {
    const h = await getHabit(id);
    if (!h) throw new Error("العادة غير موجودة");
    return h;
  };
  /** The record of a day (one per habit and day). */
  const findLog = async (habitId: string, date: string) =>
    (await logs.table.where("[habitId+date]").equals([habitId, date]).toArray()).filter((l) => !l.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  const note = (h: Habit, kind: Habit["history"][number]["kind"], text: string) => [...h.history, { date: localDate(), kind, note: text }];

  const service = {
    habits, logs, routines, runs, templates,
    listHabits, getHabit,

    /* -------------------------------- habits ------------------------------- */
    async saveHabit(input: HabitInput & { id?: string }): Promise<Habit> {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم العادة");
      if (input.startDate !== undefined && !isDay(input.startDate)) throw new Error("تاريخ البداية غير صالح");
      if (input.endDate && (!isDay(input.endDate) || (input.startDate && input.endDate < input.startDate))) throw new Error("تاريخ النهاية قبل البداية");
      if (input.target !== undefined && (!Number.isFinite(input.target) || input.target <= 0)) throw new Error("المعيار يجب أن يكون أكبر من صفر");
      const schedule = input.schedule ? validSchedule(input.schedule) : undefined;
      const all = await listHabits({ includeArchived: true });
      if (input.after && stackCycle(all, input.id ?? "__new__", input.after)) throw new Error("لا يمكن أن تأتي العادة بعد نفسها أو بعد عادة تأتي بعدها");
      const existing = input.id ? await mustGet(input.id) : undefined;
      const today = localDate();

      if (!existing) {
        const startDate = input.startDate ?? today;
        const measure = input.measure ?? "binary";
        const { target: _t, targetFrom: _tf, id: _x, ...clean } = input;
        const data = normalizeHabit({
          ...clean, id: "", createdAt: nowIso(), updatedAt: "", deletedAt: null, name, measure, startDate,
          targets: [{ from: startDate, value: measure === "binary" ? 1 : input.target ?? 1 }],
          schedule: schedule ?? { kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } },
          status: input.status ?? (startDate > today ? "planned" : "active"),
          order: input.order ?? all.length,
          history: [],
        } as StoredHabit);
        const { id: _i, createdAt: _c, updatedAt: _u, deletedAt: _d, ...row } = data;
        return normalizeHabit((await habits.create(row)) as StoredHabit);
      }

      let targets = existing.targets;
      let history = existing.history;
      if (input.target !== undefined && existing.measure !== "binary" && input.target !== targetOn(existing, today)) {
        // a new version from the chosen day; days before it keep their criterion
        const from = input.targetFrom && isDay(input.targetFrom) ? input.targetFrom : today;
        targets = [...existing.targets.filter((t) => t.from < from), { from, value: input.target }];
        history = [...history, { date: today, kind: "target", note: `المعيار ${input.target} ${existing.unit} ابتداءً من ${from}` }];
      }
      if (schedule && JSON.stringify(schedule) !== JSON.stringify(existing.schedule)) history = [...history, { date: today, kind: "schedule", note: "تغيير معدل التكرار" }];
      const { target: _t, targetFrom: _tf, id: _id, ...rest } = input;
      const patch = { ...rest, name, targets, history, ...(schedule ? { schedule } : {}) };
      // the measure of a habit with records is kept (its past values would lose their meaning)
      if (input.measure && input.measure !== existing.measure && (await logs.list((l) => l.habitId === existing.id)).length) delete (patch as Partial<Habit>).measure;
      await habits.update(existing.id, patch as Partial<Habit>);
      return mustGet(existing.id);
    },

    /** A copy with the same definition and a fresh start (no records). */
    async copyHabit(id: string) {
      const h = await mustGet(id);
      return service.saveHabit({ ...h, id: undefined, name: `${h.name} (نسخة)`, target: targetOn(h, localDate()), startDate: localDate(), endDate: null, status: "active", pauses: [], archivedAt: null, plan: h.plan ? { ...h.plan, stage: -1, stageSince: null } : null });
    },

    async reorder(ids: string[]) {
      for (const [order, id] of ids.entries()) {
        const h = await habits.get(id);
        if (h && h.order !== order) await habits.update(id, { order });
      }
    },

    /** Status change: pause opens a pause from today, resume closes it; archive/stop keep all history. */
    async setStatus(id: string, status: HabitStatus, reason = "") {
      const h = await mustGet(id);
      const today = localDate();
      let pauses = h.pauses;
      if (status === "paused" && !pauses.some((p) => p.to === null)) pauses = [...pauses, { id: uuidv7(), from: today, to: null, reason }];
      if (status !== "paused") pauses = pauses.flatMap((p) => (p.to !== null ? [p] : p.from >= today ? [] : [{ ...p, to: addDays(today, -1) }]));
      const archivedAt = status === "archived" || status === "stopped" ? h.archivedAt ?? nowIso() : null;
      await habits.update(id, { status, pauses, archivedAt, history: note(h, "status", `الحالة: ${status}${reason ? ` — ${reason}` : ""}`) });
      return mustGet(id);
    },
    /** A planned pause (holiday, illness…) between two days. */
    async addPause(id: string, pause: Omit<Pause, "id">) {
      if (!isDay(pause.from) || (pause.to && (!isDay(pause.to) || pause.to < pause.from))) throw new Error("تواريخ التوقف غير صالحة");
      const h = await mustGet(id);
      await habits.update(id, { pauses: [...h.pauses, { ...pause, id: uuidv7() }] });
      return mustGet(id);
    },
    async removePause(id: string, pauseId: string) {
      const h = await mustGet(id);
      await habits.update(id, { pauses: h.pauses.filter((p) => p.id !== pauseId), status: h.status === "paused" && h.pauses.find((p) => p.id === pauseId)?.to === null ? "active" : h.status });
      return mustGet(id);
    },

    remove: (id: string) => habits.remove(id),
    restore: (id: string) => habits.restore(id),

    /* ------------------------------- records ------------------------------- */
    /**
     * The one way to record a practice: from the habits page, Today, the
     * calendar, a routine or the assistant. One record per habit and day,
     * updated in place, so recording twice never duplicates it.
     */
    async log(habitId: string, date: string, patch: { value?: number; status?: LogStatus | null; note?: string; movedTo?: string | null; addValue?: number; via?: string; entryId?: string }) {
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      const h = await mustGet(habitId);
      const target = targetOn(h, date);
      const existing = await findLog(habitId, date);
      if (patch.entryId && existing?.entryIds?.includes(patch.entryId)) return existing; // timer already counted
      const before = outcome(existing, target);
      let value = patch.value ?? existing?.value ?? 0;
      if (patch.addValue) value += patch.addValue;
      value = Math.max(0, Math.min(value, Math.max(target * 20, 1440)));
      let status: LogStatus | undefined = patch.status === null ? undefined : patch.status ?? existing?.status;
      // amounts decide done/partial; explicit day statuses (rest, skipped…) clear the amount
      const dayStatus = patch.status && ["rest", "skipped", "missed", "postponed"].includes(patch.status);
      if (!dayStatus && (patch.value !== undefined || patch.addValue)) status = value >= target ? "done" : value > 0 ? "partial" : undefined;
      if (status === "done" && value < target) value = target;
      if (status && ["rest", "skipped", "missed", "postponed"].includes(status)) value = patch.value ?? 0;
      const data = {
        habitId, date, value, status,
        note: patch.note ?? existing?.note ?? "",
        movedTo: status === "postponed" ? patch.movedTo ?? existing?.movedTo ?? null : null,
        entryIds: patch.entryId ? [...(existing?.entryIds ?? []), patch.entryId] : existing?.entryIds ?? [],
        via: patch.via ?? existing?.via ?? "",
      };
      const row = existing ? await logs.update(existing.id, data) : await logs.create(data);
      if (before !== "done" && outcome(row, target) === "done") await ctx.events.emit("habits.habit.completed", { habitId, name: h.name, date, areaId: h.areaId });
      return row;
    },
    /** One tap: done ↔ nothing (binary), or the criterion ↔ nothing. */
    async toggle(habitId: string, date: string) {
      const h = await mustGet(habitId);
      const cur = await findLog(habitId, date);
      const done = outcome(cur, targetOn(h, date)) === "done";
      return done ? service.clear(habitId, date) : service.log(habitId, date, { status: "done", value: targetOn(h, date) });
    },
    setValue: (habitId: string, date: string, value: number) => service.log(habitId, date, { value }),
    addValue: (habitId: string, date: string, delta: number) => service.log(habitId, date, { addValue: delta }),
    /** Moves one day's practice to another day (the schedule itself is unchanged). */
    postpone: async (habitId: string, date: string, to: string) => {
      if (!isDay(to) || to <= date) throw new Error("اختر يوماً بعده");
      return service.log(habitId, date, { status: "postponed", movedTo: to, value: 0 });
    },
    /** Removes a day's record (correcting a mistake); the day becomes unrecorded again. */
    async clear(habitId: string, date: string) {
      const existing = await findLog(habitId, date);
      if (existing) await logs.remove(existing.id);
      return undefined;
    },
    async logsOf(habitId: string) {
      return (await logs.list((l) => l.habitId === habitId)).sort((a, b) => b.date.localeCompare(a.date));
    },
    async index() {
      return indexLogs(await logs.list());
    },

    /** Time recorded by the calendar's timer for a habit adds to that day's practice — once per entry. */
    async onTimeTracked(entryId: string, minutes: number, ref: { type: string; id: string } | null, date = localDate()) {
      if (ref?.type !== "habit" || minutes <= 0) return;
      const h = await getHabit(ref.id);
      if (!h) return;
      await service.log(h.id, date, h.measure === "duration" ? { addValue: minutes, entryId, via: "timer" } : { status: "done", value: targetOn(h, date), entryId, via: "timer" });
    },

    /* --------------------------- seasons and plans --------------------------- */
    async saveSeason(habitId: string, s: Omit<SeasonOverride, "id"> & { id?: string }) {
      if (!isDay(s.from) || !isDay(s.to) || s.to < s.from) throw new Error("تواريخ الموسم غير صالحة");
      if (s.target !== null && s.target !== undefined && s.target <= 0) throw new Error("المعيار يجب أن يكون أكبر من صفر");
      const h = await mustGet(habitId);
      const row: SeasonOverride = { ...s, id: s.id ?? uuidv7(), schedule: s.schedule ? validSchedule(s.schedule) : null };
      await habits.update(habitId, { seasons: [...h.seasons.filter((x) => x.id !== row.id), row] });
      return mustGet(habitId);
    },
    async removeSeason(habitId: string, seasonId: string) {
      const h = await mustGet(habitId);
      await habits.update(habitId, { seasons: h.seasons.filter((x) => x.id !== seasonId) });
      return mustGet(habitId);
    },

    async savePlan(habitId: string, plan: HabitPlan | null) {
      await mustGet(habitId);
      if (plan?.stages.some((s) => !(s.target > 0) || !(s.weeks > 0))) throw new Error("لكل مرحلة معيار ومدة أكبر من صفر");
      await habits.update(habitId, { plan: plan ? { ...plan, stages: plan.stages.map((s) => ({ ...s, id: s.id || uuidv7() })) } : null });
      return mustGet(habitId);
    },
    /** Moves to a stage on the person's decision: its criterion applies from today; the past keeps its own. */
    async goToStage(habitId: string, stage: number) {
      const h = await mustGet(habitId);
      const s = h.plan?.stages[stage];
      if (!h.plan || !s) throw new Error("المرحلة غير موجودة");
      const today = localDate();
      await habits.update(habitId, {
        plan: { ...h.plan, stage, stageSince: today },
        targets: [...h.targets.filter((t) => t.from < today), { from: today, value: s.target }],
        history: note(h, "stage", `المرحلة ${stage + 1}: ${s.target} ${h.unit}`),
      });
      return mustGet(habitId);
    },

    /* -------------------------------- reviews ------------------------------- */
    /** A decision from a habits review, kept in the habit's history. */
    async decide(habitId: string, decision: "continue" | "target" | "schedule" | "time" | "pause" | "archive", payload: { target?: number; schedule?: HabitSchedule; timeOfDay?: Habit["timeOfDay"]; preferredAt?: number | null; note?: string } = {}) {
      const h = await mustGet(habitId);
      const text = { continue: "الاستمرار", target: "تعديل المعيار", schedule: "تغيير التكرار", time: "تغيير الوقت المفضل", pause: "تعليق", archive: "أرشفة" }[decision];
      if (decision === "target" && payload.target) await service.saveHabit({ id: habitId, name: h.name, target: payload.target });
      if (decision === "schedule" && payload.schedule) await service.saveHabit({ id: habitId, name: h.name, schedule: payload.schedule });
      if (decision === "time") await service.saveHabit({ id: habitId, name: h.name, timeOfDay: payload.timeOfDay ?? h.timeOfDay, preferredAt: payload.preferredAt ?? h.preferredAt });
      if (decision === "pause") await service.setStatus(habitId, "paused", payload.note ?? "مراجعة");
      if (decision === "archive") await service.setStatus(habitId, "archived", payload.note ?? "مراجعة");
      const fresh = await mustGet(habitId);
      await habits.update(habitId, { history: note(fresh, "review", `مراجعة: ${text}${payload.note ? ` — ${payload.note}` : ""}`) });
      return mustGet(habitId);
    },

    /* ------------------------------- templates ------------------------------ */
    listTemplates: async () => (await templates.list()).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    /** Saves a habit's definition for reuse — its records stay with the habit. */
    async saveAsTemplate(habitId: string, category: string) {
      const h = await mustGet(habitId);
      return templates.create({
        name: h.name, category,
        definition: { name: h.name, description: h.description, icon: h.icon, measure: h.measure, unit: h.unit, schedule: h.schedule, timeOfDay: h.timeOfDay, why: h.why, benefit: h.benefit, triggers: h.triggers, target: targetOn(h, localDate()) },
      });
    },
    removeTemplate: (id: string) => templates.remove(id),

    /* ------------------------------- routines ------------------------------- */
    async saveRoutine(input: { id?: string; name: string; timeOfDay: Routine["timeOfDay"]; areaId?: string | null; steps: Array<Omit<RoutineStep, "id"> & { id?: string }> }) {
      const steps = input.steps.filter((s) => s.title.trim()).map((s) => ({ id: s.id ?? uuidv7(), title: s.title.trim(), minutes: Math.max(0, s.minutes), habitId: s.habitId ?? null }));
      const areaId = input.areaId ?? null;
      if (input.id) return routines.update(input.id, { name: input.name, timeOfDay: input.timeOfDay, areaId, steps });
      return routines.create({ name: input.name, timeOfDay: input.timeOfDay, areaId, steps, order: await routines.table.count() });
    },

    /** Checking a step that points to a habit records the habit's practice (the same record). */
    async toggleStep(routine: Routine, date: string, stepId: string) {
      const run = await runs.table.where("[routineId+date]").equals([routine.id, date]).filter((r) => r.deletedAt === null).first();
      const done = new Set(run?.done ?? []);
      const checking = !done.has(stepId);
      if (checking) done.add(stepId);
      else done.delete(stepId);
      const next = routine.steps.map((s) => s.id).filter((id) => done.has(id));
      if (run) await runs.update(run.id, { done: next });
      else await runs.create({ routineId: routine.id, date, done: next });
      const step = routine.steps.find((s) => s.id === stepId);
      if (step?.habitId && (await getHabit(step.habitId))) {
        const h = (await getHabit(step.habitId))!;
        const cur = await findLog(h.id, date);
        if (checking && outcome(cur, targetOn(h, date)) !== "done") await service.log(h.id, date, { status: "done", value: targetOn(h, date), via: "routine" });
        // un-checking removes only a practice the routine itself recorded
        if (!checking && cur?.via === "routine") await service.clear(h.id, date);
      }
      const complete = routine.steps.length > 0 && next.length === routine.steps.length;
      if (complete && (run?.done.length ?? 0) < routine.steps.length) await ctx.events.emit("habits.routine.completed", { routineId: routine.id, name: routine.name, date });
      return next;
    },
  };
  return service;
}

export type HabitsService = ReturnType<typeof createHabitsService>;

export { logOf };
