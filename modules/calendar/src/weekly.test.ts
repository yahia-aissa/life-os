import { describe, expect, it } from "vitest";
import { prayerTimes } from "./prayer";
import { cityOf } from "./service";
import type { TemplateBlock } from "./types";
import { anchorLabel, resolveBlock, timetable } from "./weekly";

const algiers = cityOf({ cityId: "algiers" });
const b = (id: string, weekday: number, start: number, end: number, title = id, extra: Partial<TemplateBlock> = {}): TemplateBlock & { start: number; end: number } =>
  ({ id, weekday, start, end, title, kind: "block", category: "focus", flex: "flexible", ref: null, areaId: null, notes: "", ...extra });
// Saturday-first week: 6 = Sat, 0 = Sun, 1 = Mon …
const WEEK = [6, 0, 1, 2, 3, 4, 5];

describe("fixed weekly program (ADR-0024)", () => {
  it("prayer-tied times follow the day's prayer times; a tied start keeps the duration", () => {
    const pt = prayerTimes("2026-06-21", algiers);
    const block = b("q", 6, 300, 340, "ورد القرآن", { anchor: { start: { prayer: "fajr", offset: 10 } } });
    expect(resolveBlock(block, "2026-06-21", algiers)).toEqual({ start: Math.round(pt.fajr + 10), end: Math.round(pt.fajr + 10) + 40 });
    const winter = resolveBlock(block, "2026-12-21", algiers);
    expect(winter.start).not.toBe(Math.round(pt.fajr + 10)); // moves with the season
    const both = resolveBlock(b("d", 6, 0, 0, "x", { anchor: { start: { prayer: "maghrib", offset: 0 }, end: { prayer: "isha", offset: -5 } } }), "2026-06-21", algiers);
    expect(both).toEqual({ start: Math.round(pt.maghrib), end: Math.round(pt.isha - 5) });
    expect(resolveBlock(b("f", 6, 540, 600), "2026-06-21", algiers)).toEqual({ start: 540, end: 600 });
    expect(anchorLabel({ prayer: "fajr", offset: 15 })).toBe("بعد الفجر بـ15 د");
    expect(anchorLabel({ prayer: "isha", offset: -10 })).toBe("قبل العشاء بـ10 د");
  });

  it("time rows from every start/end; overlapping blocks share a cell; empty periods dropped", () => {
    const t = timetable([b("a", 6, 480, 600), b("b", 6, 540, 660), b("c", 0, 900, 960)], WEEK, false);
    expect(t.rows.map((r) => [r.start, r.end])).toEqual([[480, 540], [540, 600], [600, 660], [900, 960]]);
    const sat = t.cells.find((c) => c.day === 0)!;
    expect(sat).toMatchObject({ row: 0, rowSpan: 3, colSpan: 1 });
    expect(sat.blocks.map((x) => x.id)).toEqual(["a", "b"]);
  });

  it("the same activity on neighbouring days becomes one wide cell (merge on); not across a gap", () => {
    const work = (wd: number) => b(`w${wd}`, wd, 480, 960, "العمل");
    const blocks = [work(6), work(0), work(1), work(2), work(3), b("x", 4, 480, 960, "زيارة"), work(5)];
    const merged = timetable(blocks, WEEK, true);
    expect(merged.cells.map((c) => [c.day, c.colSpan, c.blocks[0]!.title])).toEqual([[0, 5, "العمل"], [5, 1, "زيارة"], [6, 1, "العمل"]]);
    expect(merged.grid[0]).toEqual(["0:0", "0:0", "0:0", "0:0", "0:0", "5:0", "6:0"]);
    expect(timetable(blocks, WEEK, false).cells).toHaveLength(7);
    // different colour = different activity: not merged
    const tinted = timetable([work(6), { ...work(0), color: "rose" }], WEEK, true);
    expect(tinted.cells.map((c) => c.colSpan)).toEqual([1, 1]);
  });
});
