import { addDays, formatDay, localDate, startOfWeek } from "@life-os/kernel";
import type { Goal, GoalLevel, PeriodKind, PeriodRow } from "./types";

/**
 * Planning periods. Calendar periods are derived from their id, so every
 * device agrees on them without a row:
 *   y-2026 · q-2026-4 · m-2026-12 · w-2026-12-12 (the week's first day)
 * Seasons (Ramadan, a school term, a skill sprint…) are rows with a UUID and
 * their own dates; they may overlap calendar periods.
 */
export interface Period {
  id: string;
  kind: PeriodKind;
  start: string;
  end: string;
  label: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const MONTH = new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { month: "long", timeZone: "UTC" });
export const monthName = (m: number) => MONTH.format(new Date(Date.UTC(2026, m - 1, 15)));

export const PERIOD_KIND_LABEL: Record<PeriodKind, string> = { year: "سنة", quarter: "فصل", month: "شهر", week: "أسبوع", season: "موسم" };

export function periodId(kind: Exclude<PeriodKind, "season">, day: string): string {
  const [y, m] = day.split("-").map(Number) as [number, number];
  if (kind === "year") return `y-${y}`;
  if (kind === "quarter") return `q-${y}-${Math.ceil(m / 3)}`;
  if (kind === "month") return `m-${y}-${pad(m)}`;
  return `w-${startOfWeek(day)}`;
}

export function isCalendarPeriod(id: string): boolean {
  return /^(y-\d{4}|q-\d{4}-[1-4]|m-\d{4}-\d{2}|w-\d{4}-\d{2}-\d{2})$/.test(id);
}

/** A calendar period from its id (undefined for seasons or invalid ids). */
export function calendarPeriod(id: string): Period | undefined {
  let m = /^y-(\d{4})$/.exec(id);
  if (m) {
    const y = Number(m[1]);
    return { id, kind: "year", start: `${y}-01-01`, end: `${y}-12-31`, label: `سنة ${y}` };
  }
  m = /^q-(\d{4})-([1-4])$/.exec(id);
  if (m) {
    const y = Number(m[1]);
    const q = Number(m[2]);
    const sm = (q - 1) * 3 + 1;
    return { id, kind: "quarter", start: `${y}-${pad(sm)}-01`, end: `${y}-${pad(sm + 2)}-${lastDay(y, sm + 2)}`, label: `الفصل ${q} · ${y}` };
  }
  m = /^m-(\d{4})-(\d{2})$/.exec(id);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return undefined;
    return { id, kind: "month", start: `${y}-${pad(mo)}-01`, end: `${y}-${pad(mo)}-${lastDay(y, mo)}`, label: `${monthName(mo)} ${y}` };
  }
  m = /^w-(\d{4}-\d{2}-\d{2})$/.exec(id);
  if (m) {
    const start = m[1]!;
    const end = addDays(start, 6);
    return { id, kind: "week", start, end, label: `أسبوع ${formatDay(start)} – ${formatDay(end)}` };
  }
  return undefined;
}

/** Any period: calendar ones from their id, seasons from their row. */
export function resolvePeriod(id: string | null | undefined, seasons: Pick<PeriodRow, "id" | "name" | "start" | "end" | "kind">[]): Period | undefined {
  if (!id) return undefined;
  const cal = calendarPeriod(id);
  if (cal) {
    const row = seasons.find((s) => s.id === id);
    return row?.name ? { ...cal, label: row.name } : cal;
  }
  const s = seasons.find((x) => x.id === id && x.kind === "season");
  return s ? { id: s.id, kind: "season", start: s.start, end: s.end, label: s.name } : undefined;
}

/** The previous/next period of the same kind. */
export function shiftPeriod(id: string, n: number): string {
  const p = calendarPeriod(id);
  if (!p) return id;
  const [y, m] = p.start.split("-").map(Number) as [number, number];
  if (p.kind === "year") return `y-${y + n}`;
  if (p.kind === "week") return `w-${addDays(p.start, 7 * n)}`;
  const months = p.kind === "quarter" ? 3 * n : n;
  const total = y * 12 + (m - 1) + months;
  const day = `${Math.floor(total / 12)}-${pad((total % 12) + 1)}-01`;
  return periodId(p.kind as "quarter" | "month", day);
}

/** The period of the given kind that contains today. */
export const currentPeriod = (kind: Exclude<PeriodKind, "season">, today = localDate()) => periodId(kind, today);

/** Quarters and months of a year, months of a quarter, weeks starting in a month. */
export function subPeriods(id: string): string[] {
  const p = calendarPeriod(id);
  if (!p) return [];
  const y = Number(p.start.slice(0, 4));
  if (p.kind === "year") return [1, 2, 3, 4].map((q) => `q-${y}-${q}`);
  if (p.kind === "quarter") {
    const sm = Number(p.start.slice(5, 7));
    return [0, 1, 2].map((i) => `m-${y}-${pad(sm + i)}`);
  }
  if (p.kind === "month") {
    const out: string[] = [];
    for (let d = startOfWeek(p.start); d <= p.end; d = addDays(d, 7)) if (d >= p.start || addDays(d, 6) >= p.start) out.push(`w-${d}`);
    return out;
  }
  return [];
}

/** The period kind a level naturally sits in (lifetime/long/custom have none). */
export function levelPeriodKind(level: GoalLevel): PeriodKind | null {
  return ({ annual: "year", quarterly: "quarter", seasonal: "season", monthly: "month", weekly: "week" } as Partial<Record<GoalLevel, PeriodKind>>)[level] ?? null;
}

export const overlaps = (a: { start: string; end: string }, b: { start: string; end: string }) => a.start <= b.end && b.start <= a.end;
export const within = (inner: { start: string; end: string }, outer: { start: string; end: string }) => inner.start >= outer.start && inner.end <= outer.end;

/** A goal's own time span: its period, else its dates; null when it has neither. */
export function goalSpan(goal: Pick<Goal, "periodId" | "startDate" | "dueDate">, seasons: PeriodRow[]): { start: string; end: string } | null {
  const p = resolvePeriod(goal.periodId, seasons);
  if (p) return { start: p.start, end: p.end };
  if (goal.startDate || goal.dueDate) return { start: goal.startDate ?? goal.dueDate!, end: goal.dueDate ?? goal.startDate! };
  return null;
}

/**
 * Does a goal belong to the view of a period?
 *  - "own": assigned to exactly this period;
 *  - "nested": assigned to it, or its span lies inside it (a month goal in its year, a season inside a quarter…);
 *  - "overlap": any goal whose span overlaps the period (a season crossing two months shows in both).
 * Each goal appears once per view whatever the mode, so nothing is counted twice.
 */
export type PeriodScope = "own" | "nested" | "overlap";
export function inPeriod(goal: Pick<Goal, "periodId" | "startDate" | "dueDate">, period: Period, seasons: PeriodRow[], scope: PeriodScope): boolean {
  if (goal.periodId === period.id) return true;
  if (scope === "own") return false;
  const span = goalSpan(goal, seasons);
  if (!span) return false;
  return scope === "nested" ? within(span, period) : overlaps(span, period);
}

/** Seasons that touch a period (to list them in its view). */
export function seasonsIn(period: { start: string; end: string }, seasons: PeriodRow[]): PeriodRow[] {
  return seasons.filter((s) => s.kind === "season" && !s.deletedAt && overlaps(s, period)).sort((a, b) => a.start.localeCompare(b.start));
}

export function isPast(period: { end: string }, today = localDate()) {
  return period.end < today;
}

/**
 * Periods to choose from for a kind: a few before and after the current one,
 * plus the one already chosen so it never disappears from the list.
 */
export function periodChoices(kind: PeriodKind, seasons: PeriodRow[], selected?: string | null, today = localDate()): Period[] {
  if (kind === "season") return seasons.filter((s) => s.kind === "season" && !s.deletedAt).map((s) => resolvePeriod(s.id, seasons)!).filter(Boolean);
  const span = { year: [-1, 4], quarter: [-2, 6], month: [-3, 12], week: [-4, 10] }[kind] as [number, number];
  const now = currentPeriod(kind, today);
  const ids: string[] = [];
  for (let i = span[0]; i <= span[1]; i++) ids.push(shiftPeriod(now, i));
  if (selected && calendarPeriod(selected)?.kind === kind && !ids.includes(selected)) ids.unshift(selected);
  return ids.map((id) => resolvePeriod(id, seasons)!).sort((a, b) => a.start.localeCompare(b.start));
}

/** The kind of a period id (calendar or season). */
export function kindOf(id: string | null | undefined, seasons: PeriodRow[]): PeriodKind | null {
  return resolvePeriod(id, seasons)?.kind ?? null;
}
