import { describe, expect, it } from "vitest";
import { areaShares, bestWeekday, biggestChanges, buckets, previousPeriod } from "./logic";

describe("analytics logic", () => {
  it("builds buckets for each range, oldest first", () => {
    const w = buckets("week", "2026-12-10");
    expect(w.from).toBe("2026-12-04");
    expect(w.buckets).toHaveLength(7);
    expect(w.buckets.at(-1)).toMatchObject({ from: "2026-12-10", label: "الخميس" });

    const q = buckets("quarter", "2026-12-10");
    expect(q.buckets).toHaveLength(13);
    expect(q.buckets.at(-1)).toMatchObject({ from: "2026-12-05", to: "2026-12-10" });

    const y = buckets("year", "2026-12-10");
    expect(y.buckets).toHaveLength(12);
    expect(y.buckets[0]!.from).toBe("2026-01-01");
    expect(y.buckets.at(-1)).toMatchObject({ from: "2026-12-01", to: "2026-12-10" });
  });

  it("finds the previous period of equal length", () => {
    expect(previousPeriod("2026-12-04", "2026-12-10")).toEqual({ from: "2026-11-27", to: "2026-12-03" });
  });

  it("computes attention shares by area", () => {
    expect(areaShares([{ id: "a", label: "", icon: "", value: 1, format: "count", byArea: { work: 3, health: 1 } }, { id: "b", label: "", icon: "", value: 1, format: "count", byArea: { work: 1 } }])).toEqual({ work: 80, health: 20 });
  });

  it("finds the biggest improvement and decline, respecting direction", () => {
    const m = (id: string, value: number, higherIsBetter = true) => ({ id, label: id, icon: "", value, format: "count" as const, higherIsBetter });
    const { up, down } = biggestChanges([m("done", 20), m("overdue", 6, false), m("same", 5)], [m("done", 10), m("overdue", 2, false), m("same", 5)]);
    expect(up?.metric.id).toBe("done");
    expect(down?.metric.id).toBe("overdue");
  });

  it("finds the most productive weekday", () => {
    const daily = Array.from({ length: 28 }, (_, i) => {
      const date = new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10);
      return { date, value: new Date(`${date}T12:00:00Z`).getUTCDay() === 2 ? 6 : 2 };
    });
    expect(bestWeekday(daily)?.weekday).toBe(2);
  });
});
