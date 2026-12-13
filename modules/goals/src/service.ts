import { daysBetween, localDate, uuidv7, type AreaItem, type ModuleContext, type NewEntity } from "@life-os/kernel";
import { GOAL_ENTITY, PROJECT_ENTITY, type Goal, type KeyResult, type Project } from "./types";

export type GoalInput = Omit<NewEntity<Goal>, "order" | "status" | "focus" | "keyResults"> & {
  status?: Goal["status"];
  focus?: boolean;
  keyResults?: Array<Omit<KeyResult, "id"> & { id?: string }>;
};

export function krProgress(kr: KeyResult): number {
  const span = kr.target - kr.start;
  if (span === 0) return kr.current >= kr.target ? 100 : 0;
  return Math.max(0, Math.min(100, ((kr.current - kr.start) / span) * 100));
}

/** Project progress from its linked tasks (done / total). */
export function projectProgress(project: Project, tasks: { done?: boolean }[]): number {
  if (project.status === "done") return 100;
  if (!tasks.length) return 0;
  return (tasks.filter((t) => t.done).length / tasks.length) * 100;
}

/**
 * Goal progress: average of key results when there are any, otherwise the
 * average of its projects' progress.
 */
export function goalProgress(goal: Goal, projectProgresses: number[] = []): number {
  if (goal.status === "done") return 100;
  if (goal.keyResults.length) return goal.keyResults.reduce((s, k) => s + krProgress(k), 0) / goal.keyResults.length;
  if (projectProgresses.length) return projectProgresses.reduce((a, b) => a + b, 0) / projectProgresses.length;
  return 0;
}

/**
 * On track if progress ≥ the share of elapsed time (with a 10-point grace).
 * Without a due date or start reference the goal is considered on track.
 */
export function paceStatus(goal: Goal, progress: number, today = localDate()): "on-track" | "behind" | "done" | "none" {
  if (goal.status === "done" || progress >= 100) return "done";
  if (!goal.dueDate) return "none";
  const start = localDate(new Date(goal.createdAt));
  const total = daysBetween(start, goal.dueDate);
  if (total <= 0) return progress >= 100 ? "done" : "behind";
  const elapsed = Math.min(1, Math.max(0, daysBetween(start, today) / total));
  return progress + 10 >= elapsed * 100 ? "on-track" : "behind";
}

export function createGoalsService(ctx: ModuleContext) {
  const goals = ctx.repository<Goal>("goals", GOAL_ENTITY);
  const projects = ctx.repository<Project>("projects", PROJECT_ENTITY);

  const withIds = (krs: GoalInput["keyResults"] = []): KeyResult[] =>
    krs.filter((k) => k.title.trim()).map((k) => ({ ...k, id: k.id ?? uuidv7(), title: k.title.trim() }));

  return {
    goals,
    projects,

    async saveGoal(input: GoalInput & { id?: string }) {
      const data = { ...input, title: input.title.trim(), keyResults: withIds(input.keyResults) };
      if (input.id) return goals.update(input.id, data);
      return goals.create({ ...data, status: input.status ?? "active", focus: input.focus ?? false, order: await goals.table.count() });
    },

    async setKeyResult(goal: Goal, krId: string, current: number) {
      const keyResults = goal.keyResults.map((k) => (k.id === krId ? { ...k, current } : k));
      const updated = await goals.update(goal.id, { keyResults });
      const progress = goalProgress(updated);
      await ctx.events.emit("goals.goal.progressed", { goalId: goal.id, title: goal.title, progress });
      if (progress >= 100 && goalProgress(goal) < 100) await ctx.events.emit("goals.goal.completed", { goalId: goal.id, title: goal.title });
      return updated;
    },

    async setStatus(goal: Goal, status: Goal["status"]) {
      const updated = await goals.update(goal.id, { status });
      if (status === "done" && goal.status !== "done") await ctx.events.emit("goals.goal.completed", { goalId: goal.id, title: goal.title });
      return updated;
    },

    toggleFocus: (goal: Goal) => goals.update(goal.id, { focus: !goal.focus }),

    async saveProject(input: { id?: string; goalId: string | null; title: string; status?: Project["status"]; dueDate?: string | null }) {
      const data = { goalId: input.goalId, title: input.title.trim(), status: input.status ?? "next", dueDate: input.dueDate ?? null };
      if (input.id) return projects.update(input.id, data);
      return projects.create({ ...data, order: await projects.table.count() });
    },

    removeGoal: (id: string) => goals.remove(id),
    removeProject: (id: string) => projects.remove(id),
  };
}

export type GoalsService = ReturnType<typeof createGoalsService>;

/**
 * Goals and projects as life-area items: a goal belongs to its area, a project
 * to its goal's area. Only goals with key results are "measurable" (progress);
 * dropped goals are left out.
 */
export function goalsAreaItems(goals: Goal[], projects: Project[]): Omit<AreaItem, "via">[] {
  const live = goals.filter((g) => !g.deletedAt && g.status !== "dropped");
  const byId = new Map(live.map((g) => [g.id, g]));
  const out: Omit<AreaItem, "via">[] = [];
  for (const g of live) {
    if (!g.areaId) continue;
    out.push({
      areaId: g.areaId, type: GOAL_ENTITY, id: g.id, title: g.title, icon: "goals", path: "/goals", subtitle: "هدف",
      status: g.status, done: g.status === "done", progress: g.keyResults.length ? Math.round(goalProgress(g)) : null, date: g.dueDate ?? undefined,
    });
  }
  for (const p of projects) {
    const goal = p.goalId ? byId.get(p.goalId) : undefined;
    if (p.deletedAt || !goal?.areaId) continue;
    out.push({ areaId: goal.areaId, type: PROJECT_ENTITY, id: p.id, title: p.title, icon: "layers", path: "/goals", subtitle: `مشروع · ${goal.title}`, status: p.status, done: p.status === "done", date: p.dueDate ?? undefined });
  }
  return out;
}
