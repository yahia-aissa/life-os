import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createJournalService } from "./service";
import { MODULE_ID } from "./types";

export function useJournalService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createJournalService(ctx), [ctx]);
}

export function useJournalEntries() {
  const service = useJournalService();
  const entries = useLiveQuery(() => service.entries.list(), [service]);
  return { service, entries };
}
