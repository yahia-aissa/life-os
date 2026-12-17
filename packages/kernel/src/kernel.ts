import type Dexie from "dexie";
import type { Table } from "dexie";
import { AREA_ENTITY, AREA_LINK, AREAS_SCHEMA, AREAS_TABLE, createAreasApi, type AreaItem, type AreaRow, type AreasApi } from "./areas";
import { createEventBus, type EventBus } from "./events";
import { nowIso, uuidv7 } from "./ids";
import { createLinksApi, LINKS_SCHEMA, LINKS_TABLE, type Link, type LinksApi } from "./links";
import type {
  AgendaItem,
  Reminder,
  ReminderGroup,
  Metric,
  AiTool,
  EntityInfo,
  EntityProvider,
  ModuleContext,
  ModuleManifest,
  ModuleCommand,
  ModuleRoute,
  ModuleWidget,
  ReviewQuestion,
} from "./module";
import { navPages, normalizeNav, PAGE_ENTITY, searchPages, type NavEntry } from "./navigation";
import { createPinsApi, PINS_SCHEMA, PINS_TABLE, type Pin, type PinsApi } from "./pins";
import { createRepository, type BaseEntity } from "./repository";
import { openDatabase, type Schema } from "./storage";

export interface ActivityEntry {
  id: string;
  at: string;
  kind: "created" | "updated" | "deleted";
  entityType: string;
  entityId: string;
}

const ACTIVITY_TABLE = "core_activity";
const ACTIVITY_SCHEMA = "id, at, entityType, [entityType+entityId]";

const MODULE_ID = /^[a-z][a-z0-9-]{1,30}$/;

export interface Kernel {
  readonly modules: readonly ModuleManifest[];
  readonly events: EventBus;
  readonly links: LinksApi;
  /** The person's life areas (built-in + their own), see ADR-0007. */
  readonly areas: AreasApi;
  readonly db: Dexie;
  /** Secret fields by full table name, for exportBackup/importBackup (never in a file). */
  readonly secretFields: Record<string, string[]>;
  /** The navigation registry: every page, grouped and ordered (navigation.ts). */
  readonly nav: readonly NavEntry[];
  /** Quick actions of all modules, for the command palette. */
  commands(): (ModuleCommand & { moduleId: string })[];
  /** Quick-access shortcuts (references, not copies). */
  readonly pins: PinsApi;
  readonly routes: readonly (ModuleRoute & { moduleId: string })[];
  widgets(slot: ModuleWidget["slots"][number]): (ModuleWidget & { moduleId: string })[];
  readonly reviewQuestions: readonly (ReviewQuestion & { moduleId: string })[];
  aiTools(): (AiTool & { moduleId: string })[];
  /**
   * Run another module's public tool by name (input validated with its schema).
   * This is how modules act on each other without importing each other.
   */
  runTool<T = unknown>(name: string, input: unknown): Promise<T>;
  context(moduleId: string): ModuleContext;
  /** Every module's dated items in a range; each carries the `moduleId` it comes from. */
  agenda(from: string, to: string): Promise<AgendaItem[]>;
  /** Reminder groups of all modules; `key` is "<moduleId>:<group id>" (unique). */
  reminderGroups(): (ReminderGroup & { key: string; moduleId: string })[];
  /** All modules' reminders for a day, each tagged with its group key. */
  reminders(date: string): Promise<(Reminder & { groupKey: string; moduleId: string })[]>;
  metrics(from: string, to: string): Promise<{ metrics: (Metric & { moduleId: string })[]; highlights: string[] }>;
  /** Same as `metrics` for many ranges, reading each module's data once. */
  metricsMany(ranges: { from: string; to: string }[]): Promise<{ metrics: (Metric & { moduleId: string })[]; highlights: string[] }[]>;
  readonly entities: {
    providers(): (EntityProvider & { moduleId: string })[];
    resolve(ref: { type: string; id: string }): Promise<EntityInfo | undefined>;
    resolveMany(type: string, ids: string[]): Promise<EntityInfo[]>;
    search(query: string, limit?: number): Promise<EntityInfo[]>;
  };
  /**
   * Everything that belongs to an area, from every module: items that carry an
   * area themselves, items linked to an area, and items that belong to those
   * (e.g. the tasks of a project). One entry per item and area.
   */
  areaItems(): Promise<AreaItem[]>;
  activity(): Table<ActivityEntry, string>;
  close(): void;
}

export interface KernelOptions {
  modules: ModuleManifest[];
  /** IndexedDB database name (one per user/account) */
  dbName?: string;
}

export function tableName(moduleId: string, localName: string): string {
  return `${moduleId.replace(/-/g, "_")}_${localName}`;
}

/** Validates manifests and returns them in dependency order. */
export function resolveModules(modules: ModuleManifest[]): ModuleManifest[] {
  const byId = new Map<string, ModuleManifest>();
  for (const m of modules) {
    if (!MODULE_ID.test(m.id)) throw new Error(`Invalid module id "${m.id}"`);
    if (byId.has(m.id)) throw new Error(`Duplicate module id "${m.id}"`);
    byId.set(m.id, m);
  }

  const ordered: ModuleManifest[] = [];
  const state = new Map<string, "visiting" | "done">();
  const visit = (m: ModuleManifest, chain: string[]) => {
    if (state.get(m.id) === "done") return;
    if (state.get(m.id) === "visiting") {
      throw new Error(`Circular module dependency: ${[...chain, m.id].join(" → ")}`);
    }
    state.set(m.id, "visiting");
    for (const dep of m.dependsOn ?? []) {
      const target = byId.get(dep);
      if (!target) throw new Error(`Module "${m.id}" depends on missing module "${dep}"`);
      visit(target, [...chain, m.id]);
    }
    state.set(m.id, "done");
    ordered.push(m);
  };
  modules.forEach((m) => visit(m, []));

  const paths = new Set<string>();
  for (const m of ordered) {
    for (const r of m.routes ?? []) {
      if (paths.has(r.path)) throw new Error(`Route "${r.path}" registered twice`);
      paths.add(r.path);
    }
  }
  return ordered;
}

export async function createKernel(options: KernelOptions): Promise<Kernel> {
  const modules = resolveModules(options.modules);

  const schema: Schema = {
    [LINKS_TABLE]: LINKS_SCHEMA,
    [ACTIVITY_TABLE]: ACTIVITY_SCHEMA,
    [AREAS_TABLE]: AREAS_SCHEMA,
    [PINS_TABLE]: PINS_SCHEMA,
  };
  for (const m of modules) {
    for (const [local, spec] of Object.entries(m.storage?.tables ?? {})) {
      if (!spec.trim().startsWith("id")) {
        throw new Error(`Table "${local}" in module "${m.id}" must use "id" as primary key`);
      }
      schema[tableName(m.id, local)] = spec;
    }
  }

  const db = await openDatabase(options.dbName ?? "life-os", schema);
  const events = createEventBus();
  const links = createLinksApi(db.table<Link, string>(LINKS_TABLE));
  const activity = db.table<ActivityEntry, string>(ACTIVITY_TABLE);
  const areas = createAreasApi(db.table<AreaRow, string>(AREAS_TABLE), events, links);

  // Core activity log — feeds analytics, reviews and the AI assistant.
  const log = (kind: ActivityEntry["kind"]) =>
    async ({ entityType, id }: { entityType: string; id: string }) => {
      await activity.add({ id: uuidv7(), at: nowIso(), kind, entityType, entityId: id });
    };
  events.on("entity.created", log("created"));
  events.on("entity.updated", log("updated"));
  events.on("entity.deleted", log("deleted"));

  const contexts = new Map<string, ModuleContext>();
  // bound once the kernel object exists (tools are resolved lazily at call time)
  let runToolImpl: (name: string, input: unknown) => Promise<unknown> = async () => {
    throw new Error("kernel not ready");
  };
  let areaItemsImpl: () => Promise<AreaItem[]> = async () => {
    throw new Error("kernel not ready");
  };
  let resolveImpl: (ref: { type: string; id: string }) => Promise<EntityInfo | undefined> = async () => undefined;
  let resolveManyImpl: (type: string, ids: string[]) => Promise<EntityInfo[]> = async () => [];
  for (const m of modules) {
    const own = new Set(Object.keys(m.storage?.tables ?? {}));
    const table = <T,>(local: string) => {
      if (!own.has(local)) {
        throw new Error(`Module "${m.id}" cannot access table "${local}" — not declared in its manifest`);
      }
      return db.table<T, string>(tableName(m.id, local));
    };
    contexts.set(m.id, {
      moduleId: m.id,
      events,
      links,
      areas,
      areaItems: () => areaItemsImpl(),
      resolve: (ref) => resolveImpl(ref),
      resolveMany: (type, ids) => resolveManyImpl(type, ids),
      table,
      runTool: <T,>(name: string, input: unknown) => runToolImpl(name, input) as Promise<T>,
      repository: <T extends BaseEntity>(local: string, entityType: string) =>
        createRepository<T>(table<T>(local), entityType, events),
    });
  }

  for (const m of modules) {
    const ctx = contexts.get(m.id)!;
    await m.setup?.(ctx);
    const subs = m.subscriptions?.(ctx) ?? {};
    for (const [event, handler] of Object.entries(subs)) {
      if (handler) events.on(event as never, handler as never);
    }
  }

  const nav = normalizeNav(modules.flatMap((m) => (m.nav ?? []).map((item) => ({ ...item, moduleId: m.id }))));
  // pages are entities too: one search finds pages, goals, tasks… and areas can link to a page
  const pageProvider: EntityProvider & { moduleId: string } = {
    moduleId: "core",
    type: PAGE_ENTITY,
    label: "صفحة",
    plural: "الصفحات والأقسام",
    icon: "layers",
    get: async (id) => navPages(nav).find((p) => p.id === id),
    search: async (query, limit) => searchPages(nav, query, limit),
  };
  const providers = [pageProvider, ...modules.flatMap((m) => (m.entities?.(contexts.get(m.id)!) ?? []).map((p) => ({ ...p, moduleId: m.id })))];
  const metricProviders = modules.flatMap((m) => (m.metrics ? [{ moduleId: m.id, p: m.metrics(contexts.get(m.id)!) }] : []));
  const agendas = modules.flatMap((m) => (m.agenda ? [{ moduleId: m.id, p: m.agenda(contexts.get(m.id)!) }] : []));
  const reminderProviders = modules.flatMap((m) => (m.reminders ? [{ moduleId: m.id, p: m.reminders(contexts.get(m.id)!) }] : []));
  const providerByType = new Map(providers.map((p) => [p.type, p]));
  const areaProviders = modules.flatMap((m) => (m.areaItems ? [{ moduleId: m.id, p: m.areaItems(contexts.get(m.id)!) }] : []));

  const withId = <T,>(m: ModuleManifest, items: T[] | undefined) =>
    (items ?? []).map((item) => ({ ...item, moduleId: m.id }));

  const secretFields: Record<string, string[]> = {};
  for (const m of modules) for (const [local, fields] of Object.entries(m.storage?.secretFields ?? {})) secretFields[tableName(m.id, local)] = fields;
  const kernel: Kernel = {
    modules,
    events,
    links,
    areas,
    db,
    secretFields,
    nav,
    commands: () => modules.flatMap((m) => withId(m, m.commands?.(contexts.get(m.id)!))),
    pins: createPinsApi(db.table<Pin, string>(PINS_TABLE)),
    routes: modules.flatMap((m) => withId(m, m.routes)),
    widgets: (slot) =>
      modules
        .flatMap((m) => withId(m, m.widgets))
        .filter((w) => w.slots.includes(slot))
        .sort((a, b) => a.order - b.order),
    reviewQuestions: modules.flatMap((m) => withId(m, m.reviewQuestions)),
    aiTools: () =>
      modules.flatMap((m) => withId(m, m.aiTools?.(contexts.get(m.id)!))),
    async runTool(name, input) {
      for (const m of modules) {
        const tool = m.aiTools?.(contexts.get(m.id)!).find((t) => t.name === name);
        if (tool) return (await tool.execute(tool.input.parse(input))) as never;
      }
      throw new Error(`Tool "${name}" is not available — is its module installed?`);
    },
    context(moduleId) {
      const ctx = contexts.get(moduleId);
      if (!ctx) throw new Error(`Module "${moduleId}" is not installed`);
      return ctx;
    },
    async metrics(from, to) {
      const reports = await Promise.all(metricProviders.map(async ({ moduleId, p }) => {
        try {
          const r = await p.report(from, to);
          return { metrics: r.metrics.map((x) => ({ ...x, moduleId })), highlights: r.highlights ?? [] };
        } catch (error) {
          console.error(`[metrics] ${moduleId} failed`, error);
          return { metrics: [], highlights: [] };
        }
      }));
      return { metrics: reports.flatMap((r) => r.metrics), highlights: reports.flatMap((r) => r.highlights) };
    },
    async metricsMany(ranges) {
      const perProvider = await Promise.all(metricProviders.map(async ({ moduleId, p }) => {
        try {
          const reports = p.reportMany ? await p.reportMany(ranges) : await Promise.all(ranges.map((r) => p.report(r.from, r.to)));
          return reports.map((r) => ({ metrics: r.metrics.map((x) => ({ ...x, moduleId })), highlights: r.highlights ?? [] }));
        } catch (error) {
          console.error(`[metrics] ${moduleId} failed`, error);
          return ranges.map(() => ({ metrics: [], highlights: [] }));
        }
      }));
      return ranges.map((_, i) => ({
        metrics: perProvider.flatMap((r) => r[i]!.metrics),
        highlights: perProvider.flatMap((r) => r[i]!.highlights),
      }));
    },
    async agenda(from, to) {
      const all = await Promise.all(agendas.map(({ moduleId, p }) => p.items(from, to).then((list) => list.map((i) => ({ ...i, moduleId }))).catch((error) => {
        console.error("[agenda] provider failed", error);
        return [] as AgendaItem[];
      })));
      return all.flat().sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? -1) - (b.start ?? -1));
    },
    reminderGroups: () =>
      reminderProviders.flatMap(({ moduleId, p }) => p.groups.map((g) => ({ ...g, moduleId, key: `${moduleId}:${g.id}` }))),
    async reminders(date) {
      const all = await Promise.all(reminderProviders.map(async ({ moduleId, p }) => {
        try {
          return (await p.items(date)).map((r) => ({ ...r, moduleId, groupKey: `${moduleId}:${r.group}` }));
        } catch (error) {
          console.error(`[reminders] ${moduleId} failed`, error);
          return [];
        }
      }));
      return all.flat().sort((a, b) => a.at - b.at);
    },
    entities: {
      providers: () => providers,
      resolve: async (ref) => providerByType.get(ref.type)?.get(ref.id),
      async resolveMany(type, ids) {
        const p = providerByType.get(type);
        const unique = [...new Set(ids)];
        if (!p || !unique.length) return [];
        if (p.getMany) return p.getMany(unique);
        return (await Promise.all(unique.map((id) => p.get(id)))).filter((x): x is EntityInfo => !!x);
      },
      async search(query, limit = 20) {
        const results = await Promise.all(
          providers.map((p) => p.search(query, limit).catch((error) => {
            console.error(`[entities] search failed in ${p.type}`, error);
            return [] as EntityInfo[];
          })),
        );
        // interleave so every module gets a fair share of the results
        const out: EntityInfo[] = [];
        for (let i = 0; out.length < limit && results.some((r) => r[i]); i++) {
          for (const r of results) if (r[i] && out.length < limit) out.push(r[i]!);
        }
        return out;
      },
    },
    async areaItems() {
      const out = new Map<string, AreaItem>();
      const add = (item: AreaItem) => {
        const key = `${item.areaId}|${item.type}:${item.id}`;
        if (!out.has(key)) out.set(key, item);
      };
      const resolve = async (type: string, id: string) => {
        try {
          return await providerByType.get(type)?.get(id);
        } catch {
          return undefined;
        }
      };
      const direct = await Promise.all(areaProviders.map(({ moduleId, p }) => p.items().catch((error) => {
        console.error(`[areaItems] ${moduleId} failed`, error);
        return [];
      })));
      for (const item of direct.flat()) add({ ...item, via: "direct" });

      const areaLinks = await db.table<Link, string>(LINKS_TABLE).where("relation").equals(AREA_LINK).toArray();
      for (const l of areaLinks) {
        if (l.targetType !== AREA_ENTITY) continue;
        const info = await resolve(l.sourceType, l.sourceId);
        if (info) add({ areaId: l.targetId, type: info.type, id: info.id, title: info.title, icon: info.icon, path: info.path, subtitle: info.subtitle, done: info.done, via: "link" });
      }

      // children of area items (tasks of a project…) belong to the same area
      for (const parent of [...out.values()]) {
        for (const l of await links.to({ type: parent.type, id: parent.id }, "belongs")) {
          const info = await resolve(l.sourceType, l.sourceId);
          if (info) add({ areaId: parent.areaId, type: info.type, id: info.id, title: info.title, icon: info.icon, path: info.path, subtitle: info.subtitle, done: info.done, via: "inherited" });
        }
      }
      return [...out.values()];
    },
    activity: () => activity,
    close: () => db.close(),
  };
  runToolImpl = (name, input) => kernel.runTool(name, input);
  areaItemsImpl = () => kernel.areaItems();
  resolveImpl = (ref) => kernel.entities.resolve(ref);
  resolveManyImpl = (type, ids) => kernel.entities.resolveMany(type, ids);
  return kernel;
}
