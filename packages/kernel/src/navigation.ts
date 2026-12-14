import { matchesSearch } from "./arabic";
import type { EntityInfo } from "./module";

/**
 * Navigation registry (ADR-0010, docs/NAVIGATION.md).
 *
 * Every page is declared once, by the module that owns it (`manifest.nav`).
 * The sidebar, the phone menu, the command palette, the page search and the
 * quick-access shortcuts are all built from this one list. Groups are a
 * functional classification of pages only: they never decide data models,
 * and two modules under one group stay two modules.
 */
export type NavGroupId = "home" | "strategy" | "execution" | "knowledge" | "insights" | "spaces" | "system";

export const NAV_GROUPS: { id: NavGroupId; label: string; order: number }[] = [
  { id: "home", label: "الرئيسية", order: 0 },
  { id: "strategy", label: "التوجيه الاستراتيجي", order: 10 },
  { id: "execution", label: "التخطيط والتنفيذ", order: 20 },
  { id: "knowledge", label: "المعرفة والتطوير", order: 30 },
  { id: "insights", label: "المتابعة والتقييم", order: 40 },
  /** Specialized modules (Quran, finance, sport…). Shown only when one is installed. */
  { id: "spaces", label: "الوحدات المتخصصة", order: 50 },
  /** Assistant and settings: the bottom of the sidebar. */
  { id: "system", label: "الخدمات", order: 90 },
];
export const NAV_GROUP_LABEL = Object.fromEntries(NAV_GROUPS.map((g) => [g.id, g.label])) as Record<NavGroupId, string>;

/** A section inside a page (usually a `?tab=` of it). */
export interface NavChild {
  id: string;
  label: string;
  /** Full path with its query, e.g. "/vision?tab=values" */
  path: string;
  icon?: string;
  keywords?: string[];
}

export interface NavEntry {
  /** Stable id (default: the path without "/"); used by shortcuts and saved sidebar state. */
  id: string;
  label: string;
  icon: string;
  path: string;
  order: number;
  group: NavGroupId;
  moduleId: string;
  children: NavChild[];
  /** Other path prefixes that belong to this page (old routes kept for links). */
  match: string[];
  /** Can be pinned to quick access (default true). */
  pinnable: boolean;
  keywords: string[];
  /** Listed in the sidebar and the phone menu (default true). */
  sidebar: boolean;
}

export const PAGE_ENTITY = "page";

type NavInput = { label: string; icon: string; path: string; order: number; moduleId: string; id?: string; group?: NavGroupId; children?: NavChild[]; match?: string[]; pinnable?: boolean; keywords?: string[]; sidebar?: boolean };

export function normalizeNav(items: NavInput[]): NavEntry[] {
  return items
    .map((i) => ({
      id: i.id ?? (i.path.replace(/^\//, "") || "today"),
      label: i.label,
      icon: i.icon,
      path: i.path,
      order: i.order,
      // a module that declares no group is a specialized one
      group: i.group ?? "spaces",
      moduleId: i.moduleId,
      children: i.children ?? [],
      match: i.match ?? [],
      pinnable: i.pinnable ?? true,
      keywords: i.keywords ?? [],
      sidebar: i.sidebar ?? true,
    }))
    .sort((a, b) => groupOrder(a.group) - groupOrder(b.group) || a.order - b.order);
}

const groupOrder = (g: NavGroupId) => NAV_GROUPS.find((x) => x.id === g)?.order ?? 99;

/** Groups in display order, each with its pages; empty groups are left out. */
export function groupNav(entries: NavEntry[]): { id: NavGroupId; label: string; entries: NavEntry[] }[] {
  return NAV_GROUPS.map((g) => ({ ...g, entries: entries.filter((e) => e.group === g.id && e.sidebar) })).filter((g) => g.entries.length > 0);
}

function split(path: string): { pathname: string; params: URLSearchParams } {
  const i = path.indexOf("?");
  return i < 0 ? { pathname: path, params: new URLSearchParams() } : { pathname: path.slice(0, i), params: new URLSearchParams(path.slice(i + 1)) };
}

const under = (pathname: string, base: string) => (base === "/" ? pathname === "/" : pathname === base || pathname.startsWith(`${base}/`));

/**
 * The page (and section) a location belongs to: the longest matching path,
 * then the section whose query parameters all match. A section without
 * parameters (the page's first view) matches when no sibling does.
 */
export function findActive(entries: NavEntry[], location: string): { entry?: NavEntry; child?: NavChild } {
  const { pathname, params } = split(location);
  let best: { entry: NavEntry; len: number } | undefined;
  for (const e of entries) {
    for (const base of [e.path, ...e.match]) {
      if (under(pathname, base) && (!best || base.length > best.len)) best = { entry: e, len: base.length };
    }
  }
  if (!best) return {};
  const entry = best.entry;
  let child: NavChild | undefined;
  let score = -1;
  for (const c of entry.children) {
    const cp = split(c.path);
    if (!under(pathname, cp.pathname)) continue;
    const keys = [...cp.params.keys()];
    if (keys.some((k) => params.get(k) !== cp.params.get(k))) continue;
    if (keys.length > score) {
      score = keys.length;
      child = c;
    }
  }
  if (child && score === 0) {
    // the plain view only when no parameter of a sibling is set
    const used = new Set(entry.children.flatMap((c) => [...split(c.path).params.keys()]));
    if ([...used].some((k) => params.has(k))) child = undefined;
  }
  return { entry, child };
}

/** Pages and their sections as searchable entities (one search for everything). */
export function navPages(entries: NavEntry[]): EntityInfo[] {
  return entries.flatMap((e) => [
    { type: PAGE_ENTITY, id: e.id, title: e.label, subtitle: NAV_GROUP_LABEL[e.group], icon: e.icon, path: e.path },
    ...e.children.map((c) => ({ type: PAGE_ENTITY, id: `${e.id}/${c.id}`, title: c.label, subtitle: e.label, icon: c.icon ?? e.icon, path: c.path })),
  ]);
}

export function searchPages(entries: NavEntry[], query: string, limit: number): EntityInfo[] {
  if (!query.trim()) return [];
  const keywords = new Map<string, string>();
  for (const e of entries) {
    keywords.set(e.id, e.keywords.join(" "));
    for (const c of e.children) keywords.set(`${e.id}/${c.id}`, `${e.label} ${(c.keywords ?? []).join(" ")}`);
  }
  return navPages(entries)
    .filter((p) => matchesSearch(`${p.title} ${keywords.get(p.id) ?? ""}`, query))
    .slice(0, limit);
}
