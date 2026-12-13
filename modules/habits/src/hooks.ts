import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { indexLogs } from "./engine";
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
    const [all, logs, routines, runs, templates] = await Promise.all([
      service.listHabits({ includeArchived: true }),
      service.logs.list(),
      service.routines.list(),
      service.runs.list(),
      service.listTemplates(),
    ]);
    return {
      all,
      habits: all.filter((h) => h.status !== "archived" && h.status !== "stopped"),
      logs,
      routines: routines.sort((a, b) => a.order - b.order),
      runs,
      templates,
    };
  }, [service]);
  const idx = useMemo(() => indexLogs(data?.logs ?? []), [data?.logs]);
  return { service, data, idx };
}
