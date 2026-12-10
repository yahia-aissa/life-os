import { addDays, localDate, startOfWeek, WEEKDAY_NAMES, weekdayOf, countAr, type Reminder } from "@life-os/kernel";
import type { Habit, HabitLog } from "./types";

/**
 * Pure habit logic — no storage, fully unit-tested.
 */

export type LogIndex = Map<string, number>;
const key = (habitId: string, date: string) => `${habitId}|${date}`;

export function indexLogs(logs: HabitLog[]): LogIndex {
  const map: LogIndex = new Map();
  for (const l of logs) if (l.deletedAt === null) map.set(key(l.habitId, l.date), l.value);
  return map;
}

export const valueOn = (idx: LogIndex, habitId: string, date: string) => idx.get(key(habitId, date)) ?? 0;
export const isDoneOn = (h: Habit, idx: LogIndex, date: string) => valueOn(idx, h.id, date) >= h.target;

const createdDay = (h: Habit) => localDate(new Date(h.createdAt));

export function isScheduled(h: Habit, date: string): boolean {
  switch (h.schedule.type) {
    case "daily":
      return true;
    case "weekdays":
      return h.schedule.days.includes(weekdayOf(date));
    case "perWeek":
      return true;
  }
}

/** Completions in the habit's week strictly before `date`. */
function weekCountBefore(h: Habit, idx: LogIndex, date: string): number {
  let n = 0;
  for (let d = startOfWeek(date); d < date; d = addDays(d, 1)) if (isDoneOn(h, idx, d)) n++;
  return n;
}

/** Whether the habit counts toward `date`'s progress. */
export function isDue(h: Habit, idx: LogIndex, date: string): boolean {
  if (h.archivedAt) return false;
  if (!isScheduled(h, date)) return false;
  if (h.schedule.type === "perWeek") {
    return isDoneOn(h, idx, date) || weekCountBefore(h, idx, date) < h.schedule.times;
  }
  return true;
}

export function dayProgress(habits: Habit[], idx: LogIndex, date: string) {
  const due = habits.filter((h) => isDue(h, idx, date));
  const done = due.filter((h) => isDoneOn(h, idx, date)).length;
  return { due: due.length, done, pct: due.length ? (done / due.length) * 100 : 0 };
}

export function weekCount(h: Habit, idx: LogIndex, date: string): number {
  let n = 0;
  const start = startOfWeek(date);
  for (let i = 0; i < 7; i++) if (isDoneOn(h, idx, addDays(start, i))) n++;
  return n;
}

/**
 * Current streak.
 * daily/weekdays → consecutive scheduled days done (today not done yet doesn't break it).
 * perWeek → consecutive weeks that met the target (current week doesn't break it).
 */
export function streak(h: Habit, idx: LogIndex, today: string): number {
  const born = createdDay(h);
  if (h.schedule.type === "perWeek") {
    const times = h.schedule.times;
    let n = 0;
    let week = startOfWeek(today);
    const current = week;
    for (let i = 0; i < 520; i++) {
      if (addDays(week, 6) < born) break;
      const met = weekCount(h, idx, week) >= times;
      if (met) n++;
      else if (week !== current) break;
      week = addDays(week, -7);
    }
    return n;
  }
  let n = 0;
  for (let d = today, i = 0; i < 3650 && d >= born; d = addDays(d, -1), i++) {
    if (!isScheduled(h, d)) continue;
    if (isDoneOn(h, idx, d)) n++;
    else if (d !== today) break;
  }
  return n;
}

export function bestStreak(h: Habit, idx: LogIndex, today: string): number {
  if (h.schedule.type === "perWeek") return streak(h, idx, today);
  let best = 0, run = 0;
  for (let d = createdDay(h); d <= today; d = addDays(d, 1)) {
    if (!isScheduled(h, d)) continue;
    if (isDoneOn(h, idx, d)) best = Math.max(best, ++run);
    else if (d !== today) run = 0;
  }
  return best;
}

/** Completion rate over a range (scheduled days only), 0–100. */
export function completionRate(habits: Habit[], idx: LogIndex, from: string, to: string): number {
  let due = 0, done = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const p = dayProgress(habits.filter((h) => createdDay(h) <= d), idx, d);
    due += p.due;
    done += p.done;
  }
  return due ? (done / due) * 100 : 0;
}

/** Heatmap levels for the last `days` days (oldest first). null = not scheduled / before creation. */
export function history(h: Habit, idx: LogIndex, today: string, days: number): { date: string; level: 0 | 1 | 2 | 3 | null }[] {
  const born = createdDay(h);
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    if (date < born || !isScheduled(h, date)) return { date, level: null };
    const ratio = valueOn(idx, h.id, date) / h.target;
    const level = ratio >= 1 ? 3 : ratio >= 0.5 ? 2 : ratio > 0 ? 1 : 0;
    return { date, level: level as 0 | 1 | 2 | 3 };
  });
}

export function scheduleLabel(h: Pick<Habit, "schedule" | "kind" | "target" | "unit">): string {
  const amount = h.kind === "count" ? `${h.target} ${h.unit ?? ""}`.trim() + " · " : "";
  switch (h.schedule.type) {
    case "daily":
      return `${amount}يومياً`;
    case "weekdays":
      return h.schedule.days.length === 7
        ? `${amount}يومياً`
        : amount + [...h.schedule.days].sort((a, b) => ((a + 1) % 7) - ((b + 1) % 7)).map((d) => WEEKDAY_NAMES[d]).join("، ");
    case "perWeek":
      return `${amount}${h.schedule.times} مرات أسبوعياً`;
  }
}

/** Weekday with the lowest completion rate over the last `weeks` weeks (for insights). */
export function weakestWeekday(habits: Habit[], idx: LogIndex, today: string, weeks = 6): { weekday: number; rate: number } | null {
  const stats = Array.from({ length: 7 }, () => ({ due: 0, done: 0 }));
  const from = addDays(today, -weeks * 7);
  for (let d = from; d < today; d = addDays(d, 1)) {
    const p = dayProgress(habits.filter((h) => createdDay(h) <= d), idx, d);
    stats[weekdayOf(d)]!.due += p.due;
    stats[weekdayOf(d)]!.done += p.done;
  }
  const rated = stats.map((s, weekday) => ({ weekday, rate: s.due >= 3 ? s.done / s.due : NaN })).filter((s) => !Number.isNaN(s.rate));
  if (rated.length < 3) return null;
  return rated.reduce((a, b) => (b.rate < a.rate ? b : a));
}

export const EVENING_AT = 21 * 60;

/** The 21:00 nudge listing habits still open today (nothing when all are done). */
export function eveningNudge(habits: Habit[], idx: LogIndex, date: string): Reminder | null {
  const open = habits.filter((h) => isDue(h, idx, date) && !isDoneOn(h, idx, date));
  if (open.length === 0) return null;
  const names = open.slice(0, 3).map((h) => h.name).join("، ") + (open.length > 3 ? "…" : "");
  const count = countAr(open.length, "عادة واحدة", "عادتان", "عادات");
  return { key: `evening:${date}`, date, at: EVENING_AT, group: "evening", text: `بقيت ${count} لليوم: ${names}`.slice(0, 300), label: "عادات اليوم", path: "/habits" };
}
