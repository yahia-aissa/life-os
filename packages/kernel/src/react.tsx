import { createContext, useContext, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import type { Kernel } from "./kernel";
import type { ModuleContext } from "./module";

export { useLiveQuery } from "dexie-react-hooks";

const KernelContext = createContext<Kernel | null>(null);
const NavigateContext = createContext<(path: string) => void>((path) => {
  window.location.assign(path);
});

/** `navigate` lets modules move between pages without knowing the router. */
export function KernelProvider({ kernel, navigate, children }: { kernel: Kernel; navigate?: (path: string) => void; children: ReactNode }) {
  const inner = <KernelContext.Provider value={kernel}>{children}</KernelContext.Provider>;
  return navigate ? <NavigateContext.Provider value={navigate}>{inner}</NavigateContext.Provider> : inner;
}

export function useNavigateTo() {
  return useContext(NavigateContext);
}

/** In-app link usable from any module. */
export function AppLink({ to, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { to: string }) {
  const navigate = useNavigateTo();
  return (
    <a
      href={to}
      onClick={(e: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        navigate(to);
      }}
      {...props}
    />
  );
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
