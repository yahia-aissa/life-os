import { describe, expect, it } from "vitest";
import { prayerTimes } from "./prayer";
import { cityOf } from "./service";
import type { TemplateBlock } from "./types";
import { anchorLabel, applyToAllDays, isWholeMonth, middleDay, monthInName, prayerSpan, resolveBlock, settle, sheetPeriod, timeScale, weekCards, whenLabel } from "./weekly";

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

  it("on the sheet a prayer-tied edge is named, fixed times are written as a range", () => {
    const plain = (x: string) => x.replace(/[\u2066\u2069]/g, "");
    expect(plain(whenLabel(b("a", 6, 480, 780)))).toBe("08:00 – 13:00");
    expect(plain(whenLabel(b("a", 6, 1290, 1440)))).toBe("21:30 – 00:00");
    expect(plain(whenLabel(b("a", 6, 990, 1060, "x", { anchor: { end: { prayer: "maghrib", offset: 0 } } })))).toBe("16:30 – المغرب");
    expect(plain(whenLabel(b("a", 6, 400, 460, "x", { anchor: { start: { prayer: "fajr", offset: 15 } } })))).toBe("بعد الفجر بـ15 د · 1 س");
    expect(plain(whenLabel(b("a", 6, 1060, 1140, "x", { anchor: { start: { prayer: "maghrib", offset: 0 }, end: { prayer: "isha", offset: -10 } } })))).toBe("المغرب – قبل العشاء بـ10 د");
  });

  it("the period of a sheet: its season, else the month in its name, else this month", () => {
    const today = "2026-12-24";
    expect(monthInName("برنامج شهر مارس 2027", today)).toBe("2027-03");
    expect(monthInName("برنامج جانفي", today)).toBe("2027-01"); // no year: the next January
    expect(monthInName("برنامج ديسمبر", today)).toBe("2026-12");
    expect(monthInName("برنامج أفريل ٢٠٢٧", today)).toBe("2027-04");
    expect(monthInName("فترة الدراسة لأكتوبر", today)).toBe("2027-10");
    expect(monthInName("البرنامج العادي", today)).toBeNull();
    const t = { id: "t1", name: "برنامج شهر فيفري 2028" };
    expect(sheetPeriod(t, [], today)).toEqual({ start: "2028-02-01", end: "2028-02-29", from: "name" });
    expect(sheetPeriod({ id: "t1", name: "العادي" }, [], today)).toEqual({ start: "2026-12-01", end: "2026-12-31", from: "today" });
    const seasons = [{ templateId: "t1", start: "2026-02-18", end: "2026-03-19" }, { templateId: "t1", start: "2027-02-08", end: "2027-03-09" }, { templateId: "t2", start: "2027-01-01", end: "2027-01-31" }];
    expect(sheetPeriod(t, seasons, today)).toEqual({ start: "2027-02-08", end: "2027-03-09", from: "season" }); // the past one is over
    expect(middleDay({ start: "2027-01-01", end: "2027-01-31" })).toBe("2027-01-16");
    expect([["2027-01-01", "2027-01-31"], ["2028-02-01", "2028-02-29"], ["2027-01-01", "2027-01-28"], ["2027-02-08", "2027-03-09"]].map(([start, end]) => isWholeMonth({ start: start!, end: end! }))).toEqual([true, true, false, false]);
    const january = prayerSpan("maghrib", { start: "2027-01-01", end: "2027-01-31" }, algiers);
    expect(january).toEqual({ min: prayerTimes("2027-01-01", algiers).maghrib, max: prayerTimes("2027-01-31", algiers).maghrib });
    expect(january.max - january.min).toBeGreaterThan(20);
  });

  it("the same activity on neighbouring days is one wide card (merge on); not across a gap, nor when it looks different", () => {
    const work = (wd: number) => b(`w${wd}`, wd, 480, 960, "العمل");
    const blocks = [work(6), work(0), work(1), work(2), work(3), b("x", 4, 480, 960, "زيارة"), work(5)];
    const look = (x: TemplateBlock) => `${x.title}|${x.color ?? ""}`;
    expect(weekCards(blocks, WEEK, look).map((c) => [c.day, c.span, c.block.title])).toEqual([[0, 5, "العمل"], [5, 1, "زيارة"], [6, 1, "العمل"]]);
    expect(weekCards(blocks, WEEK, null)).toHaveLength(7);
    expect(weekCards([work(6), { ...work(0), color: "rose" }], WEEK, look).map((c) => c.span)).toEqual([1, 1]);
    expect(weekCards([work(6), { ...work(0), end: 900 }], WEEK, look).map((c) => c.span)).toEqual([1, 1]);
  });

  it("a corrected name, colour and area reach every day the activity repeats on; times and other activities stay", () => {
    const blocks = [b("a", 6, 600, 660, "قراءه"), b("b", 2, 630, 690, "قراءه ", { color: "coral" }), b("c", 6, 700, 730, "مشي")];
    const fixed = applyToAllDays(blocks, "قراءه", { title: "قراءة", color: "sky", areaId: "culture" });
    expect(fixed.map((x) => [x.title, x.start, x.color ?? null, x.areaId])).toEqual([["قراءة", 600, "sky", "culture"], ["قراءة", 630, "sky", "culture"], ["مشي", 700, null, null]]);
  });

  it("overlapping activities stand side by side, and merge as a group", () => {
    const day = (wd: number) => [b(`a${wd}`, wd, 480, 600), b(`b${wd}`, wd, 540, 660), b(`c${wd}`, wd, 610, 700), b(`d${wd}`, wd, 700, 760)].map((x) => ({ ...x, title: x.id[0]! }));
    const cards = weekCards([...day(6), ...day(0)], WEEK, (x) => x.title);
    expect(cards.map((c) => [c.block.title, c.lane, c.lanes, c.span])).toEqual([["a", 0, 2, 2], ["b", 1, 2, 2], ["c", 0, 2, 2], ["d", 0, 1, 2]]);
  });

  it("a prayer-tied edge crossing its neighbour by a few minutes stops at it; a real overlap stays", () => {
    const tied = { anchor: { end: { prayer: "maghrib" as const, offset: 0 } } };
    expect(settle([b("tied", 6, 1000, 1112, "x", tied), b("next", 6, 1100, 1160)])[0]).toMatchObject({ start: 1000, end: 1100 });
    expect(settle([b("tied", 6, 1000, 1132, "x", tied), b("next", 6, 1100, 1160)])[0]).toMatchObject({ start: 1000, end: 1132 });
    expect(settle([b("fixed", 6, 1000, 1112), b("next", 6, 1100, 1160)])[0]).toMatchObject({ end: 1112 }); // fixed times are never moved
    expect(settle([b("tied", 6, 1090, 1150, "x", { anchor: { start: { prayer: "maghrib", offset: 0 } } }), b("before", 6, 1000, 1100)])[0]).toMatchObject({ start: 1100, end: 1150 });
  });

  it("the time scale fills the column, keeps the order and gives short activities room for their text", () => {
    const items = [{ start: 480, end: 780, need: 8 }, { start: 780, end: 795, need: 8 }, { start: 795, end: 1200, need: 8 }];
    const y = timeScale(items, 480, 1200, 100);
    expect(y(480)).toBe(0);
    expect(y(1200)).toBeCloseTo(100, 3);
    expect(y(795) - y(780)).toBeCloseTo(8, 3); // 15 minutes would be 2 of 100
    expect((y(780) - y(480)) / 300).toBeCloseTo((y(1200) - y(795)) / 405, 5); // the rest stays proportional
    // no short activity: a plain clock
    const even = timeScale([{ start: 480, end: 1200, need: 8 }], 480, 1200, 100);
    expect(even(840)).toBeCloseTo(50, 3);
    // more needs than room: still inside the column, in order
    const many = Array.from({ length: 40 }, (_, i) => ({ start: i * 15, end: i * 15 + 15, need: 8 }));
    const tight = timeScale(many, 0, 1440, 100);
    expect(tight(1440)).toBeCloseTo(100, 3);
    expect(tight(600)).toBeLessThan(tight(1440));
  });
});
