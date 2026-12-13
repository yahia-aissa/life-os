import { addDays, localDate, NO_REPEAT, occursOn, startOfWeek, weekdayOf, WEEKDAY_NAMES, type Recurrence } from "@life-os/kernel";
import type { Habit, HabitLog, HabitSchedule, LegacySchedule, LogStatus, Measure, SeasonOverride } from "./types";

/**
 * The habit engine (pure). One place computes what a day asks of a habit and
 * what was recorded; every screen, the Today page, reviews and analytics read
 * these results. Rules:
 *  - only days a habit asks for count (not before it starts, after it ends,
 *    in a pause, on a rest day, or on a postponed day);
 *  - today is never "missed" before it ends; a flexible quota is not missed
 *    while it can still be met;
 *  - a past required day without a record is "unrecorded" (missing data), not
 *    "missed" — the person can say it was missed;
 *  - the criterion of a day is the one in force that day (versions), so
 *    changing it never rewrites past results;
 *  - amounts in different units are never added together.
 */

/* ---------------------------------------------------------------------------
 * Normalizing first-version rows (nothing is rewritten)
 * ------------------------------------------------------------------------- */
export type StoredHabit = Partial<Habit> & Pick<Habit, "id" | "name" | "createdAt" | "updatedAt" | "deletedAt"> & { schedule?: HabitSchedule | LegacySchedule };

const dayOf = (iso: string) => (iso ? localDate(new Date(iso)) : localDate());

export function toSchedule(s: HabitSchedule | LegacySchedule | undefined): HabitSchedule {
  if (!s) return { kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } };
  if ("kind" in s) return s;
  if (s.type === "weekdays") return { kind: "rule", rule: { ...NO_REPEAT, freq: "weekly", days: [...s.days] } };
  if (s.type === "perWeek") return { kind: "quota", times: Math.max(1, s.times), per: "week" };
  return { kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } };
}

export function normalizeHabit(row: StoredHabit): Habit {
  const born = dayOf(row.createdAt);
  const measure: Measure = row.measure ?? (row.kind === "count" ? "quantity" : "binary");
  const legacyTarget = row.target ?? 1;
  const targets = row.targets?.length ? [...row.targets].sort((a, b) => a.from.localeCompare(b.from)) : [{ from: row.startDate ?? born, value: measure === "binary" ? 1 : legacyTarget }];
  const status = row.status ?? (row.archivedAt ? "archived" : "active");
  return {
    ...row,
    name: row.name,
    description: row.description ?? "",
    icon: row.icon ?? "habits",
    color: row.color ?? null,
    areaId: row.areaId ?? null,
    measure,
    unit: row.unit ?? (measure === "duration" ? "دقيقة" : ""),
    targets,
    schedule: toSchedule(row.schedule),
    startDate: row.startDate ?? born,
    endDate: row.endDate ?? null,
    status,
    pauses: row.pauses ?? [],
    seasons: row.seasons ?? [],
    periodId: row.periodId ?? null,
    priority: row.priority ?? false,
    timeOfDay: row.timeOfDay ?? "anytime",
    preferredAt: row.preferredAt ?? null,
    place: row.place ?? "",
    triggers: row.triggers ?? [],
    after: row.after ?? null,
    why: row.why ?? "",
    benefit: row.benefit ?? "",
    identity: row.identity ?? "",
    obstacles: row.obstacles ?? [],
    notes: row.notes ?? "",
    plan: row.plan ?? null,
    reminder: row.reminder ?? null,
    showStreak: row.showStreak ?? true,
    order: row.order ?? 0,
    archivedAt: row.archivedAt ?? null,
    history: row.history ?? [],
  } as Habit;
}

/* ---------------------------------------------------------------------------
 * What applies on a day
 * ------------------------------------------------------------------------- */
/** Season overrides in force on a day; the highest rank leads. */
export function seasonOn(h: Habit, date: string): SeasonOverride | null {
  const on = h.seasons.filter((s) => date >= s.from && date <= s.to).sort((a, b) => b.rank - a.rank);
  return on[0] ?? null;
}

/** The criterion in force on a day (season first, then the version from that day). */
export function targetOn(h: Habit, date: string): number {
  const s = seasonOn(h, date);
  if (s?.target) return s.target;
  let v = h.targets[0]?.value ?? 1;
  for (const t of h.targets) if (t.from <= date) v = t.value;
  return Math.max(h.measure === "binary" ? 1 : 0.0001, v);
}

export const scheduleOn = (h: Habit, date: string): HabitSchedule => seasonOn(h, date)?.schedule ?? h.schedule;

/** Does the habit exist and run that day? (start/end, status, pauses) */
export function activeOn(h: Habit, date: string): boolean {
  if (h.deletedAt || h.status === "planned") return false;
  if (date < h.startDate || (h.endDate && date > h.endDate)) return false;
  if ((h.status === "archived" || h.status === "stopped") && h.archivedAt && date >= dayOf(h.archivedAt)) return false;
  return !h.pauses.some((p) => date >= p.from && (p.to === null || date <= p.to));
}

export const pausedOn = (h: Habit, date: string) => h.pauses.some((p) => date >= p.from && (p.to === null || date <= p.to));

/* ---------------------------------------------------------------------------
 * Records
 * ------------------------------------------------------------------------- */
export type LogIndex = Map<string, HabitLog>;
const k = (habitId: string, date: string) => `${habitId}|${date}`;

/** One record per habit and day (the newest wins if two devices wrote one). */
export function indexLogs(logs: HabitLog[]): LogIndex {
  const map: LogIndex = new Map();
  for (const l of logs) {
    if (l.deletedAt) continue;
    const prev = map.get(k(l.habitId, l.date));
    if (!prev || prev.updatedAt < l.updatedAt) map.set(k(l.habitId, l.date), l);
  }
  // postponed practices, keyed by the day they move to (fast lookup over years of records)
  for (const l of [...map.values()]) if (l.status === "postponed" && l.movedTo) map.set(`>${k(l.habitId, l.movedTo)}`, l);
  return map;
}
export const logOf = (idx: LogIndex, habitId: string, date: string) => idx.get(k(habitId, date));

/** The outcome of a record against the criterion of its day. */
export function outcome(log: HabitLog | undefined, target: number): LogStatus | null {
  if (!log) return null;
  if (log.status && ["skipped", "postponed", "missed", "rest"].includes(log.status)) return log.status;
  if (log.value >= target) return "done";
  if (log.value > 0) return "partial";
  return log.status === "done" ? "done" : null;
}

/** Days another day's practice was postponed to (they become required). */
const movedIn = (idx: LogIndex, habitId: string, date: string) => idx.has(`>${k(habitId, date)}`);

/* ---------------------------------------------------------------------------
 * A day
 * ------------------------------------------------------------------------- */
export type DayState =
  | "inactive" // before start, after end, archived, planned
  | "paused"
  | "off" // not a day of its schedule
  | "pending" // asked for today or later, nothing recorded yet
  | "unrecorded" // past, asked for, nothing recorded
  | "optional" // flexible quota: any day may count
  | LogStatus;

export interface DayInfo {
  date: string;
  state: DayState;
  required: boolean;
  value: number;
  target: number;
  log?: HabitLog;
}

const ruleOf = (s: HabitSchedule): Recurrence | null => (s.kind === "rule" ? s.rule : null);

export function dayInfo(h: Habit, idx: LogIndex, date: string, today: string = localDate()): DayInfo {
  const log = logOf(idx, h.id, date);
  const target = targetOn(h, date);
  const base = { date, value: log?.value ?? 0, target, log };
  if (!activeOn(h, date)) {
    // a record still shows (history is never hidden), but the day is not asked for
    const o = outcome(log, target);
    return { ...base, state: o ?? (pausedOn(h, date) ? "paused" : "inactive"), required: false };
  }
  const s = scheduleOn(h, date);
  const o = outcome(log, target);
  if (s.kind === "quota") return { ...base, state: o ?? "optional", required: false };
  const rule = ruleOf(s)!;
  const scheduled = occursOn(rule, h.startDate, date) || movedIn(idx, h.id, date);
  if (!scheduled) return { ...base, state: o ?? "off", required: false };
  if (o === "rest" || o === "postponed") return { ...base, state: o, required: false };
  if (o) return { ...base, state: o, required: true };
  return { ...base, state: date >= today ? "pending" : "unrecorded", required: true };
}

/* ---------------------------------------------------------------------------
 * Flexible quotas (N times a week / month)
 * ------------------------------------------------------------------------- */
export function quotaWindow(per: "week" | "month", date: string): { from: string; to: string } {
  if (per === "week") {
    const from = startOfWeek(date);
    return { from, to: addDays(from, 6) };
  }
  const [y, m] = date.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${date.slice(0, 8)}01`, to: `${date.slice(0, 8)}${String(last).padStart(2, "0")}` };
}

export interface QuotaState {
  from: string;
  to: string;
  times: number;
  done: number;
  partial: number;
  remaining: number;
  /** days left in the window, today included (only active days) */
  daysLeft: number;
  met: boolean;
  /** can still be met */
  possible: boolean;
  ended: boolean;
}

export function quotaState(h: Habit, idx: LogIndex, date: string, today: string = localDate()): QuotaState | null {
  const s = scheduleOn(h, date);
  if (s.kind !== "quota") return null;
  const { from, to } = quotaWindow(s.per, date);
  let done = 0;
  let partial = 0;
  let daysLeft = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const o = outcome(logOf(idx, h.id, d), targetOn(h, d));
    if (o === "done") done++;
    else if (o === "partial") partial++;
    if (d >= today && activeOn(h, d) && !o) daysLeft++;
  }
  const remaining = Math.max(0, s.times - done);
  return { from, to, times: s.times, done, partial, remaining, daysLeft, met: done >= s.times, possible: remaining <= daysLeft, ended: to < today };
}

/* ---------------------------------------------------------------------------
 * Statistics for a range — the one place they are computed
 * ------------------------------------------------------------------------- */
export interface HabitStats {
  /** rule habits: days asked for; quota habits: windows that ended */
  required: number;
  done: number;
  partial: number;
  skipped: number;
  missed: number;
  unrecorded: number;
  rest: number;
  postponed: number;
  pending: number;
  /** done ÷ (asked for − unrecorded − pending): rate among known days, or null */
  rate: number | null;
  /** share of asked-for days that have a record */
  coverage: number | null;
  /** quota habits: windows met ÷ windows ended */
  windowsMet: number;
  windows: number;
  /** sum of recorded amounts (quantity/duration, in the habit's unit) */
  total: number;
  practiced: number;
  explanation: string;
}

export function stats(h: Habit, idx: LogIndex, from: string, to: string, today: string = localDate()): HabitStats {
  const end = to < today ? to : today;
  const st = { required: 0, done: 0, partial: 0, skipped: 0, missed: 0, unrecorded: 0, rest: 0, postponed: 0, pending: 0, windowsMet: 0, windows: 0, total: 0, practiced: 0 };
  const start = from < h.startDate ? h.startDate : from;
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const info = dayInfo(h, idx, d, today);
    if (info.log && info.value > 0) {
      st.total += info.value;
      st.practiced++;
    }
    if (h.schedule.kind === "quota" && scheduleOn(h, d).kind === "quota") {
      if (info.state === "done") st.done++;
      else if (info.state === "partial") st.partial++;
      continue;
    }
    switch (info.state) {
      case "done": st.required++; st.done++; break;
      case "partial": st.required++; st.partial++; break;
      case "skipped": st.required++; st.skipped++; break;
      case "missed": st.required++; st.missed++; break;
      case "unrecorded": st.required++; st.unrecorded++; break;
      case "pending": st.required++; st.pending++; break;
      case "rest": st.rest++; break;
      case "postponed": st.postponed++; break;
    }
  }
  if (h.schedule.kind === "quota") {
    // whole windows that ended inside the range
    const per = h.schedule.per;
    let d = quotaWindow(per, start).from;
    while (d <= end) {
      const w = quotaWindow(per, d);
      if (w.from >= start && w.to < today && w.to <= to && activeOn(h, w.to)) {
        const q = quotaState(h, idx, w.from, today)!;
        st.windows++;
        if (q.met) st.windowsMet++;
      }
      d = addDays(w.to, 1);
    }
    const rate = st.windows ? Math.round((st.windowsMet / st.windows) * 100) : null;
    return { ...st, rate, coverage: null, explanation: `أسابيع/أشهر حققت العدد المطلوب ÷ الفترات المنتهية (${st.windowsMet} من ${st.windows}). الفترة الجارية لا تُحتسب قبل انتهائها.` };
  }
  const known = st.required - st.unrecorded - st.pending;
  const rate = known > 0 ? Math.round((st.done / known) * 100) : null;
  const asked = st.required - st.pending;
  const coverage = asked > 0 ? Math.round(((asked - st.unrecorded) / asked) * 100) : null;
  return {
    ...st,
    rate,
    coverage,
    explanation: `المكتملة ÷ الأيام المطلوبة المسجلة (${st.done} من ${known}). أيام الراحة والتوقف والتأجيل لا تُحتسب، واليوم الجاري لا يُعد فائتاً، والأيام بلا تسجيل (${st.unrecorded}) بيانات ناقصة لا تدخل في النسبة.`,
  };
}

/* ---------------------------------------------------------------------------
 * Streaks (optional, never the main measure)
 * ------------------------------------------------------------------------- */
export function streak(h: Habit, idx: LogIndex, today: string = localDate()): number {
  if (h.schedule.kind === "quota") {
    let n = 0;
    let d = today;
    for (let i = 0; i < 260; i++) {
      const q = quotaState(h, idx, d, today);
      if (!q) break;
      if (q.met) n++;
      else if (q.ended && activeOn(h, q.to)) break;
      d = addDays(q.from, -1);
      if (d < h.startDate) break;
    }
    return n;
  }
  let n = 0;
  for (let d = today, i = 0; i < 3660 && d >= h.startDate; d = addDays(d, -1), i++) {
    const s = dayInfo(h, idx, d, today).state;
    if (s === "done") n++;
    else if (s === "pending" || s === "off" || s === "rest" || s === "postponed" || s === "paused" || s === "inactive") continue;
    else break;
  }
  return n;
}

export function bestStreak(h: Habit, idx: LogIndex, today: string = localDate()): number {
  if (h.schedule.kind === "quota") return streak(h, idx, today);
  let best = 0;
  let run = 0;
  const from = addDays(today, -3660) > h.startDate ? addDays(today, -3660) : h.startDate;
  for (let d = from; d <= today; d = addDays(d, 1)) {
    const s = dayInfo(h, idx, d, today).state;
    if (s === "done") best = Math.max(best, ++run);
    else if (s === "partial" || s === "skipped" || s === "missed" || s === "unrecorded") run = 0;
  }
  return best;
}

/* ---------------------------------------------------------------------------
 * Patterns and series (for analytics)
 * ------------------------------------------------------------------------- */
/** Rate per weekday (rule habits): which days are easier. Null where data is too thin. */
export function weekdayPattern(h: Habit, idx: LogIndex, from: string, to: string, today: string = localDate()): { weekday: number; label: string; done: number; known: number; rate: number | null }[] {
  const rows = Array.from({ length: 7 }, (_, wd) => ({ weekday: wd, label: WEEKDAY_NAMES[wd]!, done: 0, known: 0, rate: null as number | null }));
  for (let d = from; d <= to && d < today; d = addDays(d, 1)) {
    const i = dayInfo(h, idx, d, today);
    if (h.schedule.kind === "quota") {
      if (i.state === "done") rows[weekdayOf(d)]!.done++;
      continue;
    }
    if (!i.required || i.state === "unrecorded" || i.state === "pending") continue;
    rows[weekdayOf(d)]!.known++;
    if (i.state === "done") rows[weekdayOf(d)]!.done++;
  }
  for (const r of rows) r.rate = r.known >= 2 ? Math.round((r.done / r.known) * 100) : null;
  return rows;
}

/** Heatmap cells: 0..3 intensity, or null when nothing was asked or recorded. */
export function heat(h: Habit, idx: LogIndex, from: string, to: string, today: string = localDate()): { date: string; level: 0 | 1 | 2 | 3 | null; state: DayState }[] {
  const out: { date: string; level: 0 | 1 | 2 | 3 | null; state: DayState }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const i = dayInfo(h, idx, d, today);
    const ratio = i.target ? i.value / i.target : 0;
    const level = i.state === "done" ? 3 : i.state === "partial" ? (ratio >= 0.5 ? 2 : 1) : i.required || i.state === "optional" || i.state === "unrecorded" || i.state === "missed" || i.state === "skipped" ? 0 : null;
    out.push({ date: d, level: level as 0 | 1 | 2 | 3 | null, state: i.state });
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Plans, seasons, stacking
 * ------------------------------------------------------------------------- */
/** A suggestion (never applied automatically) to move to the next stage. */
export function planSuggestion(h: Habit, idx: LogIndex, today: string = localDate()): { next: number; reason: string } | null {
  const p = h.plan;
  if (!p || p.paused || !p.stages.length) return null;
  const nextIdx = p.stage + 1;
  if (nextIdx >= p.stages.length) return null;
  if (p.stage < 0) return { next: 0, reason: "ابدأ بالمرحلة الأولى عندما تكون مستعداً." };
  const current = p.stages[p.stage]!;
  const since = p.stageSince ?? h.startDate;
  const due = addDays(since, current.weeks * 7);
  if (today < due) return null;
  const s = stats(h, idx, since, addDays(today, -1), today);
  // enough recorded days to judge (unrecorded days are missing data, not success)
  if (s.rate === null || s.rate < 80 || s.coverage === null || s.coverage < 70) return null;
  return { next: nextIdx, reason: `أتممت ${current.weeks} أسابيع في هذه المرحلة بنسبة ${s.rate}% — يمكنك الانتقال إن شئت.` };
}

/** Overlapping season overrides of one habit (the person picks which leads). */
export function seasonOverlaps(h: Habit): { a: SeasonOverride; b: SeasonOverride }[] {
  const out: { a: SeasonOverride; b: SeasonOverride }[] = [];
  for (let i = 0; i < h.seasons.length; i++) for (let j = i + 1; j < h.seasons.length; j++) {
    const a = h.seasons[i]!;
    const b = h.seasons[j]!;
    if (a.from <= b.to && b.from <= a.to && a.rank === b.rank) out.push({ a, b });
  }
  return out;
}

/** Would "practice `id` after `after`" create a loop? */
export function stackCycle(habits: Pick<Habit, "id" | "after">[], id: string, after: string | null): boolean {
  if (!after) return false;
  if (after === id) return true;
  const byId = new Map(habits.map((h) => [h.id, h]));
  const seen = new Set<string>([id]);
  for (let cur: string | null = after; cur; cur = byId.get(cur)?.after ?? null) {
    if (seen.has(cur)) return true;
    seen.add(cur);
  }
  return false;
}

/** The chain a habit sits in: "after waking ← morning adhkar ← reading". */
export function stackChain(habits: Habit[], id: string): Habit[] {
  const byId = new Map(habits.map((h) => [h.id, h]));
  const chain: Habit[] = [];
  const seen = new Set<string>();
  let cur = byId.get(id);
  while (cur && !seen.has(cur.id)) {
    seen.add(cur.id);
    chain.unshift(cur);
    cur = cur.after ? byId.get(cur.after) : undefined;
  }
  // and what follows it
  let tail = habits.find((x) => x.after === id && !seen.has(x.id));
  while (tail) {
    seen.add(tail.id);
    chain.push(tail);
    const t = tail;
    tail = habits.find((x) => x.after === t.id && !seen.has(x.id));
  }
  return chain;
}

/* ---------------------------------------------------------------------------
 * Labels
 * ------------------------------------------------------------------------- */
export function scheduleLabel(s: HabitSchedule): string {
  if (s.kind === "quota") return `${s.times} ${s.times === 1 ? "مرة" : s.times === 2 ? "مرتين" : "مرات"} ${s.per === "week" ? "أسبوعياً" : "شهرياً"} (أي يوم)`;
  const r = s.rule;
  if (r.freq === "daily") return r.interval > 1 ? `كل ${r.interval} أيام` : "يومياً";
  if (r.freq === "weekly") {
    const days = [...r.days].sort((a, b) => ((a + 1) % 7) - ((b + 1) % 7)).map((d) => WEEKDAY_NAMES[d]).join("، ");
    return r.days.length === 7 ? "يومياً" : `${r.interval > 1 ? `كل ${r.interval} أسابيع: ` : ""}${days}`;
  }
  if (r.freq === "monthly") return r.interval > 1 ? `كل ${r.interval} أشهر` : "شهرياً";
  if (r.freq === "yearly") return "سنوياً";
  return "مرة واحدة";
}

export function criterionLabel(h: Pick<Habit, "measure" | "unit">, target: number): string {
  if (h.measure === "binary") return "إنجاز";
  if (h.measure === "duration") return target >= 60 && target % 60 === 0 ? `${target / 60} س` : `${target} ${h.unit || "دقيقة"}`;
  return `${target} ${h.unit}`.trim();
}
