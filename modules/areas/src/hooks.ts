import { useKernel, useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createAreasService } from "./service";
import { MODULE_ID } from "./types";

export function useAreasService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createAreasService(ctx), [ctx]);
}

/** All wheel ratings, newest first (undefined while loading). */
export function useAssessments() {
  const service = useAreasService();
  return useLiveQuery(() => service.list(), [service]);
}

/** Every item that belongs to an area, from all modules (live). */
export function useAreaItems() {
  const kernel = useKernel();
  return useLiveQuery(() => kernel.areaItems(), [kernel]);
}
