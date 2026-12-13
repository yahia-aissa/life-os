import type { Table } from "dexie";
import type { EventBus } from "./events";
import { nowIso, uuidv7 } from "./ids";
import type { BaseEntity } from "./repository";

/**
 * Life areas — the shared backbone for vision, goals, habits and analytics
 * (ADR-0007). Modules reference areas by id (`areaId`), never by name.
 *
 * Areas are the person's own data: a few built-in areas exist from the start
 * (stable ids such as "faith"), and the person can rename, reorder, hide them
 * or add new ones. Edits live in the kernel table `core_areas`, which syncs
 * like any other table. A row whose id matches a built-in area overrides it.
 */
export interface LifeArea {
  id: string;
  name: string;
  icon: string;
  /** lower comes first */
  order: number;
  /** hidden areas are not offered for new items but still name old ones */
  hidden: boolean;
  /** the person's vision for this area ("أريد أن أكون…"), may be empty */
  description: string;
  /** true for the areas that ship with the app */
  builtIn: boolean;
}

export interface AreaRow extends BaseEntity {
  name: string;
  icon: string;
  order: number;
  hidden: boolean;
  description: string;
}

export const AREAS_TABLE = "core_areas";
export const AREAS_SCHEMA = "id";
export const AREA_ENTITY = "area";

export const DEFAULT_AREAS: readonly LifeArea[] = [
  { id: "faith", name: "الإيمان", icon: "heart" },
  { id: "work", name: "المهني", icon: "work" },
  { id: "health", name: "الصحة", icon: "zap" },
  { id: "family", name: "العائلة", icon: "users" },
  { id: "money", name: "المال", icon: "wallet" },
  { id: "learning", name: "التعلم", icon: "learning" },
  { id: "talents", name: "المواهب", icon: "palette" },
  { id: "personal", name: "الشخصي", icon: "user" },
].map((a, i) => ({ ...a, order: i, hidden: false, description: "", builtIn: true }));

/** Icons offered when choosing an area's icon (names from @life-os/ui). */
export const AREA_ICONS = ["heart", "work", "zap", "users", "wallet", "learning", "palette", "user", "home", "book", "star", "sun", "moon", "growth", "brain", "goals", "flag", "chat"] as const;

const BUILT_IN = new Set(DEFAULT_AREAS.map((a) => a.id));

/**
 * The person's areas: built-ins overridden by their rows, plus their own areas,
 * in order. A deleted row of a built-in area falls back to the built-in;
 * a deleted custom area is gone from the list.
 */
export function mergeAreas(rows: readonly AreaRow[]): LifeArea[] {
  const byId = new Map<string, LifeArea>(DEFAULT_AREAS.map((a) => [a.id, a]));
  for (const r of rows) {
    if (r.deletedAt) continue;
    byId.set(r.id, { id: r.id, name: r.name, icon: r.icon, order: r.order, hidden: r.hidden, description: r.description ?? "", builtIn: BUILT_IN.has(r.id) });
  }
  return [...byId.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ar"));
}

export interface AreaInput {
  id?: string;
  name?: string;
  icon?: string;
  order?: number;
  hidden?: boolean;
  description?: string;
}

export interface AreasApi {
  /** Visible areas in order (add `{ includeHidden: true }` to get all). */
  list(options?: { includeHidden?: boolean }): Promise<LifeArea[]>;
  /** Any area by id, hidden ones included. */
  get(id: string | null | undefined): Promise<LifeArea | undefined>;
  /** Create (no id) or change an area. Returns the saved area. */
  save(input: AreaInput): Promise<LifeArea>;
  /** Swap the places of areas: `ids` is the full new order. */
  reorder(ids: string[]): Promise<void>;
  /** Remove a custom area (soft delete); built-in areas can only be hidden. */
  remove(id: string): Promise<void>;
  readonly table: Table<AreaRow, string>;
}

export function createAreasApi(table: Table<AreaRow, string>, events: EventBus): AreasApi {
  const all = async () => mergeAreas(await table.toArray());

  const write = async (area: LifeArea, existing: AreaRow | undefined) => {
    const now = nowIso();
    const row: AreaRow = {
      ...existing,
      id: area.id,
      name: area.name,
      icon: area.icon,
      order: area.order,
      hidden: area.hidden,
      description: area.description,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };
    await table.put(row);
    await events.emit(existing ? "entity.updated" : "entity.created", { entityType: AREA_ENTITY, id: row.id });
  };

  const api: AreasApi = {
    table,
    async list(options) {
      const areas = await all();
      return options?.includeHidden ? areas : areas.filter((a) => !a.hidden);
    },
    async get(id) {
      if (!id) return undefined;
      return (await all()).find((a) => a.id === id);
    },
    async save(input) {
      const areas = await all();
      const current = input.id ? areas.find((a) => a.id === input.id) : undefined;
      if (input.id && !current) throw new Error(`area ${input.id} not found`);
      const name = (input.name ?? current?.name ?? "").trim();
      if (!name) throw new Error("اسم المجال مطلوب");
      const area: LifeArea = {
        id: current?.id ?? uuidv7(),
        name,
        icon: input.icon ?? current?.icon ?? "star",
        order: input.order ?? current?.order ?? Math.max(-1, ...areas.map((a) => a.order)) + 1,
        hidden: input.hidden ?? current?.hidden ?? false,
        description: (input.description ?? current?.description ?? "").trim(),
        builtIn: current?.builtIn ?? false,
      };
      await write(area, current ? await table.get(area.id) : undefined);
      return area;
    },
    async reorder(ids) {
      const areas = await all();
      for (const [order, id] of ids.entries()) {
        const area = areas.find((a) => a.id === id);
        if (area && area.order !== order) await write({ ...area, order }, await table.get(id));
      }
    },
    async remove(id) {
      if (BUILT_IN.has(id)) throw new Error("المجالات الأساسية تُخفى ولا تُحذف");
      const existing = await table.get(id);
      if (!existing || existing.deletedAt) return;
      const now = nowIso();
      await table.put({ ...existing, deletedAt: now, updatedAt: now });
      await events.emit("entity.deleted", { entityType: AREA_ENTITY, id });
    },
  };
  return api;
}
