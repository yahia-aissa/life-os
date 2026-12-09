import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { learningModule } from "./manifest";
import { booksFinishedIn, createLearningService, minutesIn, readingPace } from "./service";

describe("learning service", () => {
  it("tracks reading sessions, progress and finishing a book", async () => {
    const kernel = await createKernel({ modules: [learningModule], dbName: `learn-${Math.random()}` });
    const s = createLearningService(kernel.context("learning"));
    const finished: string[] = [];
    kernel.events.on("learning.resource.finished", ({ title }) => { finished.push(title); });

    const book = await s.addResource({ kind: "book", title: "العادات الذرية", total: 320 });
    expect(book.status).toBe("want");
    const b1 = await s.logResourceSession(book, 30, 40, "2026-12-08");
    expect(b1).toMatchObject({ progress: 40, status: "active" });
    const b2 = await s.logResourceSession(b1, 20, 30, "2026-12-09"); // going backwards never reduces progress
    expect(b2.progress).toBe(40);
    const b3 = await s.logResourceSession(b2, 300, 999, "2026-12-10");
    expect(b3).toMatchObject({ progress: 320, status: "done" });
    expect(finished).toEqual(["العادات الذرية"]);

    const sessions = await s.sessions.list();
    expect(sessions.map((x) => x.units)).toEqual([40, 0, 280]);
    expect(minutesIn(sessions, "2026-12-09", "2026-12-10")).toBe(320);
    expect(booksFinishedIn(await s.resources.list(), new Date().toISOString().slice(0, 4))).toHaveLength(1);
    kernel.close();
  });

  it("computes the reading pace for the yearly target", () => {
    expect(readingPace(9, 24, "2026-12-10")).toMatchObject({ remaining: 15, weeksLeft: 3, perWeek: 5 });
    expect(readingPace(24, 24, "2026-06-01")).toBeNull();
  });
});
