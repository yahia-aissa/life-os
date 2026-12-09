import { useKernel, useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createCalendarService, DEFAULT_SETTINGS } from "./service";
import { MODULE_ID } from "./types";

export function useCalendarService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createCalendarService(ctx), [ctx]);
}

export function useCalendarData(from: string, to: string) {
  const service = useCalendarService();
  const kernel = useKernel();
  const data = useLiveQuery(async () => {
    const [events, settings, agenda] = await Promise.all([service.events.list(), service.getSettings(), kernel.agenda(from, to)]);
    return { events, settings, agenda: agenda.filter((a) => !a.key.startsWith("event:")) };
  }, [service, kernel, from, to]);
  return { service, data, settings: data?.settings ?? { ...DEFAULT_SETTINGS } };
}
