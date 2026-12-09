import { useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { useMemo } from "react";
import { createTasksService } from "./service";
import { MODULE_ID, type Task } from "./types";

export function useTasksService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createTasksService(ctx), [ctx]);
}

/** Live list of all tasks — re-renders automatically on any change. */
export function useAllTasks(): Task[] | undefined {
  const service = useTasksService();
  return useLiveQuery(() => service.repo.list(), [service]);
}
