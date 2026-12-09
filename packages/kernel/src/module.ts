import type { z } from "zod";
import type { EventBus, EventHandler, EventName } from "./events";
import type { LinksApi } from "./links";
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
  /** Lower comes first */
  order: number;
}

export interface ModuleRoute {
  /** Absolute path, must start with the module's base path, e.g. "/tasks" */
  path: string;
  component: UIComponent;
}

export interface ModuleWidget {
  id: string;
  title: string;
  /** Where the widget can appear */
  slots: Array<"today" | "analytics">;
  size: "sm" | "md" | "lg";
  order: number;
  component: UIComponent;
}

export interface ModuleStorage {
  /**
   * Dexie table schemas, keyed by *local* table name. The kernel prefixes them
   * with the module id (e.g. "tasks" in module "planning" → "planning_tasks").
   * First key must be the primary key "id".
   */
  tables: Record<string, string>;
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

export interface ModuleContext {
  moduleId: string;
  events: EventBus;
  links: LinksApi;
  /** Raw access to this module's own tables only. */
  table<T>(localName: string): Table<T, string>;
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
  routes?: ModuleRoute[];
  widgets?: ModuleWidget[];
  reviewQuestions?: ReviewQuestion[];

  /** Called once at boot. Return value is exposed as the module's public API. */
  setup?(ctx: ModuleContext): void | Promise<void>;
  /** Declarative event subscriptions, wired by the kernel. */
  subscriptions?: (ctx: ModuleContext) => EventSubscriptions;
  /** Tools the AI assistant can use in this module. */
  aiTools?: (ctx: ModuleContext) => AiTool[];
}

export function defineModule(manifest: ModuleManifest): ModuleManifest {
  return manifest;
}
