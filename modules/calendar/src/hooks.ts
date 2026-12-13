import { useKernel, useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useEffect, useMemo, useState } from "react";
import { createCalendarService, DEFAULT_SETTINGS } from "./service";
import { MODULE_ID, type CalendarSettings } from "./types";

export function useCalendarService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createCalendarService(ctx), [ctx]);
}

const FALLBACK = { id: "settings", createdAt: "", updatedAt: "", deletedAt: null, ...DEFAULT_SETTINGS } as CalendarSettings;

/**
 * Everything drawn for [from, to]: this module's events and blocks (expanded),
 * plus the dated items of other modules (tasks due, goal deadlines…) from the
 * kernel agenda — read live, never copied.
 */
export function useCalendarData(from: string, to: string) {
  const service = useCalendarService();
  const kernel = useKernel();
  const data = useLiveQuery(async () => {
    const [{ events, exceptions, occ }, settings, agenda] = await Promise.all([service.load(from, to), service.getSettings(), kernel.agenda(from, to)]);
    return { events, exceptions, occ, settings, agenda: agenda.filter((a) => !a.key.startsWith("event:")) };
  }, [service, kernel, from, to]);
  return { service, data, settings: data?.settings ?? FALLBACK };
}

export function useSettings() {
  const service = useCalendarService();
  return useLiveQuery(() => service.getSettings(), [service]) ?? FALLBACK;
}

/** Current minute of the day, refreshed every 30 s. */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

/** Ticks every second while `on` (live timer display). */
export function useTick(on: boolean): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}
