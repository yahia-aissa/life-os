import { addDays, dayToDate, startOfWeek, WEEKDAY_NAMES, type Metric } from "@life-os/kernel";

export type Range = "week" | "month" | "quarter" | "year";

export interface Bucket {
  from: string;
  to: string;
  label: string;
}

const monthName = (day: string) => new Intl.DateTimeFormat("ar-DZ", { month: "short" }).format(dayToDate(day));

/** The range [from, to] ending today, split into chart buckets (oldest first). */
export function buckets(range: Range, today: string): { from: string; to: string; buckets: Bucket[] } {
  switch (range) {
    case "week": {
      const from = addDays(today, -6);
      return { from, to: today, buckets: Array.from({ length: 7 }, (_, i) => { const d = addDays(from, i); return { from: d, to: d, label: WEEKDAY_NAMES[dayToDate(d).getDay()]! }; }) };
    }
    case "month": {
      const from = addDays(today, -29);
      return { from, to: today, buckets: Array.from({ length: 30 }, (_, i) => { const d = addDays(from, i); return { from: d, to: d, label: String(Number(d.slice(8))) }; }) };
    }
    case "quarter": {
      const lastWeek = startOfWeek(today);
      const list = Array.from({ length: 13 }, (_, i) => {
        const start = addDays(lastWeek, (i - 12) * 7);
        return { from: start, to: i === 12 ? today : addDays(start, 6), label: `${Number(start.slice(8))} ${monthName(start)}` };
      });
      return { from: list[0]!.from, to: today, buckets: list };
    }
    case "year": {
      const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
      const list = Array.from({ length: 12 }, (_, i) => {
        const date = new Date(Date.UTC(y, m - 12 + i, 1));
        const start = date.toISOString().slice(0, 10);
        const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).toISOString().slice(0, 10);
        return { from: start, to: end > today ? today : end, label: monthName(start) };
      });
      return { from: list[0]!.from, to: today, buckets: list };
    }
  }
}

/** The equally long period right before [from, to]. */
export function previousPeriod(from: string, to: string): { from: string; to: string } {
  const len = Math.round((new Date(`${to}T00:00:00Z`).getTime() - new Date(`${from}T00:00:00Z`).getTime()) / 86_400_000) + 1;
  return { from: addDays(from, -len), to: addDays(from, -1) };
}

/** Share of attention per life area (0–100), from all metrics' byArea. */
export function areaShares(metrics: Metric[]): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const m of metrics) for (const [area, v] of Object.entries(m.byArea ?? {})) totals[area] = (totals[area] ?? 0) + v;
  const sum = Object.values(totals).reduce((a, b) => a + b, 0);
  if (!sum) return {};
  return Object.fromEntries(Object.entries(totals).map(([a, v]) => [a, Math.round((v / sum) * 100)]));
}

export interface Change {
  metric: Metric;
  previous: number;
  /** relative change, signed so that positive = better */
  score: number;
}

/** Biggest improvement and biggest decline between two periods. */
export function biggestChanges(current: Metric[], previous: Metric[]): { up: Change | null; down: Change | null } {
  const changes: Change[] = [];
  for (const m of current) {
    const p = previous.find((x) => x.id === m.id);
    if (m.value === null || !p || p.value === null) continue;
    const base = Math.max(Math.abs(p.value), m.format === "percent" ? 10 : m.format === "score" ? 1 : 1);
    const rel = (m.value - p.value) / base;
    changes.push({ metric: m, previous: p.value, score: m.higherIsBetter === false ? -rel : rel });
  }
  const sorted = changes.filter((c) => Math.abs(c.score) >= 0.1).sort((a, b) => b.score - a.score);
  const up = sorted[0] && sorted[0].score > 0 ? sorted[0] : null;
  const last = sorted.at(-1);
  return { up, down: last && last.score < 0 ? last : null };
}

/** Weekday with the highest average of a daily series (needs ≥ 2 weeks of data). */
export function bestWeekday(daily: { date: string; value: number | null }[]): { weekday: number; avg: number } | null {
  const sums = Array.from({ length: 7 }, () => ({ n: 0, total: 0 }));
  for (const d of daily) {
    if (d.value === null) continue;
    const w = dayToDate(d.date).getDay();
    sums[w]!.n++;
    sums[w]!.total += d.value;
  }
  const avgs = sums.map((s, weekday) => ({ weekday, avg: s.n >= 2 ? s.total / s.n : -1 })).filter((s) => s.avg >= 0);
  if (avgs.length < 5) return null;
  const best = avgs.reduce((a, b) => (b.avg > a.avg ? b : a));
  return best.avg > 0 ? best : null;
}
