import { localDate } from "@life-os/kernel";
import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createQuranService } from "./service";
import { summarize } from "./summary";
import { MODULE_ID } from "./types";

export function useQuranService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createQuranService(ctx), [ctx]);
}

/** All Quran records + their summary, read once per page (children receive it as props). */
export function useQuranData() {
  const service = useQuranService();
  const data = useLiveQuery(async () => {
    const [segments, sessions, khatmas, settings] = await Promise.all([service.listSegments(), service.listSessions(), service.listKhatmas(), service.getSettings()]);
    return { segments, sessions, khatmas, settings, summary: summarize(segments, sessions, khatmas, localDate()) };
  }, [service]);
  return { service, data };
}
export type QuranData = NonNullable<ReturnType<typeof useQuranData>["data"]>;
