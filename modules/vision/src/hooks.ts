import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createVisionService, EMPTY_STATEMENT } from "./service";
import { MODULE_ID } from "./types";

export function useVisionService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createVisionService(ctx), [ctx]);
}

/** The statement (or an empty one); undefined while loading. */
export function useStatement() {
  const service = useVisionService();
  const statement = useLiveQuery(async () => (await service.get()) ?? { ...EMPTY_STATEMENT }, [service]);
  return { service, statement };
}
