import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { reviewsModule } from "./manifest";
import { createReviewsService, dueReview, periodRange, previousRange } from "./service";
import type { Review } from "./types";

describe("periods", () => {
  it("computes week and month ranges", () => {
    expect(periodRange("weekly", "2026-12-10")).toEqual({ start: "2026-12-05", end: "2026-12-11" });
    expect(periodRange("monthly", "2026-02-14")).toEqual({ start: "2026-02-01", end: "2026-02-28" });
    expect(previousRange("weekly", "2026-12-05")).toEqual({ start: "2026-11-28", end: "2026-12-04" });
  });

  it("knows which review is due", () => {
    const r = (period: Review["period"], start: string): Review => ({ id: start, period, start, end: "", status: "done", step: 0, answers: {}, metrics: [], highlights: [], priorities: [], aiSummary: null, createdAt: "", updatedAt: "", deletedAt: null });
    // Thursday → this week's review
    expect(dueReview([], "2026-12-10")).toMatchObject({ period: "weekly", start: "2026-12-05" });
    // Monday, last week not done → last week
    expect(dueReview([], "2026-12-07")).toMatchObject({ period: "weekly", start: "2026-11-28" });
    // Monday, last week done → nothing
    expect(dueReview([r("weekly", "2026-11-28")], "2026-12-07")).toBeNull();
    // end of month, week done → monthly
    expect(dueReview([r("weekly", "2026-12-19"), r("weekly", "2026-12-26")], "2026-12-30")).toMatchObject({ period: "monthly", start: "2026-12-01" });
  });
});

describe("reviews service", () => {
  it("opens one review per period and completes it", async () => {
    const kernel = await createKernel({ modules: [reviewsModule], dbName: `rev-${Math.random()}` });
    const s = createReviewsService(kernel.context("reviews"));
    const events: string[] = [];
    kernel.events.on("reviews.review.completed", ({ start }) => { events.push(start); });
    const a = await s.open("weekly", "2026-12-05", "2026-12-11");
    const b = await s.open("weekly", "2026-12-05", "2026-12-11");
    expect(a.id).toBe(b.id);
    await s.update(a.id, { answers: { x: "جيد" } });
    const done = await s.complete(a, [{ id: "m", label: "m", icon: "x", value: 1, format: "count" }], ["فوز"]);
    expect(done).toMatchObject({ status: "done", highlights: ["فوز"], answers: { x: "جيد" } });
    expect(events).toEqual(["2026-12-05"]);
    kernel.close();
  });
});
