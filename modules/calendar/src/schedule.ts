import { addDays, daysBetween, weekdayOf } from "@life-os/kernel";
import {
  NO_REPEAT,
  type CalendarEvent,
  type Category,
  type EventException,
  type Occurrence,
  type Recurrence,
  type ScheduledTemplateDraft,
  type ScheduleTemplate,
  type SeasonalProgram,
  type TimeEntry,
} from "./types";

/**
 * The time engine (pure, no storage, no UI). Times are minutes after local
 * midnight on local days ("floating" local time, like a paper diary): a 9:00
 * meeting stays at 9:00 wherever the device is. Time entries are absolute
 * instants (ISO) because they record what really happened.
 */
export const DAY = 1440;

/* ---------------------------------------------------------------------------
 * Normalizing rows written by the first version (nothing is rewritten)
 * ------------------------------------------------------------------------- */
type StoredEvent = Partial<CalendarEvent> & Pick<CalendarEvent, "id" | "title" | "date" | "start" | "end" | "createdAt" | "updatedAt" | "deletedAt">;

export function normalizeEvent(row: StoredEvent): CalendarEvent {
  const kind = row.kind ?? "event";
  const legacy = row.repeat ?? { type: "none" as const };
  const rule: Recurrence = row.rule
    ? { ...NO_REPEAT, ...row.rule, interval: Math.max(1, Math.floor(row.rule.interval || 1)), days: row.rule.days ?? [] }
    : legacy.type === "daily"
      ? { ...NO_REPEAT, freq: "daily", until: row.until ?? null }
      : legacy.type === "weekly"
        ? { ...NO_REPEAT, freq: "weekly", days: legacy.days, until: row.until ?? null }
        : { ...NO_REPEAT, until: row.until ?? null };
  return {
    ...row,
    kind,
    notes: row.notes ?? "",
    rule,
    category: row.category ?? (kind === "event" ? "appointment" : "focus"),
    flex: row.flex ?? (kind === "event" ? "fixed" : "flexible"),
    ref: row.ref ?? null,
    areaId: row.areaId ?? null,
    buffer: row.buffer ?? 0,
    allowOverlap: row.allowOverlap ?? false,
    source: row.source ?? { kind: "local" },
    sourceKey: row.sourceKey ?? null,
    programId: row.programId ?? null,
  } as CalendarEvent;
}

/* ---------------------------------------------------------------------------
 * Recurrence
 * ------------------------------------------------------------------------- */
const ymd = (d: string) => d.split("-").map(Number) as [number, number, number];
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Does the rule (first occurrence `first`) produce `day`, ignoring `count`? */
function matches(rule: Recurrence, first: string, day: string): boolean {
  if (day < first || (rule.until && day > rule.until)) return false;
  const n = Math.max(1, rule.interval);
  switch (rule.freq) {
    case "none":
      return day === first;
    case "daily":
      return daysBetween(first, day) % n === 0;
    case "weekly": {
      const days = rule.days.length ? rule.days : [weekdayOf(first)];
      if (!days.includes(weekdayOf(day))) return false;
      // weeks counted from the Sunday of the first week
      const base = addDays(first, -weekdayOf(first));
      return Math.floor(daysBetween(base, day) / 7) % n === 0;
    }
    case "monthly": {
      const [fy, fm, fd] = ymd(first);
      const [y, m, d] = ymd(day);
      return d === fd && ((y - fy) * 12 + (m - fm)) % n === 0; // months without that day are skipped
    }
    case "yearly": {
      const [fy, fm, fd] = ymd(first);
      const [y, m, d] = ymd(day);
      if (m !== fm || d !== fd) return false;
      if (fm === 2 && fd === 29 && !isLeap(y)) return false;
      return (y - fy) % n === 0;
    }
  }
}

/** Does the series occur on `day`? (with `count`: only its first N occurrences) */
export function occursOn(rule: Recurrence, first: string, day: string): boolean {
  if (!matches(rule, first, day)) return false;
  if (!rule.count || rule.freq === "none") return true;
  return occurrenceIndex(rule, first, day) < rule.count;
}

/** 0-based index of `day` in the series (day must match). Bounded walk. */
export function occurrenceIndex(rule: Recurrence, first: string, day: string): number {
  let i = 0;
  for (let d = first; d < day; d = addDays(d, 1)) if (matches(rule, first, d)) i++;
  return i;
}

/** The last day a series can produce (for "this and following" splits), or null when endless. */
export function lastDay(rule: Recurrence, first: string): string | null {
  if (rule.freq === "none") return first;
  if (rule.until && !rule.count) return rule.until;
  if (rule.count) {
    let seen = 0;
    for (let d = first, guard = 0; guard < 366 * 50; d = addDays(d, 1), guard++) {
      if (matches(rule, first, d) && ++seen === rule.count) return d;
      if (rule.until && d > rule.until) break;
    }
    return rule.until;
  }
  return null;
}

/* ---------------------------------------------------------------------------
 * Expansion: series + exceptions → occurrences per day
 * ------------------------------------------------------------------------- */
const exKey = (eventId: string, date: string) => `${eventId}:${date}`;

/**
 * Occurrences shown in [from, to]: one per day the series occurs, changed by
 * its exception (moved, retitled, cancelled, status). Activities past midnight
 * also appear on the next day as a `continued` part.
 */
export function expand(events: CalendarEvent[], exceptions: EventException[], from: string, to: string): Occurrence[] {
  const exs = new Map(exceptions.filter((e) => !e.deletedAt).map((e) => [exKey(e.eventId, e.date), e]));
  const out: Occurrence[] = [];
  const push = (event: CalendarEvent, origin: string) => {
    const ex = exs.get(exKey(event.id, origin)) ?? null;
    if (ex?.cancelled) return;
    const p = ex?.patch ?? {};
    const date = p.date ?? origin;
    const start = p.start !== undefined ? p.start : event.start;
    const end = p.end !== undefined ? p.end : event.end;
    const base: Occurrence = { key: exKey(event.id, origin), event, origin, date, start, end, title: p.title ?? event.title, status: ex?.status ?? (event.kind === "block" ? "planned" : null), exception: ex, continued: false };
    if (date >= from && date <= to) out.push(base);
    if (start !== null && end !== null && end > DAY) {
      const next = addDays(date, 1);
      if (next >= from && next <= to) out.push({ ...base, key: `${base.key}:next`, date: next, start: 0, end: end - DAY, continued: true });
    }
  };
  const live = events.filter((e) => !e.deletedAt);
  const byId = new Map(live.map((e) => [e.id, e]));
  if (!live.length) return [];
  // never walk days before the first series starts (callers may ask "since 0000-01-01")
  const earliest = live.reduce((m, e) => (e.date < m ? e.date : m), live[0]!.date);
  const scanFrom = addDays(from, -1) < addDays(earliest, -1) ? addDays(earliest, -1) : addDays(from, -1);
  // guard: at most ten years of days per call (endless series asked "until 9999")
  const scanTo = addDays(scanFrom, 3660) < to ? addDays(scanFrom, 3660) : to;
  // the day before `from` too: an occurrence that ends after midnight reaches into the range
  for (let d = scanFrom; d <= scanTo; d = addDays(d, 1)) {
    for (const e of live) {
      if (!occursOn(e.rule, e.date, d)) continue;
      const ex = exs.get(exKey(e.id, d));
      // an occurrence moved elsewhere is added from its new day below when it lands in range
      if (ex?.patch?.date && ex.patch.date !== d && (ex.patch.date < addDays(from, -1) || ex.patch.date > to)) continue;
      push(e, d);
    }
  }
  // occurrences moved into the range from outside it
  for (const ex of exs.values()) {
    const e = byId.get(ex.eventId);
    if (!e || ex.cancelled || !ex.patch?.date) continue;
    const inScan = ex.date >= addDays(from, -1) && ex.date <= to;
    if (inScan || ex.patch.date < addDays(from, -1) || ex.patch.date > to) continue;
    if (occursOn(e.rule, e.date, ex.date)) push(e, ex.date);
  }
  // de-duplicate (a moved occurrence scanned twice) and sort
  const seen = new Set<string>();
  return out
    .filter((o) => (seen.has(o.key) ? false : (seen.add(o.key), true)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? -1) - (b.start ?? -1));
}

/** Minutes of an occurrence (the part shown on its day). */
export const minutesOf = (o: Pick<Occurrence, "start" | "end">) => (o.start === null || o.end === null ? 0 : Math.max(0, Math.min(o.end, DAY) - o.start));

/** Side-by-side lanes for overlapping timed occurrences in one day. */
export function layoutDay<T extends { start: number | null; end: number | null }>(items: T[]): Map<T, { lane: number; lanes: number }> {
  const timed = items.filter((o) => o.start !== null).sort((a, b) => a.start! - b.start! || b.end! - a.end!);
  const result = new Map<T, { lane: number; lanes: number }>();
  let cluster: T[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const close = () => {
    for (const o of cluster) result.get(o)!.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const o of timed) {
    const end = Math.min(o.end ?? o.start! + 30, DAY);
    if (o.start! >= clusterEnd) close();
    let lane = laneEnds.findIndex((e) => e <= o.start!);
    if (lane === -1) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = end;
    clusterEnd = Math.max(clusterEnd, end);
    cluster.push(o);
    result.set(o, { lane, lanes: 1 });
  }
  close();
  return result;
}

/* ---------------------------------------------------------------------------
 * Conflicts — reported, never resolved automatically
 * ------------------------------------------------------------------------- */
export type ConflictKind = "overlap" | "fixed" | "buffer" | "capacity" | "deadline" | "sleep";
export interface Conflict {
  kind: ConflictKind;
  message: string;
  with?: Occurrence;
}

export interface Candidate {
  key?: string;
  date: string;
  start: number;
  end: number;
  flex: CalendarEvent["flex"];
  allowOverlap?: boolean;
  buffer?: number;
}

/** "Occupying" occurrences: open time and all-day items don't take time. */
const occupies = (o: Occurrence) => o.start !== null && o.end !== null && o.event.flex !== "open" && !o.continued && o.status !== "skipped" && o.status !== "moved";

/**
 * What a new or moved activity collides with: overlaps (with a fixed
 * commitment called out), missing transition time, the day's capacity, the
 * linked task's due date, the sleep window. Overlaps the person allowed are
 * not conflicts.
 */
export function findConflicts(
  occ: Occurrence[],
  c: Candidate,
  opts: { buffer?: number; capacity?: number; dueDate?: string | null; sleep?: { from: number; to: number } | null } = {},
): Conflict[] {
  const out: Conflict[] = [];
  const abs = (date: string, m: number) => daysBetween(c.date, date) * DAY + m;
  const s = c.start;
  const e = c.end;
  const defaultBuffer = opts.buffer ?? 0;
  for (const o of occ) {
    if (!occupies(o) || (c.key && (o.key === c.key || o.key === `${c.key}:next`))) continue;
    const os = abs(o.date, o.start!);
    const oe = abs(o.date, o.end!);
    if (Math.abs(os - s) > 3 * DAY) continue;
    const overlap = os < e && s < oe;
    if (overlap) {
      if (c.allowOverlap || o.event.allowOverlap) continue;
      const fixed = o.event.flex === "fixed";
      out.push({ kind: fixed ? "fixed" : "overlap", with: o, message: fixed ? `يتعارض مع موعد ثابت: ${o.title}` : `يتداخل مع: ${o.title}` });
      continue;
    }
    // transition time between commitments (the larger of the two buffers)
    const gapAfterOther = s - oe;
    const gapBeforeOther = os - e;
    const need = Math.max(defaultBuffer, o.event.buffer || 0, c.buffer ?? 0);
    if (need > 0 && ((gapAfterOther >= 0 && gapAfterOther < need) || (gapBeforeOther >= 0 && gapBeforeOther < need))) {
      out.push({ kind: "buffer", with: o, message: `لا يترك ${need} دقيقة انتقال مع: ${o.title}` });
    }
  }
  if (opts.capacity !== undefined) {
    const used = dayLoad(occ.filter((o) => !(c.key && o.key.startsWith(c.key))), c.date).planned;
    if (used + (e - s) > opts.capacity) out.push({ kind: "capacity", message: `يتجاوز الوقت الذي حددته لهذا اليوم (${hm(opts.capacity)})` });
  }
  if (opts.dueDate && c.date > opts.dueDate) out.push({ kind: "deadline", message: `بعد الموعد النهائي للمهمة (${opts.dueDate})` });
  if (opts.sleep) {
    const { from, to } = opts.sleep;
    const inSleep = from > to ? s < to || e > from : s < to && e > from;
    if (inSleep) out.push({ kind: "sleep", message: "يقع في وقت النوم الذي حددته" });
  }
  return out;
}

/** All pairwise conflicts in a set of occurrences (for showing them on the calendar). */
export function conflictKeys(occ: Occurrence[]): Set<string> {
  const keys = new Set<string>();
  const timed = occ.filter(occupies).sort((a, b) => a.date.localeCompare(b.date) || a.start! - b.start!);
  for (let i = 0; i < timed.length; i++) {
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i]!;
      const b = timed[j]!;
      if (b.date !== a.date) break;
      if (b.start! >= Math.min(a.end!, DAY)) break;
      if (a.event.allowOverlap || b.event.allowOverlap) continue;
      keys.add(a.key);
      keys.add(b.key);
    }
  }
  return keys;
}

/* ---------------------------------------------------------------------------
 * Capacity and free time
 * ------------------------------------------------------------------------- */
/** Categories that are not "planned activity" for capacity (rest and free time are not a workload). */
const RESTFUL: Category[] = ["rest", "free"];

export function dayLoad(occ: Occurrence[], date: string): { planned: number; fixed: number; rest: number } {
  let planned = 0;
  let fixed = 0;
  let rest = 0;
  for (const o of occ) {
    if (o.date !== date || !occupies(o) && !(o.continued && o.event.flex !== "open")) continue;
    const m = minutesOf(o);
    if (RESTFUL.includes(o.event.category)) rest += m;
    else {
      planned += m;
      if (o.event.flex === "fixed") fixed += m;
    }
  }
  return { planned, fixed, rest };
}

/** Gaps of at least `min` minutes between dayStart and dayEnd (sleep excluded). */
export function freeSlots(occ: Occurrence[], date: string, dayStart: number, dayEnd: number, min = 15): { start: number; end: number }[] {
  const busy = occ
    .filter((o) => o.date === date && o.start !== null && o.end !== null && o.event.flex !== "open" && o.status !== "skipped" && o.status !== "moved")
    .map((o) => [o.start!, Math.min(o.end!, DAY)] as const)
    .sort((a, b) => a[0] - b[0]);
  const out: { start: number; end: number }[] = [];
  let cursor = dayStart;
  for (const [s, e] of busy) {
    if (s - cursor >= min) out.push({ start: cursor, end: Math.min(s, dayEnd) });
    cursor = Math.max(cursor, e);
    if (cursor >= dayEnd) break;
  }
  if (dayEnd - cursor >= min) out.push({ start: cursor, end: dayEnd });
  return out.filter((g) => g.end - g.start >= min);
}

/* ---------------------------------------------------------------------------
 * Weeks (the person chooses the first day)
 * ------------------------------------------------------------------------- */
export const weekStartOf = (day: string, weekStart: number) => addDays(day, -((weekdayOf(day) - weekStart + 7) % 7));
export const weekOf = (day: string, weekStart: number) => {
  const s = weekStartOf(day, weekStart);
  return Array.from({ length: 7 }, (_, i) => addDays(s, i));
};

/* ---------------------------------------------------------------------------
 * Templates: drafts for chosen weeks, with stable keys (no duplicates)
 * ------------------------------------------------------------------------- */
export const templateKey = (templateId: string, blockId: string, date: string) => `tpl:${templateId}:${blockId}:${date}`;

/**
 * What applying a template to some days would create. Blocks whose key
 * already exists (applied before — even if the person deleted that one
 * occurrence since) are skipped, so applying twice never duplicates.
 */
export function planTemplate(template: Pick<ScheduleTemplate, "id" | "blocks">, days: string[], existingKeys: ReadonlySet<string>, skipDays: ReadonlySet<string> = new Set()): ScheduledTemplateDraft[] {
  const out: ScheduledTemplateDraft[] = [];
  for (const date of days) {
    if (skipDays.has(date)) continue;
    const wd = weekdayOf(date);
    for (const b of template.blocks) {
      if (b.weekday !== wd) continue;
      const key = templateKey(template.id, b.id, date);
      if (existingKeys.has(key)) continue;
      out.push({ key, date, block: b });
    }
  }
  return out;
}

/** Programs whose dates overlap (the person decides which one leads). */
export function programOverlaps(programs: Pick<SeasonalProgram, "id" | "name" | "start" | "end" | "archivedAt" | "deletedAt">[]): { a: string; b: string; from: string; to: string }[] {
  const live = programs.filter((p) => !p.archivedAt && !p.deletedAt);
  const out: { a: string; b: string; from: string; to: string }[] = [];
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const a = live[i]!;
      const b = live[j]!;
      if (a.start <= b.end && b.start <= a.end) out.push({ a: a.id, b: b.id, from: a.start > b.start ? a.start : b.start, to: a.end < b.end ? a.end : b.end });
    }
  }
  return out;
}

/**
 * Days of a program that it actually governs: inside its dates, not an
 * exception, and not taken by a higher-ranked overlapping program.
 */
export function programDays(program: SeasonalProgram, all: SeasonalProgram[], from = program.start, to = program.end): string[] {
  const out: string[] = [];
  const skip = new Set(program.exceptions.map((e) => e.date));
  const rivals = all.filter((p) => p.id !== program.id && !p.archivedAt && !p.deletedAt && p.rank > program.rank);
  for (let d = from > program.start ? from : program.start; d <= (to < program.end ? to : program.end); d = addDays(d, 1)) {
    if (skip.has(d)) continue;
    if (rivals.some((r) => d >= r.start && d <= r.end && !r.exceptions.some((x) => x.date === d))) continue;
    out.push(d);
  }
  return out;
}

/* ---------------------------------------------------------------------------
 * Time tracking
 * ------------------------------------------------------------------------- */
export function entryMinutes(entry: Pick<TimeEntry, "segments">, now: Date = new Date()): number {
  let ms = 0;
  for (const s of entry.segments) {
    const a = new Date(s.start).getTime();
    const b = s.end ? new Date(s.end).getTime() : now.getTime();
    if (Number.isFinite(a) && Number.isFinite(b) && b > a) ms += b - a;
  }
  return Math.round(ms / 60000);
}

export const isRunning = (e: Pick<TimeEntry, "segments" | "deletedAt">) => !e.deletedAt && e.segments.length > 0 && e.segments.at(-1)!.end === null;
/** A paused timer: has segments, all closed, and was not stopped (stopped entries are "final"). */
export const isPaused = (e: Pick<TimeEntry, "segments" | "deletedAt" | "stopped">) => !e.deletedAt && !isRunning(e) && !e.stopped;

/**
 * Minutes per bucket: each entry is counted once, in exactly one bucket per
 * view (so a block linked to a task, a project and an area is never counted
 * three times in one chart).
 */
export function distribution<T extends Pick<TimeEntry, "segments" | "deletedAt">>(entries: T[], bucket: (e: T) => string, now?: Date): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) {
    if (e.deletedAt) continue;
    const k = bucket(e);
    out.set(k, (out.get(k) ?? 0) + entryMinutes(e, now));
  }
  return out;
}

/** Planned (blocks/events, not open or rest) vs tracked minutes per day. */
export function plannedVsTracked(occ: Occurrence[], entries: TimeEntry[], days: string[], now?: Date): { date: string; planned: number; tracked: number }[] {
  return days.map((date) => ({
    date,
    planned: dayLoad(occ, date).planned,
    tracked: entries.filter((e) => !e.deletedAt && e.date === date).reduce((s, e) => s + entryMinutes(e, now), 0),
  }));
}

/** "2 س 15 د" */
export function hm(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} د`;
  return r ? `${h} س ${r} د` : `${h} س`;
}

export const parseTime = (v: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const toTimeInput = (minutes: number) => {
  const m = ((minutes % DAY) + DAY) % DAY;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
