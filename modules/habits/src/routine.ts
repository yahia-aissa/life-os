import { addDays, localDate, NO_REPEAT, occursOn, weekdayOf } from "@life-os/kernel";
import { quotaWindow } from "./engine";
import type { Routine, RoutineFlow, RoutineRun, RoutineSchedule, RoutineStatus, RoutineStep, RoutineVariant, SessionStatus, StepExecution, StepKind, StepSnapshot } from "./types";

/**
 * The routine engine (ADR-0013). Pure: no storage, no clock unless passed.
 * Definition, schedule and sessions are separate; a session carries a
 * snapshot of the steps it started with, so later edits never change history.
 */

export const DAILY: RoutineSchedule = { kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } };
const day = (iso: string) => localDate(new Date(iso));

/* ------------------------------ definitions ------------------------------ */
export function normalizeStep(s: RoutineStep): RoutineStep {
  const ref = s.ref ?? (s.habitId ? { type: "habit", id: s.habitId } : null);
  const kind: StepKind = s.kind ?? (ref?.type === "habit" ? "habit" : ref?.type === "task" ? "task" : ref ? "item" : "activity");
  return { ...s, kind, ref, minutes: Math.max(0, Math.round(s.minutes || 0)), optional: !!s.optional, skippable: s.skippable ?? true, group: s.group?.trim() || null, notes: s.notes ?? "", criterion: s.criterion ?? "", fixed: !!s.fixed };
}

/** Old rows (name, time of day, steps) read as full routines: daily, sequential, active. */
export function normalizeRoutine(r: Routine) {
  const status: RoutineStatus = r.status ?? (r.archivedAt ? "archived" : "active");
  const schedule: RoutineSchedule = r.schedule ?? DAILY;
  const flow: RoutineFlow = r.flow ?? "sequential";
  return {
    ...r,
    description: r.description ?? "",
    purpose: r.purpose ?? "",
    icon: r.icon ?? (r.timeOfDay === "evening" ? "moon" : "sun"),
    color: r.color ?? null,
    kind: r.kind ?? "",
    areaId: r.areaId ?? null,
    preferredAt: r.preferredAt ?? null,
    schedule,
    startDate: r.startDate ?? (r.createdAt ? day(r.createdAt) : null),
    endDate: r.endDate ?? null,
    periodId: r.periodId ?? null,
    status,
    flow,
    steps: r.steps.map(normalizeStep),
    variants: r.variants ?? [],
    conditions: r.conditions ?? "",
    notes: r.notes ?? "",
    reminder: r.reminder ?? null,
    favorite: !!r.favorite,
    archivedAt: r.archivedAt ?? null,
    history: r.history ?? [],
  };
}
export type FullRoutine = ReturnType<typeof normalizeRoutine>;

export const snap = (s: RoutineStep): StepSnapshot => {
  const n = normalizeStep(s);
  return { id: n.id, title: n.title, minutes: n.minutes, notes: n.notes, kind: n.kind, ref: n.ref, icon: n.icon, optional: n.optional, skippable: n.skippable, criterion: n.criterion, fixed: n.fixed, group: n.group };
};

/** The steps of the routine, or of one of its versions (its own choice, order and durations). */
export function stepsFor(r: Pick<Routine, "steps">, variant?: RoutineVariant | null): StepSnapshot[] {
  if (!variant) return r.steps.map(snap);
  const byId = new Map(r.steps.map((s) => [s.id, s]));
  return variant.stepIds.flatMap((id) => {
    const s = byId.get(id);
    return s ? [{ ...snap(s), minutes: variant.minutes[id] ?? normalizeStep(s).minutes }] : [];
  });
}

export const totalMinutes = (steps: Pick<StepSnapshot, "minutes">[]) => steps.reduce((t, s) => t + (s.minutes || 0), 0);

/** Groups of consecutive steps with the same label (one level: nothing can nest, so no cycles). */
export function groupSteps<T extends { group?: string | null }>(steps: T[]): { label: string | null; steps: T[]; start: number }[] {
  const out: { label: string | null; steps: T[]; start: number }[] = [];
  steps.forEach((s, i) => {
    const label = s.group?.trim() || null;
    const last = out[out.length - 1];
    if (last && label && last.label === label) last.steps.push(s);
    else out.push({ label, steps: [s], start: i });
  });
  return out;
}

/** Versions that apply on a day (their dates and weekdays). More than one = the person chooses. */
export function variantsOn(r: Pick<FullRoutine, "variants">, date: string): RoutineVariant[] {
  const wd = weekdayOf(date);
  return r.variants.filter((v) => (!v.from || date >= v.from) && (!v.to || date <= v.to) && (!v.weekdays.length || v.weekdays.includes(wd)) && (v.from || v.to || v.weekdays.length));
}

export function activeOn(r: FullRoutine, date: string): boolean {
  if (r.status !== "active") return false;
  if (r.startDate && date < r.startDate) return false;
  if (r.endDate && date > r.endDate) return false;
  return true;
}

export interface RoutineDay<S extends RoutineRun = RoutineRun> {
  /** due on a fixed schedule today */
  due: boolean;
  /** flexible: sessions done in the window and the target */
  quota: { done: number; times: number; per: "week" | "month" } | null;
  manual: boolean;
  sessions: S[];
}

const counted = (s: RoutineRun) => s.status === "completed" || s.status === "partial" || s.status === "ended" || s.status === "running" || s.status === "paused";

/** Is the routine planned on this day? No record is never a failure. */
export function routineDay<S extends RoutineRun>(r: FullRoutine, sessions: S[], date: string): RoutineDay<S> {
  const mine = sessions.filter((s) => s.routineId === r.id && !s.deletedAt);
  const today = mine.filter((s) => s.date === date);
  if (!activeOn(r, date)) return { due: false, quota: null, manual: false, sessions: today };
  const s = r.schedule;
  if (s.kind === "manual") return { due: false, quota: null, manual: true, sessions: today };
  if (s.kind === "quota") {
    const w = quotaWindow(s.per, date);
    const done = mine.filter((x) => x.date >= w.from && x.date <= w.to && counted(x)).length;
    return { due: false, quota: { done, times: s.times, per: s.per }, manual: false, sessions: today };
  }
  return { due: occursOn(s.rule, r.startDate ?? date, date), quota: null, manual: false, sessions: today };
}

export function scheduleText(s: RoutineSchedule): string {
  if (s.kind === "manual") return "عند الحاجة";
  if (s.kind === "quota") return `${s.times} مرات ${s.per === "week" ? "في الأسبوع" : "في الشهر"}`;
  const r = s.rule;
  if (r.freq === "daily") return r.interval > 1 ? `كل ${r.interval} أيام` : "يومياً";
  if (r.freq === "weekly") return r.days.length === 7 ? "يومياً" : `${r.days.length} أيام محددة في الأسبوع`;
  if (r.freq === "monthly") return "شهرياً";
  return "مرة واحدة";
}

/** Two routines planned the same day whose preferred times overlap. */
export function routineOverlaps(routines: FullRoutine[], sessions: RoutineRun[], date: string): [FullRoutine, FullRoutine][] {
  const timed = routines.filter((r) => r.preferredAt != null && routineDay(r, sessions, date).due);
  const out: [FullRoutine, FullRoutine][] = [];
  for (let i = 0; i < timed.length; i++)
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i]!, b = timed[j]!;
      const aEnd = a.preferredAt! + Math.max(5, totalMinutes(a.steps)), bEnd = b.preferredAt! + Math.max(5, totalMinutes(b.steps));
      if (a.preferredAt! < bEnd && b.preferredAt! < aEnd) out.push([a, b]);
    }
  return out;
}

/* -------------------------------- sessions ------------------------------- */
export type FullSession = RoutineRun & Required<Pick<RoutineRun, "status" | "snapshot" | "steps" | "current" | "startedAt" | "endedAt" | "pausedAt" | "pausedMs" | "entryId" | "variantId" | "note">>;

export const newExecution = (stepId: string): StepExecution => ({ stepId, status: "pending", activeMs: 0, since: null, doneAt: null });

/** First-version runs (a list of checked steps) read as sessions, using the routine's current steps. */
export function normalizeSession(run: RoutineRun, routine?: Pick<Routine, "name" | "steps"> & { flow?: RoutineFlow }): FullSession {
  if (run.snapshot && run.steps) {
    return { ...run, status: run.status ?? "running", current: run.current ?? null, startedAt: run.startedAt ?? null, endedAt: run.endedAt ?? null, pausedAt: run.pausedAt ?? null, pausedMs: run.pausedMs ?? 0, entryId: run.entryId ?? null, variantId: run.variantId ?? null, note: run.note ?? "" } as FullSession;
  }
  const steps = (routine?.steps ?? []).map(snap);
  const done = new Set(run.done ?? []);
  const execs = steps.map((s) => ({ ...newExecution(s.id), status: done.has(s.id) ? ("done" as const) : ("pending" as const) }));
  const all = steps.length > 0 && steps.every((s) => done.has(s.id));
  return {
    ...run, done: run.done ?? [], status: all ? "completed" : done.size ? "partial" : "skipped",
    snapshot: { name: routine?.name ?? "روتين", flow: routine?.flow ?? "sequential", variant: null, steps }, steps: execs,
    current: null, startedAt: null, endedAt: null, pausedAt: null, pausedMs: 0, entryId: null, variantId: null, note: run.note ?? "",
  };
}

const resolved = (e?: StepExecution) => !!e && (e.status === "done" || e.status === "partial" || e.status === "skipped");
const execOf = (s: FullSession, id: string) => s.steps.find((e) => e.stepId === id);

/** Steps that can be done now, by the routine's flow. */
export function availableSteps(s: FullSession): string[] {
  const steps = s.snapshot.steps;
  const open = (i: number) => !resolved(execOf(s, steps[i]!.id));
  const ids: string[] = [];
  if (s.snapshot.flow === "sequential") {
    const i = steps.findIndex((_, j) => open(j));
    return i < 0 ? [] : [steps[i]!.id];
  }
  steps.forEach((st, i) => {
    if (!open(i)) return;
    if (s.snapshot.flow === "mixed") {
      // a fixed step waits for every step before it; any step waits for the fixed steps before it
      const before = steps.slice(0, i);
      if (st.fixed && before.some((_, j) => open(j))) return;
      if (before.some((b, j) => b.fixed && open(j))) return;
    }
    ids.push(st.id);
  });
  return ids;
}

/** The step shown now: the current one, else the first available. */
export function currentStep(s: FullSession): StepSnapshot | null {
  const steps = s.snapshot.steps;
  const cur = s.current ? steps.find((x) => x.id === s.current) : undefined;
  if (cur && !resolved(execOf(s, cur.id))) return cur;
  const next = availableSteps(s)[0];
  return next ? steps.find((x) => x.id === next) ?? null : null;
}

/** Elapsed time of the session (pauses excluded). */
export function elapsedMs(s: FullSession, now: Date = new Date()): number {
  if (!s.startedAt) return 0;
  const end = s.endedAt ? new Date(s.endedAt) : s.pausedAt ? new Date(s.pausedAt) : now;
  return Math.max(0, end.getTime() - new Date(s.startedAt).getTime() - s.pausedMs);
}

/** Time on a step: what was banked plus the running stretch when it is current and not paused. */
export function stepMs(e: StepExecution, s: FullSession, now: Date = new Date()): number {
  if (!e.since || s.endedAt) return e.activeMs;
  const until = s.pausedAt ? new Date(s.pausedAt) : now;
  return e.activeMs + Math.max(0, until.getTime() - new Date(e.since).getTime());
}

export interface SessionProgress {
  total: number;
  done: number;
  partial: number;
  skipped: number;
  remaining: number;
  required: number;
  requiredDone: number;
  /** every required step done (optional skips allowed) */
  complete: boolean;
  plannedMin: number;
  actualMin: number;
  breakMin: number;
  /** habit steps whose practice met its criterion / tasks completed — counted apart from steps */
  habitsLinked: number;
  tasksDone: number;
  percent: number;
}

export function progress(s: FullSession, now: Date = new Date()): SessionProgress {
  const steps = s.snapshot.steps;
  const st = (id: string) => execOf(s, id)?.status ?? "pending";
  const count = (k: string) => steps.filter((x) => st(x.id) === k).length;
  const required = steps.filter((x) => !x.optional);
  const requiredDone = required.filter((x) => st(x.id) === "done").length;
  const done = count("done"), partial = count("partial"), skipped = count("skipped");
  const breakMs = steps.filter((x) => x.kind === "break").reduce((t, x) => t + stepMs(execOf(s, x.id) ?? newExecution(x.id), s, now), 0);
  return {
    total: steps.length, done, partial, skipped, remaining: steps.length - done - partial - skipped,
    required: required.length, requiredDone, complete: required.length > 0 ? requiredDone === required.length : done > 0 || steps.length === 0,
    plannedMin: totalMinutes(steps), actualMin: Math.round(elapsedMs(s, now) / 60000), breakMin: Math.round(breakMs / 60000),
    habitsLinked: s.steps.filter((e) => e.habit).length, tasksDone: s.steps.filter((e) => e.task?.changed).length,
    percent: steps.length ? Math.round(((done + partial * 0.5) / steps.length) * 100) : 0,
  };
}

/** The status a session closes with. Skipped optional steps never make it incomplete. */
export function finishStatus(s: FullSession): SessionStatus {
  const p = progress(s);
  if (p.remaining > 0) return "ended"; // started, then ended early ("skipped" is only "not today")
  if (p.complete) return "completed";
  return "partial";
}

/* --------------------------------- stats --------------------------------- */
export interface RoutineStats {
  sessions: number;
  byStatus: Record<SessionStatus, number>;
  /** required steps done ÷ required steps, over recorded sessions */
  requiredRate: number | null;
  avgActual: number | null;
  avgPlanned: number | null;
  skippedSteps: { title: string; skipped: number; of: number }[];
  byVariant: { name: string; sessions: number; avgActual: number | null; requiredRate: number | null }[];
}

const recorded = (s: FullSession) => s.status !== "skipped" && !!s.startedAt;

export function routineStats(sessions: FullSession[]): RoutineStats {
  const byStatus = { running: 0, paused: 0, completed: 0, partial: 0, ended: 0, skipped: 0 } as Record<SessionStatus, number>;
  for (const s of sessions) byStatus[s.status]++;
  const rec = sessions.filter(recorded);
  const rate = (list: FullSession[]) => {
    let req = 0, done = 0;
    for (const s of list) {
      const p = progress(s);
      req += p.required;
      done += p.requiredDone;
    }
    return req ? Math.round((done / req) * 100) : null;
  };
  const closed = rec.filter((s) => s.endedAt);
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
  const skip = new Map<string, { skipped: number; of: number }>();
  for (const s of rec)
    for (const st of s.snapshot.steps) {
      const e = s.steps.find((x) => x.stepId === st.id);
      if (!resolved(e)) continue;
      const cur = skip.get(st.title) ?? { skipped: 0, of: 0 };
      cur.of++;
      if (e!.status === "skipped") cur.skipped++;
      skip.set(st.title, cur);
    }
  const variants = new Map<string, FullSession[]>();
  for (const s of rec) {
    const k = s.snapshot.variant ?? "النسخة الأساسية";
    variants.set(k, [...(variants.get(k) ?? []), s]);
  }
  return {
    sessions: rec.length,
    byStatus,
    requiredRate: rate(rec),
    avgActual: avg(closed.map((s) => progress(s).actualMin)),
    avgPlanned: avg(closed.map((s) => totalMinutes(s.snapshot.steps))),
    skippedSteps: [...skip].map(([title, v]) => ({ title, ...v })).filter((x) => x.skipped > 0).sort((a, b) => b.skipped - a.skipped),
    byVariant: [...variants].map(([name, list]) => ({ name, sessions: list.length, avgActual: avg(list.filter((s) => s.endedAt).map((s) => progress(s).actualMin)), requiredRate: rate(list) })),
  };
}

/** Recorded sessions per week (first day of each week from `from`). */
export function weeklySessions(sessions: FullSession[], from: string, weeks: number, weekStart: (d: string) => string): { week: string; sessions: number; requiredRate: number | null }[] {
  const out = Array.from({ length: weeks }, (_, i) => ({ week: addDays(weekStart(from), i * 7), list: [] as FullSession[] }));
  for (const s of sessions.filter(recorded)) {
    const w = out.find((x) => s.date >= x.week && s.date < addDays(x.week, 7));
    w?.list.push(s);
  }
  return out.map(({ week, list }) => ({ week, sessions: list.length, requiredRate: routineStats(list).requiredRate }));
}

/* ------------------------------ step editing ----------------------------- */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x!);
  return next;
}
