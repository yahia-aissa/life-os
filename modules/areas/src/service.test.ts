import { createKernel, mergeAreas, type AreaItem, type AreaRow } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { areasModule } from "./manifest";
import { areaStats, averageScore, cleanAssessment, compareAssessments, createAreasService, itemsOfArea, latestScore, scoreSeries } from "./service";
import type { Assessment } from "./types";

const at = (date: string, scores: Record<string, number>, createdAt = `${date}T10:00:00.000Z`): Assessment => ({
  id: `${date}-${createdAt}`, date, period: "monthly", scores, notes: {}, note: "", createdAt, updatedAt: createdAt, deletedAt: null,
});
const item = (p: Partial<AreaItem> & Pick<AreaItem, "type" | "id">): AreaItem => ({ areaId: "work", title: p.id, icon: "x", path: "/", via: "direct", ...p });

describe("assessments", () => {
  it("keeps whole scores between 1 and 10 and drops empty notes", () => {
    const c = cleanAssessment({ period: "weekly", date: "2026-12-01", scores: { a: 11, b: 0, c: 6.6, d: null, e: Number.NaN }, notes: { a: "  ", b: " جيد " }, note: " x " });
    expect(c).toEqual({ date: "2026-12-01", period: "weekly", scores: { a: 10, b: 1, c: 7 }, notes: { b: "جيد" }, note: "x" });
  });

  it("finds the latest score, the series and the changes", () => {
    const list = [at("2026-10-01", { work: 4, faith: 7 }), at("2026-12-01", { work: 6 }), at("2026-11-01", { work: 5, faith: 8 })];
    expect(latestScore(list, "work")).toEqual({ score: 6, date: "2026-12-01", previous: 5 });
    expect(latestScore(list, "faith")).toEqual({ score: 8, date: "2026-11-01", previous: 7 });
    expect(latestScore(list, "money")).toBeNull();
    expect(scoreSeries(list, "work").map((s) => s.score)).toEqual([4, 5, 6]);
    expect(compareAssessments(list[1]!, list[2]!)).toEqual({ work: 1 });
    expect(averageScore(list[2]!)).toBe(6.5);
    expect(averageScore({ scores: {} })).toBeNull();
  });

  it("saves through the service and refuses an empty rating", async () => {
    const kernel = await createKernel({ modules: [areasModule], dbName: `areas-mod-${Date.now()}` });
    const service = createAreasService(kernel.context("areas"));
    const events: string[] = [];
    kernel.events.on("areas.assessment.saved", ({ period }) => { events.push(period); });
    await expect(service.saveAssessment({ period: "custom", scores: {} })).rejects.toThrow();
    const a = await service.saveAssessment({ period: "custom", date: "2026-12-10", scores: { work: 7 } });
    await service.saveAssessment({ id: a.id, period: "weekly", date: "2026-12-10", scores: { work: 8 } });
    const list = await service.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ period: "weekly", scores: { work: 8 } });
    expect(events).toEqual(["custom", "weekly"]);
    await service.remove(a.id);
    expect(await service.list()).toHaveLength(0);
    kernel.close();
  });
});

describe("area items and stats", () => {
  const row = (p: Partial<AreaRow> & { id: string }): AreaRow => ({ name: p.id, icon: "x", order: 0, hidden: false, createdAt: "", updatedAt: "", deletedAt: null, ...p });
  const areas = mergeAreas([row({ id: "bakka", parentId: "work" })]);

  it("rolls up sub-areas once per item, or not", () => {
    const items = [item({ type: "task", id: "t1" }), item({ type: "task", id: "t2", areaId: "bakka" }), item({ type: "task", id: "t1", areaId: "bakka", via: "link" }), item({ type: "task", id: "t3", areaId: "faith" })];
    expect(itemsOfArea(items, areas, "work").map((i) => i.id)).toEqual(["t1", "t2"]);
    expect(itemsOfArea(items, areas, "work", false).map((i) => i.id)).toEqual(["t1"]);
  });

  it("counts only what exists", () => {
    const stats = areaStats([
      item({ type: "goal", id: "g1", status: "active", progress: 40 }),
      item({ type: "goal", id: "g2", status: "active", progress: null }),
      item({ type: "goal", id: "g3", status: "done", done: true, progress: 100 }),
      item({ type: "goal", id: "g4", status: "paused", progress: 90 }),
      item({ type: "project", id: "p1", done: false }),
      item({ type: "task", id: "t1" }), item({ type: "task", id: "t2", done: true }),
      item({ type: "habit", id: "h1" }), item({ type: "routine", id: "r1" }),
      item({ type: "event", id: "e1" }), item({ type: "note", id: "n1" }), item({ type: "resource", id: "b1" }),
    ]);
    expect(stats).toEqual({
      goalsActive: 2, goalsDone: 1, projects: 1, projectsOpen: 1, tasksOpen: 1, tasksDone: 1, habits: 1, routines: 1,
      events: 1, notes: 1, other: 1, measurableProgress: 40, measurableGoals: 1,
    });
    expect(areaStats([]).measurableProgress).toBeNull();
  });

  it("gives the assistant areas, items and the wheel, and links items", async () => {
    const kernel = await createKernel({ modules: [areasModule], dbName: `areas-ai-${Date.now()}` });
    const service = createAreasService(kernel.context("areas"));
    await service.saveAssessment({ period: "monthly", date: "2026-12-01", scores: { faith: 8 } });
    const overview = await kernel.runTool<{ id: string; satisfaction: { score: number } | null }[]>("areas_overview", {});
    expect(overview).toHaveLength(10);
    expect(overview.find((a) => a.id === "faith")?.satisfaction?.score).toBe(8);
    expect(overview.find((a) => a.id === "work")?.satisfaction).toBeNull();
    await kernel.runTool("areas_link_item", { areaId: "faith", type: "area", id: "talents" });
    expect(await kernel.areas.linkedAreas({ type: "area", id: "talents" })).toEqual(["faith"]);
    const items = await kernel.runTool<{ items: { id: string }[] }>("areas_items", { areaId: "faith" });
    expect(items.items.map((i) => i.id)).toEqual(["talents"]);
    await expect(kernel.runTool("areas_items", { areaId: "nope" })).rejects.toThrow();
    kernel.close();
  });
});
