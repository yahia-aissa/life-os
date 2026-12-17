import { createContext, useCallback, useContext, useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent, type ReactNode } from "react";
import { liveQuery } from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { areaTree, DEFAULT_AREAS, mergeAreas, type LifeArea } from "./areas";
import type { Kernel } from "./kernel";
import type { ModuleContext } from "./module";

export { useLiveQuery };

type SharedEntry = { value: unknown; listeners: Set<() => void>; stop?: () => void };
const sharedQueries = new WeakMap<object, Map<string, SharedEntry>>();

/**
 * One live query shared by every component that asks for the same `owner` +
 * `key` (e.g. a module service and "habits"): read once per change instead
 * of once per component (AUD-03). The query must not depend on props —
 * derive per-component values from the result.
 */
export function useSharedLiveQuery<T>(owner: object, key: string, querier: () => Promise<T>): T | undefined {
  const subscribe = useCallback((listener: () => void) => {
    let byKey = sharedQueries.get(owner);
    if (!byKey) sharedQueries.set(owner, (byKey = new Map()));
    let entry = byKey.get(key);
    if (!entry) byKey.set(key, (entry = { value: undefined, listeners: new Set() }));
    const e = entry;
    e.listeners.add(listener);
    if (!e.stop) {
      const sub = liveQuery(querier).subscribe({
        next: (v) => { e.value = v; e.listeners.forEach((l) => l()); },
        error: (err) => console.error(`[shared query] ${key}`, err),
      });
      e.stop = () => sub.unsubscribe();
    }
    return () => {
      e.listeners.delete(listener);
      if (!e.listeners.size) { e.stop?.(); byKey!.delete(key); }
    };
  }, [owner, key]); // eslint-disable-line react-hooks/exhaustive-deps
  return useSyncExternalStore(subscribe, () => sharedQueries.get(owner)?.get(key)?.value as T | undefined);
}

/**
 * Router-agnostic navigation. Modules never touch `window.location`: the app
 * decides whether routes live in the address bar, the hash, or in memory
 * (e.g. when hosted inside a sandboxed frame).
 */
export interface Navigation {
  navigate(to: string): void;
  /** current path + query, e.g. "/notes?id=…" */
  href(): string;
  /** replace the current entry (no new history item) */
  replace(to: string): void;
  subscribe(listener: () => void): () => void;
}

const browserNavigation: Navigation = {
  navigate: (to) => window.location.assign(to),
  href: () => `${window.location.pathname}${window.location.search}`,
  replace: (to) => window.history.replaceState(window.history.state, "", to),
  subscribe: (listener) => {
    window.addEventListener("popstate", listener);
    return () => window.removeEventListener("popstate", listener);
  },
};

const KernelContext = createContext<Kernel | null>(null);
const NavigationContext = createContext<Navigation>(browserNavigation);

export function KernelProvider({ kernel, navigation, children }: { kernel: Kernel; navigation?: Navigation; children: ReactNode }) {
  const inner = <KernelContext.Provider value={kernel}>{children}</KernelContext.Provider>;
  return navigation ? <NavigationContext.Provider value={navigation}>{inner}</NavigationContext.Provider> : inner;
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

export function useNavigateTo() {
  return useContext(NavigationContext).navigate;
}

const parse = (href: string) => new URL(href, "http://app.local");

/** Reactive query parameter of the current route, e.g. `useQueryParam("id")` on /notes?id=… */
export function useQueryParam(name: string): [string | null, (value: string | null) => void] {
  const nav = useContext(NavigationContext);
  const value = useSyncExternalStore(nav.subscribe, () => parse(nav.href()).searchParams.get(name));
  const set = useCallback(
    (next: string | null) => {
      const url = parse(nav.href());
      if (next === null) url.searchParams.delete(name);
      else url.searchParams.set(name, next);
      nav.replace(`${url.pathname}${url.search}`);
    },
    [nav, name],
  );
  return [value, set];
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

/**
 * The person's life areas, live (updates when they are edited on any device).
 * Archived areas are left out unless `includeArchived`; use `areaOf` to name an
 * item's area, archived or not.
 */
export function useAreas(options?: { includeArchived?: boolean }): { areas: LifeArea[]; areaOf: (id: string | null | undefined) => LifeArea | undefined } {
  const kernel = useKernel();
  const all = useLiveQuery(async () => mergeAreas(await kernel.areas.table.toArray()), [kernel]) ?? (DEFAULT_AREAS as LifeArea[]);
  const areas = options?.includeArchived ? all : all.filter((a) => !a.archivedAt);
  return { areas, areaOf: (id) => (id ? all.find((a) => a.id === id) : undefined) };
}

/** `<option>`s for an area select: areas in tree order, sub-areas indented; keeps a current value that is archived. */
export function AreaOptions({ value }: { value?: string | null }) {
  const { areas, areaOf } = useAreas();
  const current = value && !areas.some((a) => a.id === value) ? areaOf(value) : undefined;
  return (
    <>
      {areaTree(areas).map((a) => <option key={a.id} value={a.id}>{`${"\u00A0\u00A0\u00A0".repeat(a.depth)}${a.depth ? "↲ " : ""}${a.name}`}</option>)}
      {current && <option value={current.id}>{current.name} (مؤرشف)</option>}
    </>
  );
}

/** The current path + query, live (for highlighting the active page). */
export function useLocationHref(): string {
  const nav = useContext(NavigationContext);
  return useSyncExternalStore(nav.subscribe, nav.href);
}

/**
 * Is this item in quick access? `toggle` pins or unpins it. The shortcut is a
 * reference to the item itself, never a copy.
 */
export function usePin(ref: { type: string; id: string } | null): { pinned: boolean; toggle: () => Promise<void> } {
  const kernel = useKernel();
  const pinned = useLiveQuery(async () => (ref ? kernel.pins.isPinned(ref) : false), [kernel, ref?.type, ref?.id]) ?? false;
  const toggle = useCallback(async () => {
    if (!ref) return;
    if (await kernel.pins.isPinned(ref)) await kernel.pins.unpin(ref);
    else await kernel.pins.pin(ref);
  }, [kernel, ref?.type, ref?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  return { pinned, toggle };
}
