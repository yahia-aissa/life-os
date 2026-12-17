import type { Table } from "dexie";
import { nowIso, uuidv7 } from "./ids";

/**
 * Generic, cross-module relations: "this note is about that book",
 * "this habit serves that goal". Modules never hold foreign keys into other
 * modules' tables — they create links instead.
 */
export interface EntityRef {
  type: string;
  id: string;
}

export interface Link {
  id: string;
  sourceType: string;
  sourceId: string;
  targetType: string;
  targetId: string;
  /** e.g. "serves", "about", "blocks", "mentions" */
  relation: string;
  createdAt: string;
}

export interface LinksApi {
  link(source: EntityRef, target: EntityRef, relation: string): Promise<Link>;
  unlink(linkId: string): Promise<void>;
  /** Links where the entity is the source. */
  from(source: EntityRef, relation?: string): Promise<Link[]>;
  /** Links where the entity is the target (backlinks). */
  to(target: EntityRef, relation?: string): Promise<Link[]>;
  /** Backlinks of many entities in one read (instead of one `to` per entity). */
  toMany(targets: EntityRef[], relation?: string): Promise<Link[]>;
}

export const LINKS_TABLE = "core_links";
export const LINKS_SCHEMA =
  "id, [sourceType+sourceId], [targetType+targetId], relation";

export function createLinksApi(table: Table<Link, string>): LinksApi {
  return {
    async link(source, target, relation) {
      const existing = await table
        .where("[sourceType+sourceId]")
        .equals([source.type, source.id])
        .filter(
          (l) =>
            l.targetType === target.type &&
            l.targetId === target.id &&
            l.relation === relation,
        )
        .first();
      if (existing) return existing;

      const link: Link = {
        id: uuidv7(),
        sourceType: source.type,
        sourceId: source.id,
        targetType: target.type,
        targetId: target.id,
        relation,
        createdAt: nowIso(),
      };
      await table.add(link);
      return link;
    },

    async unlink(linkId) {
      await table.delete(linkId);
    },

    from(source, relation) {
      return table
        .where("[sourceType+sourceId]")
        .equals([source.type, source.id])
        .filter((l) => !relation || l.relation === relation)
        .toArray();
    },

    async toMany(targets, relation) {
      if (!targets.length) return [];
      return table
        .where("[targetType+targetId]")
        .anyOf(targets.map((t) => [t.type, t.id]))
        .filter((l) => !relation || l.relation === relation)
        .toArray();
    },

    to(target, relation) {
      return table
        .where("[targetType+targetId]")
        .equals([target.type, target.id])
        .filter((l) => !relation || l.relation === relation)
        .toArray();
    },
  };
}
