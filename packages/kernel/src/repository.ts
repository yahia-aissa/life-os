import type { Table } from "dexie";
import type { EventBus } from "./events";
import { nowIso, uuidv7 } from "./ids";

/** Columns every entity in the system has. */
export interface BaseEntity {
  id: string;
  createdAt: string;
  updatedAt: string;
  /** Soft delete — required for sync; rows are never hard-deleted by modules. */
  deletedAt: string | null;
  /** Free-form extension point that avoids migrations for small additions. */
  meta?: Record<string, unknown>;
}

export type NewEntity<T extends BaseEntity> = Omit<
  T,
  "id" | "createdAt" | "updatedAt" | "deletedAt"
> & { id?: string };

export type EntityPatch<T extends BaseEntity> = Partial<
  Omit<T, "id" | "createdAt" | "updatedAt" | "deletedAt">
>;

export interface Repository<T extends BaseEntity> {
  readonly entityType: string;
  readonly table: Table<T, string>;
  create(input: NewEntity<T>): Promise<T>;
  get(id: string): Promise<T | undefined>;
  update(id: string, patch: EntityPatch<T>): Promise<T>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** All non-deleted rows, optionally filtered. */
  list(filter?: (row: T) => boolean): Promise<T[]>;
}

export function createRepository<T extends BaseEntity>(
  table: Table<T, string>,
  entityType: string,
  events: EventBus,
): Repository<T> {
  return {
    entityType,
    table,

    async create(input) {
      const now = nowIso();
      const row = {
        ...input,
        id: input.id ?? uuidv7(),
        createdAt: now,
        updatedAt: now,
        deletedAt: null,
      } as T;
      await table.add(row);
      await events.emit("entity.created", { entityType, id: row.id });
      return row;
    },

    get(id) {
      return table.get(id);
    },

    async update(id, patch) {
      const existing = await table.get(id);
      if (!existing) throw new Error(`${entityType} ${id} not found`);
      const row = { ...existing, ...patch, updatedAt: nowIso() } as T;
      await table.put(row);
      await events.emit("entity.updated", { entityType, id });
      return row;
    },

    async remove(id) {
      const existing = await table.get(id);
      if (!existing || existing.deletedAt) return;
      await table.put({ ...existing, deletedAt: nowIso(), updatedAt: nowIso() });
      await events.emit("entity.deleted", { entityType, id });
    },

    async restore(id) {
      const existing = await table.get(id);
      if (!existing) return;
      await table.put({ ...existing, deletedAt: null, updatedAt: nowIso() });
      await events.emit("entity.updated", { entityType, id });
    },

    async list(filter) {
      return table
        .filter((row) => row.deletedAt === null && (!filter || filter(row)))
        .toArray();
    },
  };
}
