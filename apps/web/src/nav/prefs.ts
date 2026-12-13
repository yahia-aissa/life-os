import { useSyncExternalStore } from "react";

/**
 * Sidebar preferences of this device (layout, not data): compact mode, closed
 * groups, quick access shown/hidden and expanded. The shortcuts themselves are
 * data (kernel `core_pins`) and follow the person across devices.
 */
export interface NavPrefs {
  /** null = automatic: compact on tablet widths, full on desktop */
  compact: boolean | null;
  closedGroups: string[];
  quickHidden: boolean;
  quickAll: boolean;
}

const KEY = "lifeos.nav";
const DEFAULTS: NavPrefs = { compact: null, closedGroups: [], quickHidden: false, quickAll: false };
const listeners = new Set<() => void>();

function read(): NavPrefs {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...DEFAULTS, ...(JSON.parse(raw) as Partial<NavPrefs>) } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

let current = read();

export function setNavPrefs(patch: Partial<NavPrefs>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* this session only */
  }
  listeners.forEach((l) => l());
}

export function useNavPrefs(): [NavPrefs, (patch: Partial<NavPrefs>) => void] {
  const prefs = useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => current,
    () => current,
  );
  return [prefs, setNavPrefs];
}

/** Window width, live (for the automatic compact mode on tablets). */
const wide = () => (typeof window === "undefined" ? true : window.matchMedia("(min-width: 1280px)").matches);
export function useWideScreen(): boolean {
  return useSyncExternalStore(
    (l) => {
      const mq = window.matchMedia("(min-width: 1280px)");
      mq.addEventListener("change", l);
      return () => mq.removeEventListener("change", l);
    },
    wide,
    () => true,
  );
}
