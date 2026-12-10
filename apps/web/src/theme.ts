import { useSyncExternalStore } from "react";

/** Dark ("evening glass", default), light ("morning glass"), or follow the device. Per device. */
export type Theme = "dark" | "light" | "system";

const KEY = "lifeos.theme";
const listeners = new Set<() => void>();

function read(): Theme {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "system" ? v : "dark";
  } catch {
    return "dark";
  }
}

let current: Theme = read();

/** Apply the saved theme before the first render. */
export function applyTheme(theme: Theme = current) {
  document.documentElement.dataset.theme = theme;
}

export function setTheme(theme: Theme) {
  current = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* keep for this session only */
  }
  applyTheme(theme);
  listeners.forEach((l) => l());
}

export function useTheme(): [Theme, (t: Theme) => void] {
  const theme = useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => current,
    () => current,
  );
  return [theme, setTheme];
}
