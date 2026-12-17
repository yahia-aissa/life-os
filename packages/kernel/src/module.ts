import type { z } from "zod";
import type { EventBus, EventHandler, EventName } from "./events";
import type { AreaItem, AreaItemsProvider, AreasApi } from "./areas";
import type { LinksApi } from "./links";
import type { NavChild, NavGroupId } from "./navigation";
import type { Repository, BaseEntity } from "./repository";
import type { Table } from "dexie";

/**
 * The Module Contract.
 *
 * Every feature area (tasks, habits, notes, …) is a module that exports one
 * `ModuleManifest`. The kernel reads manifests at boot and wires everything:
 * storage, navigation, routes, dashboard widgets, event subscriptions and AI
 * tools. Adding a module never requires editing another module.
 */

// UI components are typed loosely so the kernel stays framework-agnostic.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type UIComponent = (props: any) => unknown;

export interface ModuleNavItem {
  /** Arabic label shown in the sidebar */
  label: string;
  /** Icon name from the design system's icon set (lucide) */
  icon: string;
  path: string;
  /** Lower comes first (within its group) */
  order: number;
  /** Stable id for shortcuts and saved sidebar state (default: the path without "/"). */
  id?: string;
  /** Functional group in the sidebar (navigation.ts). Without one, the page is listed with the specialized modules. */
  group?: NavGroupId;
  /** Sections of the page (its tabs) — shown under the page when it is open, and found by the search. */
  children?: NavChild[];
  /** Other path prefixes that belong to this page (e.g. an old route kept for links). */
  match?: string[];
  /** Can be pinned to quick access (default true). */
  pinnable?: boolean;
  /** Extra words the search should match. */
  keywords?: string[];
  /**
   * false = not listed in the sidebar or the phone menu; still a page for the
   * search, quick access (pins), life-area links and direct links. Lets a
   * specialized module live without adding a sidebar heading.
   */
  sidebar?: boolean;
}

/**
 * A quick action for the command palette ("مهمة جديدة: …"). `run` receives the
 * text typed in the palette and may return a path to open afterwards.
 */
export interface ModuleCommand {
  id: string;
  label: string;
  icon: string;
  keywords?: string[];
  /** true when the typed text is required (it becomes the title) */
  needsText?: boolean;
  run(input: { text: string }): Promise<string | void>;
}

export interface ModuleRoute {
  /** Absolute path, must start with the module's base path, e.g. "/tasks" */
  path: string;
  component: UIComponent;
}

/**
 * What a home widget receives (ADR-0022). `date` is the day chosen on the
 * Today tab (today by default); `period` is the range chosen on the Overview tab.
 * Widgets read their own module's data — the home page computes nothing.
 */
export interface WidgetProps {
  date: string;
  isToday: boolean;
  period: { from: string; to: string; label: string };
}

export interface ModuleWidget {
  id: string;
  title: string;
  /** Where the widget can appear: the Today tab, the Overview tab, analytics */
  slots: Array<"today" | "overview" | "analytics">;
  size: "sm" | "md" | "lg" | "full";
  order: number;
  component: UIComponent;
  /** Today tab: the widget follows the chosen day (otherwise it is shown for today only) */
  anyDay?: boolean;
  /** Off until the person turns it on in «تخصيص» */
  defaultHidden?: boolean;
}

export interface ModuleStorage {
  /**
   * Dexie table schemas, keyed by *local* table name. The kernel prefixes them
   * with the module id (e.g. "tasks" in module "planning" → "planning_tasks").
   * First key must be the primary key "id".
   */
  tables: Record<string, string>;
  /**
   * Local names of tables whose rows never leave this device (not synced to the
   * account; still in backups) — e.g. large audio files (ADR-0018).
   */
  deviceOnly?: string[];
  /**
   * Fields that never leave the device in a backup file, by local table name
   * (e.g. `{ settings: ["apiKey"] }`); an import keeps the device's values.
   */
  secretFields?: Record<string, string[]>;
}

export interface AiTool<Input = unknown> {
  name: string;
  description: string;
  input: z.ZodType<Input>;
  /** Tools that change data return a proposal; the user approves it in the UI. */
  mutates: boolean;
  execute(input: Input): Promise<unknown>;
}

export interface ReviewQuestion {
  id: string;
  prompt: string;
  periods: Array<"daily" | "weekly" | "monthly">;
}

export type EventSubscriptions = {
  [E in EventName]?: EventHandler<E>;
};

/** A user-facing item any module can show, link to or search (task, note, habit, goal…). */
export interface EntityInfo {
  type: string;
  id: string;
  title: string;
  subtitle?: string;
  icon: string;
  /** In-app path that opens the item, e.g. "/notes?id=…" */
  path: string;
  /** For completable items (tasks): whether it is done */
  done?: boolean;
}

export interface EntityProvider {
  type: string;
  /** Arabic singular label, e.g. "ملاحظة" */
  label: string;
  /** Arabic plural, used as a heading for grouped search results, e.g. "الملاحظات" */
  plural?: string;
  icon: string;
  get(id: string): Promise<EntityInfo | undefined>;
  /** Optional: many items in one read (missing ones are left out). Without it, `get` is called per id. */
  getMany?(ids: string[]): Promise<EntityInfo[]>;
  /** Arabic-normalized search; empty query returns recent items. */
  search(query: string, limit: number): Promise<EntityInfo[]>;
}

/** Something that belongs on a given day in the calendar / today view (a task due, a review, …). */
export interface AgendaItem {
  key: string;
  /** filled in by `kernel.agenda`: the module the item comes from */
  moduleId?: string;
  date: string;
  /** minutes since midnight; omitted for all-day items */
  start?: number;
  end?: number;
  title: string;
  icon: string;
  path: string;
  done?: boolean;
  /** source entity, so the calendar can link a time block to it */
  ref?: { type: string; id: string };
}

export interface AgendaProvider {
  items(from: string, to: string): Promise<AgendaItem[]>;
}

/** A number a module reports for a date range (used by reviews and analytics). */
export interface Metric {
  id: string;
  label: string;
  icon: string;
  value: number | null;
  format: "count" | "percent" | "score" | "hours";
  /** e.g. "/ 5" for scores */
  suffix?: string;
  /** higher is better (default true) — used to color deltas */
  higherIsBetter?: boolean;
  /** attention per life area (areaId → amount), for balance charts */
  byArea?: Record<string, number>;
}

export interface MetricsReport {
  metrics: Metric[];
  /** short human-readable wins in the period ("أنهيت مشروع التصوير") */
  highlights?: string[];
}

export interface MetricsProvider {
  report(from: string, to: string): Promise<MetricsReport>;
  /** Many ranges at once (load data once) — used by analytics charts. */
  reportMany?(ranges: { from: string; to: string }[]): Promise<MetricsReport[]>;
}

/**
 * Build a metrics provider from a loader and a pure compute function, so a
 * whole chart's worth of ranges is computed from a single read. The loader
 * gets the span of all asked ranges (it may ignore it and read everything).
 */
export function metricsProvider<D>(load: (span: { from: string; to: string }) => Promise<D>, compute: (data: D, from: string, to: string) => MetricsReport): MetricsProvider {
  return {
    report: async (from, to) => compute(await load({ from, to }), from, to),
    reportMany: async (ranges) => {
      if (!ranges.length) return [];
      // `span` covers every range, so a loader may read only what they need
      const span = { from: ranges.reduce((m, r) => (r.from < m ? r.from : m), ranges[0]!.from), to: ranges.reduce((m, r) => (r.to > m ? r.to : m), ranges[0]!.to) };
      const data = await load(span);
      return ranges.map((r) => compute(data, r.from, r.to));
    },
  };
}

/**
 * A timed nudge for one day, e.g. a prayer time or an appointment. The app
 * decides whether and how to deliver it (system notification or in-app),
 * applying the person's per-group settings (on/off, minutes before).
 */
export interface Reminder {
  /** unique per occurrence and stable across reloads, e.g. "prayer:asr:2026-12-10" */
  key: string;
  /** local day, YYYY-MM-DD */
  date: string;
  /** minutes since local midnight */
  at: number;
  /** id of one of this provider's groups */
  group: string;
  /** what to say at the time itself ("حان وقت صلاة العصر") — plain text, ≤ 300 chars */
  text: string;
  /** short name used when it is announced early ("صلاة العصر" → "صلاة العصر بعد 10 دقائق") */
  label: string;
  /** where tapping/clicking should take the person */
  path?: string;
}

export interface ReminderGroup {
  id: string;
  label: string;
  description?: string;
  icon: string;
  /** minutes before `at` that the reminder fires by default */
  defaultLead: number;
  /** lead choices offered in settings (omit for "at the time only") */
  leads?: number[];
  /** on unless the person turns it off (default true) */
  defaultOn?: boolean;
}

export interface ReminderProvider {
  groups: ReminderGroup[];
  items(date: string): Promise<Reminder[]>;
}

export interface ModuleContext {
  moduleId: string;
  events: EventBus;
  links: LinksApi;
  /** The person's life areas — shared by every module (read and edit). */
  areas: AreasApi;
  /** Everything that belongs to an area, from every module (same as `kernel.areaItems`). */
  areaItems(): Promise<AreaItem[]>;
  /** Title, icon and path of any module's entity (same as `kernel.entities.resolve`). */
  resolve(ref: { type: string; id: string }): Promise<EntityInfo | undefined>;
  /** Many items of one type at once (one read where the provider supports it); missing ones are left out. */
  resolveMany(type: string, ids: string[]): Promise<EntityInfo[]>;
  /** Raw access to this module's own tables only. */
  table<T>(localName: string): Table<T, string>;
  /** Run another module's public tool (same as `kernel.runTool`). */
  runTool<T = unknown>(name: string, input: unknown): Promise<T>;
  /** Standard CRUD with timestamps, soft delete and entity events. */
  repository<T extends BaseEntity>(localName: string, entityType: string): Repository<T>;
}

export interface ModuleManifest {
  /** kebab-case, unique, stable forever (used in table names) */
  id: string;
  /** Arabic display name */
  name: string;
  version: string;
  description?: string;
  /** Other module ids that must be installed first (optional features should use events instead) */
  dependsOn?: string[];

  storage?: ModuleStorage;
  nav?: ModuleNavItem[];
  commands?: (ctx: ModuleContext) => ModuleCommand[];
  routes?: ModuleRoute[];
  widgets?: ModuleWidget[];
  reviewQuestions?: ReviewQuestion[];

  /** Called once at boot. Return value is exposed as the module's public API. */
  setup?(ctx: ModuleContext): void | Promise<void>;
  /** Declarative event subscriptions, wired by the kernel. */
  subscriptions?: (ctx: ModuleContext) => EventSubscriptions;
  /** Numbers and wins this module reports for any date range. */
  metrics?: (ctx: ModuleContext) => MetricsProvider;
  /** Day-bound items this module contributes to calendar views. */
  agenda?: (ctx: ModuleContext) => AgendaProvider;
  /** Timed nudges (prayer times, appointments, daily summaries) the app can notify about. */
  reminders?: (ctx: ModuleContext) => ReminderProvider;
  /** Item types this module exposes to linking, global search and the AI. */
  entities?: (ctx: ModuleContext) => EntityProvider[];
  /** Items of this module that carry a life area themselves (e.g. goals with `areaId`). */
  areaItems?: (ctx: ModuleContext) => AreaItemsProvider;
  /** Tools the AI assistant can use in this module. */
  aiTools?: (ctx: ModuleContext) => AiTool[];
}

export function defineModule(manifest: ModuleManifest): ModuleManifest {
  return manifest;
}
