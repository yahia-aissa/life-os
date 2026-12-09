import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { goalsModule } from "./manifest";
import { createGoalsService, goalProgress, krProgress, paceStatus, projectProgress } from "./service";
import type { Goal } from "./types";

const goal = (over: Partial<Goal> = {}): Goal => ({
  id: "g", title: "قراءة 24 كتاباً", areaId: "learning", why: "", dueDate: "2026-12-31", status: "active", keyResults: [], focus: true, order: 0,
  createdAt: "2026-01-01T09:00:00.000Z", updatedAt: "", deletedAt: null, ...over,
});

describe("goal math", () => {
  it("computes key result and goal progress", () => {
    expect(krProgress({ id: "1", title: "", start: 0, current: 9, target: 24 })).toBeCloseTo(37.5);
    // decreasing targets (weight 90 → 84)
    expect(krProgress({ id: "1", title: "", start: 90, current: 86, target: 84 })).toBeCloseTo(66.7, 0);
    const g = goal({ keyResults: [{ id: "a", title: "", start: 0, current: 5, target: 10 }, { id: "b", title: "", start: 0, current: 10, target: 10 }] });
    expect(goalProgress(g)).toBe(75);
    expect(goalProgress(goal(), [50, 100])).toBe(75);
    expect(projectProgress({ status: "active" } as never, [{ done: true }, { done: false }])).toBe(50);
  });

  it("judges pace against elapsed time", () => {
    expect(paceStatus(goal(), 37.5, "2026-12-10")).toBe("behind"); // 94% of the year gone
    expect(paceStatus(goal(), 90, "2026-12-10")).toBe("on-track");
    expect(paceStatus(goal({ dueDate: null }), 10, "2026-12-10")).toBe("none");
  });
});

describe("goals service", () => {
  it("updates key results and emits completion once", async () => {
    const kernel = await createKernel({ modules: [goalsModule], dbName: `goals-${Math.random()}` });
    const s = createGoalsService(kernel.context("goals"));
    const done: string[] = [];
    kernel.events.on("goals.goal.completed", ({ title }) => { done.push(title); });
    const g = await s.saveGoal({ title: " ختمة ", areaId: "faith", why: "", dueDate: null, keyResults: [{ title: "الأجزاء", start: 0, current: 28, target: 30 }, { title: "  ", start: 0, current: 0, target: 1 }] });
    expect(g.title).toBe("ختمة");
    expect(g.keyResults).toHaveLength(1);
    const g2 = await s.setKeyResult(g, g.keyResults[0]!.id, 30);
    await s.setKeyResult(g2, g.keyResults[0]!.id, 30);
    expect(done).toEqual(["ختمة"]);
    kernel.close();
  });
});
