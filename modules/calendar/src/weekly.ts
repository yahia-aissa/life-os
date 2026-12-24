import { prayerTimes, PRAYER_LABEL, type PrayerName } from "./prayer";
import type { PrayerAnchor, TemplateBlock } from "./types";

/**
 * The fixed weekly program (ADR-0024): a schedule template seen as a wall
 * timetable. Pure functions: prayer-tied times and the timetable layout
 * (time rows, days as columns, the same activity on neighbouring days merged).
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

export interface TimetableCell {
  key: string;
  row: number;
  rowSpan: number;
  /** index in `days` */
  day: number;
  colSpan: number;
  blocks: (TemplateBlock & { start: number; end: number })[];
}
export interface Timetable {
  rows: { start: number; end: number }[];
  cells: TimetableCell[];
  /** grid[row][day] = key of the cell covering it, or null */
  grid: (string | null)[][];
}

/**
 * The timetable of a week: rows are the periods between every start/end time
 * (periods empty on all days are dropped); overlapping blocks of a day share one
 * cell; with `merge`, the same cell on neighbouring days becomes one wide cell.
 */
export function timetable(blocks: (TemplateBlock & { start: number; end: number })[], days: number[], merge: boolean): Timetable {
  const bounds = [...new Set(blocks.flatMap((b) => [b.start, b.end]))].sort((a, b) => a - b);
  let rows = bounds.slice(0, -1).map((start, i) => ({ start, end: bounds[i + 1]! }));
  rows = rows.filter((r) => blocks.some((b) => b.start < r.end && b.end > r.start));
  const rowOf = (t: number) => rows.findIndex((r) => r.start >= t);
  const lastRow = (t: number) => { let i = -1; rows.forEach((r, j) => { if (r.end <= t) i = j; }); return i; };

  // per day: groups of overlapping blocks → one cell each
  const perDay = days.map((wd) => {
    const list = blocks.filter((b) => b.weekday === wd).sort((a, b) => a.start - b.start || a.end - b.end);
    const groups: { start: number; end: number; blocks: typeof list }[] = [];
    for (const b of list) {
      const g = groups.at(-1);
      if (g && b.start < g.end) { g.blocks.push(b); g.end = Math.max(g.end, b.end); } else groups.push({ start: b.start, end: b.end, blocks: [b] });
    }
    return groups.map((g) => ({ row: rowOf(g.start), rowEnd: lastRow(g.end), blocks: g.blocks }));
  });

  const sig = (g: { row: number; rowEnd: number; blocks: TemplateBlock[] }) => `${g.row}:${g.rowEnd}:${g.blocks.map((b) => `${b.title}|${b.color ?? ""}|${b.areaId ?? ""}`).join(";")}`;
  const cells: TimetableCell[] = [];
  const open = new Map<string, TimetableCell>(); // signature → cell still extendable to the next day
  perDay.forEach((groups, d) => {
    const next = new Map<string, TimetableCell>();
    for (const g of groups) {
      const k = sig(g);
      const prev = merge ? open.get(k) : undefined;
      if (prev && prev.day + prev.colSpan === d) { prev.colSpan++; next.set(k, prev); continue; }
      const cell: TimetableCell = { key: `${d}:${g.row}`, row: g.row, rowSpan: g.rowEnd - g.row + 1, day: d, colSpan: 1, blocks: g.blocks };
      cells.push(cell);
      next.set(k, cell);
    }
    open.clear();
    for (const [k, v] of next) open.set(k, v);
  });

  const grid = rows.map(() => days.map(() => null as string | null));
  for (const c of cells) for (let r = c.row; r < c.row + c.rowSpan; r++) for (let d = c.day; d < c.day + c.colSpan; d++) grid[r]![d] = c.key;
  return { rows, cells, grid };
}
