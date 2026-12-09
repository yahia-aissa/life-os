import type { EntityInfo } from "@life-os/kernel";
import { useKernel, useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createGoalsService, goalProgress, projectProgress } from "./service";
import { GOAL_ENTITY, MODULE_ID, PROJECT_ENTITY, type Goal, type Project } from "./types";

export interface ProjectView {
  project: Project;
  tasks: EntityInfo[];
  progress: number;
}

export interface GoalView {
  goal: Goal;
  projects: ProjectView[];
  linked: Array<{ linkId: string; info: EntityInfo }>;
  progress: number;
}

export function useGoalsService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createGoalsService(ctx), [ctx]);
}

export function useGoalsData() {
  const service = useGoalsService();
  const kernel = useKernel();
  const data = useLiveQuery(async () => {
    const [goals, projects] = await Promise.all([service.goals.list(), service.projects.list()]);
    const resolve = async (ref: { type: string; id: string }) => kernel.entities.resolve(ref);

    const projectViews = new Map<string, ProjectView>();
    for (const p of projects) {
      const links = await kernel.links.to({ type: PROJECT_ENTITY, id: p.id }, "belongs");
      const tasks = (await Promise.all(links.map((l) => resolve({ type: l.sourceType, id: l.sourceId })))).filter((x): x is EntityInfo => !!x);
      projectViews.set(p.id, { project: p, tasks, progress: projectProgress(p, tasks) });
    }

    const views: GoalView[] = [];
    for (const g of goals) {
      const ref = { type: GOAL_ENTITY, id: g.id };
      const links = [...(await kernel.links.to(ref)), ...(await kernel.links.from(ref))];
      const linked = (
        await Promise.all(
          links.map(async (l) => {
            const other = l.sourceType === GOAL_ENTITY && l.sourceId === g.id ? { type: l.targetType, id: l.targetId } : { type: l.sourceType, id: l.sourceId };
            const info = await resolve(other);
            return info ? { linkId: l.id, info } : null;
          }),
        )
      ).filter((x): x is { linkId: string; info: EntityInfo } => !!x);
      const ps = projects.filter((p) => p.goalId === g.id).sort((a, b) => a.order - b.order).map((p) => projectViews.get(p.id)!);
      views.push({ goal: g, projects: ps, linked, progress: goalProgress(g, ps.map((p) => p.progress)) });
    }
    const looseProjects = projects.filter((p) => !p.goalId || !goals.some((g) => g.id === p.goalId)).map((p) => projectViews.get(p.id)!);
    return { views: views.sort((a, b) => Number(b.goal.focus) - Number(a.goal.focus) || a.goal.order - b.goal.order), looseProjects };
  }, [service, kernel]);
  return { service, kernel, data };
}
