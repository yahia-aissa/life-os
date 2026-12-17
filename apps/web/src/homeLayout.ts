import { useSyncExternalStore } from "react";

/**
 * The person's arrangement of the home tabs (ADR-0022): order, hidden and
 * shown widgets, per tab. Kept on the device (localStorage) and, when signed
 * in, synced like the reminder preferences. Widgets are identified by
 * "<moduleId>:<widgetId>"; unknown keys (an uninstalled module) are ignored.
 */
export type HomeTab = "today" | "overview";
export interface TabLayout { order: string[]; hidden: string[]; shown: string[] }
export type HomeLayout = Record<HomeTab, TabLayout>;
export const EMPTY_TAB: TabLayout = { order: [], hidden: [], shown: [] };
export const EMPTY_LAYOUT: HomeLayout = { today: EMPTY_TAB, overview: EMPTY_TAB };

export interface Arrangeable { id: string; moduleId: string; order: number; defaultHidden?: boolean }
export const widgetKey = (w: Pick<Arrangeable, "id" | "moduleId">) => `${w.moduleId}:${w.id}`;

/**
 * Widgets in the person's order. A widget they never placed (a new module…)
 * goes right after the last placed widget that comes before it by default.
 */
export function arrange<W extends Arrangeable>(widgets: W[], layout: TabLayout): { widget: W; key: string; visible: boolean }[] {
  const byKey = new Map(widgets.map((w) => [widgetKey(w), w]));
  const defaults = [...widgets].sort((a, b) => a.order - b.order);
  const list = layout.order.filter((k, i) => byKey.has(k) && layout.order.indexOf(k) === i);
  for (const w of defaults) {
    const key = widgetKey(w);
    if (list.includes(key)) continue;
    let at = 0;
    list.forEach((k, i) => { if (byKey.get(k)!.order <= w.order) at = i + 1; });
    list.splice(at, 0, key);
  }
  return list.map((key) => {
    const widget = byKey.get(key)!;
    const visible = !layout.hidden.includes(key) && (!widget.defaultHidden || layout.shown.includes(key));
    return { widget, key, visible };
  });
}

/** Moves a widget one place up (-1) or down (+1) in the current arrangement. */
export function move(layout: TabLayout, current: string[], key: string, dir: -1 | 1): TabLayout {
  const order = [...current];
  const i = order.indexOf(key), j = i + dir;
  if (i < 0 || j < 0 || j >= order.length) return layout;
  [order[i], order[j]] = [order[j]!, order[i]!];
  return { ...layout, order };
}

export function setVisible(layout: TabLayout, key: string, visible: boolean): TabLayout {
  const without = (l: string[]) => l.filter((k) => k !== key);
  return visible ? { ...layout, hidden: without(layout.hidden), shown: [...without(layout.shown), key] } : { ...layout, hidden: [...without(layout.hidden), key], shown: without(layout.shown) };
}

/** Accepts only a well-formed layout (e.g. from another device), else the default. */
export function cleanLayout(raw: unknown): HomeLayout {
  const tab = (t: unknown): TabLayout => {
    const o = (t ?? {}) as Partial<TabLayout>;
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
    return { order: strings(o.order), hidden: strings(o.hidden), shown: strings(o.shown) };
  };
  const r = (raw ?? {}) as Partial<HomeLayout>;
  return { today: tab(r.today), overview: tab(r.overview) };
}

/* ------------------------------- the store ------------------------------- */
const KEY = "lifeos.home.layout";
const AT_KEY = "lifeos.home.layoutAt";
const read = <T,>(k: string, fallback: T): T => { try { const v = localStorage.getItem(k); return v ? (JSON.parse(v) as T) : fallback; } catch { return fallback; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* memory only */ } };

let value: HomeLayout = typeof localStorage === "undefined" ? EMPTY_LAYOUT : cleanLayout(read(KEY, EMPTY_LAYOUT));
let at: string = typeof localStorage === "undefined" ? "1970-01-01T00:00:00.000Z" : read(AT_KEY, "1970-01-01T00:00:00.000Z");
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function save(next: HomeLayout, stamp: string) {
  value = next;
  at = stamp;
  write(KEY, next);
  write(AT_KEY, stamp);
  listeners.forEach((l) => l());
}

export function useHomeLayout(): [HomeLayout, (next: HomeLayout) => void] {
  const layout = useSyncExternalStore(subscribe, () => value, () => value);
  return [layout, (next) => save(next, new Date().toISOString())];
}

/** Synced setting (cloud): the arrangement follows the person across devices. */
export const homeLayoutSetting = {
  id: "home-layout",
  read: () => ({ value: value as unknown, updatedAt: at }),
  write: (v: unknown, updatedAt: string) => save(cleanLayout(v), updatedAt),
  subscribe,
};
