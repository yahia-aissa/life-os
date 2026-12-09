import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { indexLogs } from "./logic";
import { createHabitsService } from "./service";
import { MODULE_ID } from "./types";

export function useHabitsService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createHabitsService(ctx), [ctx]);
}

/** All live habit data, re-rendered on any change. */
export function useHabitsData() {
  const service = useHabitsService();
  const data = useLiveQuery(async () => {
    const [habits, logs, routines, runs] = await Promise.all([
      service.habits.list((h) => !h.archivedAt),
      service.logs.list(),
      service.routines.list(),
      service.runs.list(),
    ]);
    return { habits: habits.sort((a, b) => a.order - b.order), logs, routines: routines.sort((a, b) => a.order - b.order), runs };
  }, [service]);
  const idx = useMemo(() => indexLogs(data?.logs ?? []), [data?.logs]);
  return { service, data, idx };
}
