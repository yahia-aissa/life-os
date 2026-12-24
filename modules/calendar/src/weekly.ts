import { addDays, dayRange, daysBetween } from "@life-os/kernel";
import { prayerTimes, PRAYER_LABEL, type PrayerName } from "./prayer";
import { hm } from "./schedule";
import type { PrayerAnchor, ScheduleTemplate, SeasonalProgram, TemplateBlock } from "./types";

/**
 * The fixed weekly program (ADR-0024): a schedule template seen as a wall
 * sheet. Pure functions: prayer-tied times, the period the sheet is for, and its
 * layout (days as columns, the same activity on neighbouring days as one card).
 */
type City = Parameters<typeof prayerTimes>[1];
const clamp = (m: number) => Math.max(0, Math.min(1440, Math.round(m)));

export function anchorLabel(a: PrayerAnchor): string {
  const name = PRAYER_LABEL[a.prayer as PrayerName];
  if (!a.offset) return `عند ${name}`;
  return a.offset > 0 ? `بعد ${name} بـ${a.offset} د` : `قبل ${name} بـ${-a.offset} د`;
}

/** A block's times on a given day: prayer-tied ends follow that day's prayer times; a tied start keeps the duration. */
export function resolveBlock(b: Pick<TemplateBlock, "start" | "end" | "anchor">, date: string, city: City): { start: number; end: number } {
  if (!b.anchor?.start && !b.anchor?.end) return { start: b.start, end: b.end };
  const pt = prayerTimes(date, city);
  const at = (a: PrayerAnchor) => clamp(pt[a.prayer as PrayerName] + a.offset);
  const start = b.anchor.start ? at(b.anchor.start) : b.start;
  let end = b.anchor.end ? at(b.anchor.end) : b.anchor.start ? start + (b.end - b.start) : b.end;
  if (end <= start) end = Math.min(1440, start + Math.max(5, b.end - b.start));
  return { start, end: clamp(end) };
}

/** "08:00" — two digits, so times line up on paper (24:00 → 00:00). */
export const clock = (minutes: number): string => `${String(Math.floor(minutes / 60) % 24).padStart(2, "0")}:${String(Math.round(minutes) % 60).padStart(2, "0")}`;
/** Keeps "from – to" in reading order inside Arabic text. */
const ltr = (s: string) => `\u2066${s}\u2069`;
export const clockRange = (from: number, to: number): string => ltr(`${clock(from)} – ${clock(to)}`);

/** When an activity happens, as written on the sheet. A prayer-tied edge is named (its minute changes every day). */
export function whenLabel(b: Pick<TemplateBlock, "start" | "end" | "anchor">): string {
  const { start, end } = b.anchor ?? {};
  if (!start && !end) return clockRange(b.start, b.end);
  if (!end) return `${anchorLabel(start!)} · ${hm(b.end - b.start)}`;
  const edge = (a: PrayerAnchor) => (a.offset ? anchorLabel(a) : PRAYER_LABEL[a.prayer as PrayerName]);
  return `${start ? edge(start) : ltr(clock(b.start))} – ${edge(end)}`;
}

/** Gives an activity's new name, colour and area to every day it repeats on (`was` = its name before). Times stay each day's own. */
export function applyToAllDays<T extends Pick<TemplateBlock, "title" | "color" | "areaId">>(blocks: T[], was: string, now: Pick<TemplateBlock, "title" | "color" | "areaId">): T[] {
  return blocks.map((b) => (b.title.trim() === was.trim() ? { ...b, title: now.title, color: now.color, areaId: now.areaId } : b));
}

/* ---------------------------------------------------------------------------
 * The period a sheet is for: prayer-tied times are computed for it, not for the
 * day it happens to be printed (January's program is printed in December).
 * ------------------------------------------------------------------------- */

const MONTHS = [["جانفي", "يناير"], ["فيفري", "فبراير"], ["مارس"], ["افريل", "ابريل"], ["ماي", "مايو"], ["جوان", "يونيو"], ["جويلية", "يوليو"], ["اوت", "اغسطس"], ["سبتمبر"], ["اكتوبر"], ["نوفمبر"], ["ديسمبر"]];

/** The month a program's name mentions, as "2027-03" («برنامج شهر مارس 2027»); without a year, the next one to come. */
export function monthInName(name: string, today: string): string | null {
  const words = name
    .replace(/[أإآ]/g, "ا")
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .split(/[^\u0621-\u064A0-9]+/);
  const month = MONTHS.findIndex((names) => words.some((w) => names.includes(w) || names.includes(w.replace(/^[ولب]/, ""))));
  if (month < 0) return null;
  const mm = String(month + 1).padStart(2, "0");
  const year = words.find((w) => /^20\d\d$/.test(w)) ?? String(Number(today.slice(0, 4)) + (mm < today.slice(5, 7) ? 1 : 0));
  return `${year}-${mm}`;
}

export interface SheetPeriod {
  start: string;
  end: string;
  /** where it comes from: its seasonal program, the month in its name, or the current month */
  from: "season" | "name" | "today";
}

const monthEnd = (day: string) => addDays(`${addDays(`${day.slice(0, 7)}-01`, 31).slice(0, 7)}-01`, -1);
export const isWholeMonth = (p: Pick<SheetPeriod, "start" | "end">): boolean => p.start.endsWith("-01") && p.end === monthEnd(p.start);

export function sheetPeriod(template: Pick<ScheduleTemplate, "id" | "name">, programs: Pick<SeasonalProgram, "templateId" | "start" | "end">[], today: string): SheetPeriod {
  const season = programs.filter((p) => p.templateId === template.id && p.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0];
  if (season) return { start: season.start, end: season.end, from: "season" };
  const named = monthInName(template.name, today);
  const start = `${named ?? today.slice(0, 7)}-01`;
  return { start, end: monthEnd(start), from: named ? "name" : "today" };
}

export const middleDay = (p: Pick<SheetPeriod, "start" | "end">): string => addDays(p.start, Math.floor(daysBetween(p.start, p.end) / 2));

/** Earliest and latest time of a prayer over a period. */
export function prayerSpan(prayer: PrayerAnchor["prayer"], p: Pick<SheetPeriod, "start" | "end">, city: City): { min: number; max: number } {
  const times = dayRange(p.start, p.end).map((d) => prayerTimes(d, city)[prayer as PrayerName]);
  return { min: Math.min(...times), max: Math.max(...times) };
}

/* ---------------------------------------------------------------------------
 * The sheet's layout
 * ------------------------------------------------------------------------- */

/** Minutes a prayer-tied edge may cross its neighbour before it counts as a real overlap (the prayer moves that much within a month). */
const DRIFT = 20;

/** For drawing only: a prayer-tied edge that crosses the neighbouring activity by a few minutes stops at it. */
export function settle(blocks: TemplateBlock[]): TemplateBlock[] {
  return blocks.map((b) => {
    if (!b.anchor) return b;
    const others = blocks.filter((o) => o.weekday === b.weekday && o.id !== b.id);
    let { start, end } = b;
    if (b.anchor.end) for (const o of others) if (o.start > start && o.start < end && end - o.start <= DRIFT) end = o.start;
    if (b.anchor.start) for (const o of others) if (o.end < end && o.end > start && o.start < start && o.end - start <= DRIFT) start = o.end;
    return { ...b, start, end };
  });
}

export interface WeekCard {
  key: string;
  /** index in `days` */
  day: number;
  /** neighbouring days it covers */
  span: number;
  /** overlapping activities of a day stand side by side: lane 0…lanes-1 */
  lane: number;
  lanes: number;
  block: TemplateBlock;
}

/**
 * One card per activity. With `look` (what an activity looks like on the sheet),
 * the same activities at the same time on neighbouring days become one wide card.
 */
export function weekCards(blocks: TemplateBlock[], days: number[], look: ((b: TemplateBlock) => string) | null): WeekCard[] {
  const cards: WeekCard[] = [];
  let open = new Map<string, WeekCard[]>(); // yesterday's groups, still extendable to today
  days.forEach((weekday, day) => {
    const list = blocks.filter((b) => b.weekday === weekday).sort((a, b) => a.start - b.start || b.end - a.end);
    const groups: TemplateBlock[][] = [];
    let until = -1;
    for (const b of list) {
      if (b.start < until) groups.at(-1)!.push(b);
      else groups.push([b]);
      until = Math.max(until, b.end);
    }
    const today = new Map<string, WeekCard[]>();
    for (const group of groups) {
      const same = look && group.map((b) => `${b.start}-${b.end}|${look(b)}`).join("\n");
      const before = same ? open.get(same) : undefined;
      if (before) before.forEach((c) => c.span++);
      const own = before ?? sideBySide(group, day);
      if (!before) cards.push(...own);
      if (same) today.set(same, own);
    }
    open = today;
  });
  return cards;
}

function sideBySide(group: TemplateBlock[], day: number): WeekCard[] {
  const ends: number[] = []; // when each lane is free again
  const own = group.map((block) => {
    let lane = ends.findIndex((e) => e <= block.start);
    if (lane < 0) lane = ends.length;
    ends[lane] = block.end;
    return { key: block.id, day, span: 1, lane, lanes: 1, block };
  });
  return own.map((c) => ({ ...c, lanes: ends.length }));
}

/**
 * Minutes → position on a column `height` tall. Proportional to the time, except
 * that a short activity gets the room its text needs (`need`); the long stretches
 * give it up evenly. When there is not enough room for all, needs shrink together.
 */
export function timeScale(items: { start: number; end: number; need: number }[], from: number, to: number, height: number): (minutes: number) => number {
  const cuts = [...new Set([from, to, ...items.flatMap((i) => [i.start, i.end])])].filter((t) => t >= from && t <= to).sort((a, b) => a - b);
  // height per minute each stretch needs
  const rows = cuts.slice(1).map((end, i) => ({ start: cuts[i]!, end, need: Math.max(0, ...items.filter((x) => x.start < end && x.end > cuts[i]!).map((x) => x.need / (x.end - x.start))) }));
  const total = (rate: number, share: number) => rows.reduce((sum, r) => sum + (r.end - r.start) * Math.max(rate, r.need * share), 0);
  const share = Math.min(1, (0.85 * height) / (total(0, 1) || 1));
  let low = 0;
  let high = height / (to - from);
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (total(mid, share) > height) high = mid;
    else low = mid;
  }
  const points = [{ t: from, y: 0 }];
  for (const r of rows) points.push({ t: r.end, y: points.at(-1)!.y + (r.end - r.start) * Math.max(low, r.need * share) });
  return (minutes) => {
    const i = Math.max(1, points.findIndex((p) => p.t >= minutes));
    const [a, b] = [points[i - 1]!, points[i]!];
    return a.y + ((minutes - a.t) / (b.t - a.t)) * (b.y - a.y);
  };
}
