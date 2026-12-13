import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { indexLogs } from "./engine";
import { createRoutineService } from "./routineService";
import { createHabitsService } from "./service";
import { MODULE_ID } from "./types";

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
  const data = useLiveQuery(async () => {
    const [all, logs, templates] = await Promise.all([service.listHabits({ includeArchived: true }), service.logs.list(), service.listTemplates()]);
    return { all, habits: all.filter((h) => h.status !== "archived" && h.status !== "stopped"), logs, templates };
  }, [service]);
  const idx = useMemo(() => indexLogs(data?.logs ?? []), [data?.logs]);
  return { service, data, idx };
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
export function useRoutinesData() {
  const service = useRoutineService();
  const habits = useHabitsService();
  const data = useLiveQuery(async () => {
    const [all, sessions, templates, habitList, logs] = await Promise.all([
      service.listRoutines({ includeArchived: true }),
      service.listSessions(),
      service.listRoutineTemplates(),
      habits.listHabits({ includeArchived: true }),
      habits.logs.list(),
    ]);
    return { all, routines: all.filter((r) => r.status !== "archived"), sessions, templates, habits: habitList, logs };
  }, [service, habits]);
  const idx = useMemo(() => indexLogs(data?.logs ?? []), [data?.logs]);
  return { service, habitsService: habits, data, idx };
}
