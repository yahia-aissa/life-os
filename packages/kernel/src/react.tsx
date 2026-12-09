import { createContext, useContext, type ReactNode } from "react";
import type { Kernel } from "./kernel";
import type { ModuleContext } from "./module";

export { useLiveQuery } from "dexie-react-hooks";

const KernelContext = createContext<Kernel | null>(null);

export function KernelProvider({ kernel, children }: { kernel: Kernel; children: ReactNode }) {
  return <KernelContext.Provider value={kernel}>{children}</KernelContext.Provider>;
}

export function useKernel(): Kernel {
  const kernel = useContext(KernelContext);
  if (!kernel) throw new Error("useKernel must be used inside <KernelProvider>");
  return kernel;
}

/** A module's scoped context (its own tables, events, links). */
export function useModuleContext(moduleId: string): ModuleContext {
  return useKernel().context(moduleId);
}
