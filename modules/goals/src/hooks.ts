import type { EntityInfo } from "@life-os/kernel";
import { useKernel, useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useCallback, useMemo, useState } from "react";
import { projectProgress } from "./engine";
import { DEFAULT_FILTERS, type Filters, type SortKey, type ViewMode } from "./query";
import { createGoalsService } from "./service";
import { GOAL_ENTITY, MODULE_ID, PROJECT_ENTITY, type Project } from "./types";

export function useGoalsService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createGoalsService(ctx), [ctx]);
}

/** Everything the goals pages share: goals (archived included), the engine, seasons and period rows. */
export function useGoalsData() {
  const service = useGoalsService();
  const data = useLiveQuery(async () => {
    const [{ goals, engine }, rows, projects] = await Promise.all([service.loadEngine(), service.periodRows(), service.projects.list()]);
    const seasons = rows.filter((r) => r.kind === "season" && !r.archivedAt).sort((a, b) => a.start.localeCompare(b.start));
    return { goals, engine, rows, seasons, projects };
  }, [service]);
  return { service, data };
}
export type GoalsData = NonNullable<ReturnType<typeof useGoalsData>["data"]>;

export interface ProjectView {
  project: Project;
  tasks: EntityInfo[];
  progress: number | null;
}

/** Linked things of one goal, read live from the modules that own them (no copies). */
export function useGoalLinks(goalId: string | null) {
  const service = useGoalsService();
  const kernel = useKernel();
  return useLiveQuery(async () => {
    if (!goalId) return null;
    const ref = { type: GOAL_ENTITY, id: goalId };
    const projects = (await service.projects.list((p) => p.goalId === goalId)).sort((a, b) => a.order - b.order);
    const projectViews: ProjectView[] = [];
    for (const p of projects) {
      const links = await kernel.links.to({ type: PROJECT_ENTITY, id: p.id }, "belongs");
      const tasks = (await Promise.all(links.map((l) => kernel.entities.resolve({ type: l.sourceType, id: l.sourceId })))).filter((x): x is EntityInfo => !!x);
      projectViews.push({ project: p, tasks, progress: projectProgress(p, tasks) });
    }
    const resolveAll = async (links: { id: string; sourceType: string; sourceId: string; targetType: string; targetId: string }[], side: "source" | "target") =>
      (
        await Promise.all(
          links.map(async (l) => {
            const other = side === "source" ? { type: l.sourceType, id: l.sourceId } : { type: l.targetType, id: l.targetId };
            const info = await kernel.entities.resolve(other);
            return info ? { linkId: l.id, info } : null;
          }),
        )
      ).filter((x): x is { linkId: string; info: EntityInfo } => !!x);
    // things that serve this goal (tasks, habits, notes…) and what this goal serves (vision, values, roles)
    const incoming = await resolveAll(await kernel.links.to(ref), "source");
    const outgoing = await resolveAll(await kernel.links.from(ref), "target");
    return {
      projects: projectViews,
      tasks: incoming.filter((x) => x.info.type === "task"),
      habits: incoming.filter((x) => x.info.type === "habit" || x.info.type === "routine"),
      others: incoming.filter((x) => !["task", "habit", "routine", GOAL_ENTITY, PROJECT_ENTITY].includes(x.info.type)),
      serves: outgoing,
    };
  }, [goalId, service, kernel]);
}

/** A preference kept on this device (view mode, filters, sort, focus limit). */
export function usePref<T>(key: string, initial: T): [T, (v: T) => void] {
  const full = `life-os.goals.${key}`;
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(full);
      if (!raw) return initial;
      const parsed = JSON.parse(raw) as T;
      return typeof initial === "object" && initial !== null && !Array.isArray(initial) ? { ...initial, ...parsed } : parsed;
    } catch {
      return initial;
    }
  });
  const set = useCallback(
    (v: T) => {
      setValue(v);
      try {
        localStorage.setItem(full, JSON.stringify(v));
      } catch {
        /* private mode: keep it in memory */
      }
    },
    [full],
  );
  return [value, set];
}

export interface ViewPrefs {
  mode: ViewMode;
  sort: SortKey;
  filters: Filters;
  focusLimit: number;
}
export const DEFAULT_PREFS: ViewPrefs = { mode: "grid", sort: "order", filters: DEFAULT_FILTERS, focusLimit: 3 };

/** Every project with its tasks and progress, read live from their sources. */
export function useProjects() {
  const service = useGoalsService();
  const kernel = useKernel();
  return useLiveQuery(async () => {
    const projects = (await service.projects.list()).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));
    const out: ProjectView[] = [];
    for (const p of projects) {
      const links = await kernel.links.to({ type: PROJECT_ENTITY, id: p.id }, "belongs");
      const tasks = (await Promise.all(links.map((l) => kernel.entities.resolve({ type: l.sourceType, id: l.sourceId })))).filter((x): x is EntityInfo => !!x);
      out.push({ project: p, tasks, progress: projectProgress(p, tasks) });
    }
    return out;
  }, [service, kernel]);
}
