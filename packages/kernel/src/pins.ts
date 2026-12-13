import type { Table } from "dexie";
import { nowIso, uuidv7 } from "./ids";
import type { EntityRef } from "./links";

/**
 * Quick-access shortcuts: references to existing things (a page, an area, a
 * goal, a project…), never copies. A shortcut whose item was deleted stays
 * until the person removes it, and is shown as unavailable.
 * Kept in the kernel table `core_pins`, so it syncs and is backed up.
 */
export interface Pin {
  id: string;
  type: string;
  refId: string;
  order: number;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
}

export const PINS_TABLE = "core_pins";
export const PINS_SCHEMA = "id, [type+refId], order";

export interface PinsApi {
  list(): Promise<Pin[]>;
  isPinned(ref: EntityRef): Promise<boolean>;
  pin(ref: EntityRef): Promise<Pin>;
  unpin(ref: EntityRef): Promise<void>;
  /** Removes one shortcut (the item itself is untouched). */
  remove(id: string): Promise<void>;
  reorder(ids: string[]): Promise<void>;
  table: Table<Pin, string>;
}

export function createPinsApi(table: Table<Pin, string>): PinsApi {
  const rows = (ref: EntityRef) => table.where("[type+refId]").equals([ref.type, ref.id]).toArray();
  const api: PinsApi = {
    table,
    list: async () => (await table.toArray()).filter((p) => !p.deletedAt).sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt)),
    isPinned: async (ref) => (await rows(ref)).some((p) => !p.deletedAt),
    async pin(ref) {
      const existing = await rows(ref);
      const live = existing.find((p) => !p.deletedAt);
      if (live) return live;
      const all = await api.list();
      const order = all.length ? Math.max(...all.map((p) => p.order)) + 1 : 0;
      const now = nowIso();
      const old = existing[0];
      if (old) {
        // bring back the same row (no duplicate after sync)
        const back = { ...old, order, deletedAt: null, updatedAt: now };
        await table.put(back);
        return back;
      }
      const pin: Pin = { id: uuidv7(), type: ref.type, refId: ref.id, order, createdAt: now, updatedAt: now, deletedAt: null };
      await table.add(pin);
      return pin;
    },
    async unpin(ref) {
      for (const p of await rows(ref)) if (!p.deletedAt) await api.remove(p.id);
    },
    async remove(id) {
      const now = nowIso();
      await table.update(id, { deletedAt: now, updatedAt: now });
    },
    async reorder(ids) {
      const now = nowIso();
      for (const [order, id] of ids.entries()) {
        const p = await table.get(id);
        if (p && p.order !== order) await table.update(id, { order, updatedAt: now });
      }
    },
  };
  return api;
}
