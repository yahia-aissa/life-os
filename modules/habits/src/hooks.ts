import { addDays } from "@life-os/kernel";
import { useModuleContext, useSharedLiveQuery } from "@life-os/kernel/react";
import { useMemo } from "react";
import { indexLogs } from "./engine";
import { createRoutineService } from "./routineService";
import { createHabitsService } from "./service";
import { MODULE_ID } from "./types";

const EMPTY_IDX = indexLogs([]);

export function useHabitsService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createHabitsService(ctx), [ctx]);
}

/**
 * All live habit data, re-rendered on any change. Every screen (page, Today,
 * detail) reads this same source and the same engine.
 */
export function useHabitsData() {
  const service = useHabitsService();
  // one query (and one log index) for every component on the screen (AUD-03)
  const ctx = useModuleContext(MODULE_ID);
  const data = useSharedLiveQuery(ctx, "habits", async () => {
    const [all, logs, templates] = await Promise.all([service.listHabits({ includeArchived: true }), service.logs.list(), service.listTemplates()]);
    return { all, habits: all.filter((h) => h.status !== "archived" && h.status !== "stopped"), logs, templates, idx: indexLogs(logs) };
  });
  return { service, data, idx: data?.idx ?? EMPTY_IDX };
}

export function useRoutineService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createRoutineService(ctx), [ctx]);
}

/**
 * Routines, their sessions and templates, with the habits and logs a step
 * may point to. The routine page, its detail, the runner and the Today widget
 * all read this one source — the same session rows everywhere.
 */
/** Routines, sessions and templates only (no habit logs) — shared by every component. */
export function useRoutineList() {
  const service = useRoutineService();
  const ctx = useModuleContext(MODULE_ID);
  const data = useSharedLiveQuery(ctx, "routines", async () => {
    const [all, sessions, templates] = await Promise.all([service.listRoutines({ includeArchived: true }), service.listSessions(), service.listRoutineTemplates()]);
    return { all, routines: all.filter((x) => x.status !== "archived"), sessions, templates };
  });
  return { service, data };
}

/**
 * Today's view of the habits: the habits and only the last six weeks of logs
 * (a day's state and its week/month quota) — no history read (AUD-03).
 * Not for streaks or statistics: those use `useHabitsData`.
 */
export function useRecentHabitsData(today: string) {
  const service = useHabitsService();
  const ctx = useModuleContext(MODULE_ID);
  const from = addDays(today, -45);
  const data = useSharedLiveQuery(ctx, `habits-recent:${from}`, async () => {
    const [all, idx] = await Promise.all([service.listHabits({ includeArchived: true }), service.recentIndex(from)]);
    return { all, habits: all.filter((h) => h.status !== "archived" && h.status !== "stopped"), idx };
  });
  return { service, data, idx: data?.idx ?? EMPTY_IDX };
}

export function useRoutinesData() {
  // habits, logs and their index come from the habits query (one read for both, AUD-03)
  const { service: habits, data: h } = useHabitsData();
  const { service, data: r } = useRoutineList();
  const data = useMemo(() => (r && h ? { ...r, habits: h.all, logs: h.logs } : undefined), [r, h]);
  return { service, habitsService: habits, data, idx: h?.idx ?? EMPTY_IDX };
}
