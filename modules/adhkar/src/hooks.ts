import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createAdhkarService } from "./service";
import { MODULE_ID } from "./types";

export function useAdhkarService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createAdhkarService(ctx), [ctx]);
}

/** Favorites, personal duas and settings, read once per page. */
export function useAdhkarData() {
  const service = useAdhkarService();
  const data = useLiveQuery(async () => {
    const [favorites, duas, settings] = await Promise.all([service.listFavorites(), service.listDuas(), service.getSettings()]);
    return { favorites, duas, settings };
  }, [service]);
  return { service, data };
}
export type AdhkarData = NonNullable<ReturnType<typeof useAdhkarData>["data"]>;
