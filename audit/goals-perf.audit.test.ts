/** Phase-A audit: cost of the goals engine load (linked work) with 100 projects / 3000 tasks / 300 goals. */
import { createKernel } from "../packages/kernel/src";
import { it } from "vitest";
import { goalsModule } from "../modules/goals/src";
import { createGoalsService } from "../modules/goals/src/service";
import { planningModule } from "../modules/planning/src";

it("goals loadEngine timing", async () => {
  const kernel = await createKernel({ modules: [planningModule, goalsModule], dbName: `gp-${Math.random()}` });
  const g = createGoalsService(kernel.context("goals"));
  const now = new Date().toISOString();
  const b = () => ({ id: crypto.randomUUID(), createdAt: now, updatedAt: now, deletedAt: null });
  const goals = Array.from({ length: 300 }, (_, i) => ({ ...b(), title: `g${i}`, measure: "linked", status: "active", order: i, parentId: null }));
  const projects = Array.from({ length: 100 }, (_, i) => ({ ...b(), goalId: goals[i]!.id, title: `p${i}`, status: "active", dueDate: null, order: i }));
  const tasks = Array.from({ length: 3000 }, (_, i) => ({ ...b(), title: `t${i}`, status: i % 3 ? "done" : "todo", priority: 3, dueDate: null, completedAt: null, tags: [] }));
  await kernel.db.table("goals_goals").bulkPut(goals);
  await kernel.db.table("goals_projects").bulkPut(projects);
  await kernel.db.table("planning_tasks").bulkPut(tasks);
  await kernel.db.table("core_links").bulkPut(tasks.map((t, i) => ({ id: crypto.randomUUID(), sourceType: "task", sourceId: t.id, targetType: "project", targetId: projects[i % 100]!.id, relation: "belongs", createdAt: now })));
  let t = performance.now();
  await g.linkedWork();
  console.log(`[perf] goals linkedWork: ${Math.round(performance.now() - t)} ms`);
  t = performance.now();
  await g.loadEngine();
  console.log(`[perf] goals loadEngine: ${Math.round(performance.now() - t)} ms`);
});
