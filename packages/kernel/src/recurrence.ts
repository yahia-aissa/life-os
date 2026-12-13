import { addDays, daysBetween, weekdayOf } from "./dates";

/**
 * The shared recurrence engine (ADR-0011, ADR-0012): one rule format and one
 * implementation for calendar events, time blocks, template blocks and habits.
 * Pure: no storage, no time zone (local days "YYYY-MM-DD").
 */
export type Freq = "none" | "daily" | "weekly" | "monthly" | "yearly";
export interface Recurrence {
  freq: Freq;
  /** every N days/weeks/months/years (≥ 1) */
  interval: number;
  /** weekly: weekdays 0 = Sunday … 6 = Saturday */
  days: number[];
  /** last day (inclusive) or null */
  until: string | null;
  /** number of occurrences or null */
  count: number | null;
}
export const NO_REPEAT: Recurrence = { freq: "none", interval: 1, days: [], until: null, count: null };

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

