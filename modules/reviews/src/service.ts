import { addDays, startOfWeek, type Metric, type ModuleContext } from "@life-os/kernel";
import type { Period, Review } from "./types";

export function periodRange(period: Period, day: string): { start: string; end: string } {
  if (period === "weekly") {
    const start = startOfWeek(day);
    return { start, end: addDays(start, 6) };
  }
  const start = `${day.slice(0, 7)}-01`;
  const [y, m] = [Number(day.slice(0, 4)), Number(day.slice(5, 7))];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { start, end: `${day.slice(0, 7)}-${String(last).padStart(2, "0")}` };
}

export function previousRange(period: Period, start: string) {
  return periodRange(period, addDays(start, -1));
}

/**
 * Which review is "due" today: the weekly review opens from Thursday of the
 * current week; before that, last week's review is due if it wasn't done.
 */
export function dueReview(reviews: Review[], today: string): { period: Period; start: string; end: string } | null {
  const done = (period: Period, start: string) => reviews.some((r) => r.period === period && r.start === start && r.status === "done");
  const week = periodRange("weekly", today);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay(); // 4 = Thursday
  const thisWeekOpen = weekday === 4 || weekday === 5; // Thu/Fri close the Saturday-based week
  if (thisWeekOpen && !done("weekly", week.start)) return { period: "weekly", ...week };
  const last = previousRange("weekly", week.start);
  if (!thisWeekOpen && !done("weekly", last.start)) return { period: "weekly", ...last };
  const month = periodRange("monthly", today);
  if (today >= addDays(month.end, -2) && !done("monthly", month.start)) return { period: "monthly", ...month };
  return null;
}

export function delta(current: Metric, previous: Metric | undefined): number | null {
  if (current.value === null || !previous || previous.value === null) return null;
  return current.value - previous.value;
}

export function createReviewsService(ctx: ModuleContext) {
  const reviews = ctx.repository<Review>("reviews", "review");

  const find = (period: Period, start: string) =>
    reviews.table.where("[period+start]").equals([period, start]).filter((r) => r.deletedAt === null).first();

  return {
    reviews,
    find,

    async open(period: Period, start: string, end: string) {
      return (await find(period, start)) ?? reviews.create({ period, start, end, status: "draft", step: 0, answers: {}, metrics: [], highlights: [], priorities: [], aiSummary: null });
    },

    update: (id: string, patch: Partial<Pick<Review, "step" | "answers" | "priorities" | "aiSummary">>) => reviews.update(id, patch),

    async complete(review: Review, metrics: Metric[], highlights: string[]) {
      const done = await reviews.update(review.id, { status: "done", metrics, highlights });
      await ctx.events.emit("reviews.review.completed", { reviewId: review.id, period: review.period, start: review.start });
      return done;
    },
  };
}

export type ReviewsService = ReturnType<typeof createReviewsService>;

/** Metrics grouped by their module, in the order modules report them. */
export function byModule<T extends { moduleId: string }>(metrics: T[]): [string, T[]][] {
  const groups = new Map<string, T[]>();
  for (const m of metrics) groups.set(m.moduleId, [...(groups.get(m.moduleId) ?? []), m]);
  return [...groups];
}
/** Up to `n` tiles: first each module's first indicator, then the rest in order — no module is crowded out (AUD-04). */
export function topMetrics<T extends { id: string; moduleId: string }>(metrics: T[], n: number): T[] {
  const firsts = byModule(metrics).map(([, list]) => list[0]!);
  const rest = metrics.filter((m) => !firsts.includes(m));
  return [...firsts, ...rest].slice(0, n);
}
