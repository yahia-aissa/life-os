import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "adhkar";
/** A set of adhkar (morning, evening…) as a linkable item: routine steps, calendar blocks, pins. */
export const SET_ENTITY = "adhkar-set";

/** A starred dhikr or dua (a book item id, or "personal:<id>"). */
export interface Favorite extends BaseEntity {
  ref: string;
}

/** A personal dua — the person's own words, shown apart from the narrated ones. */
export interface PersonalDua extends BaseEntity {
  title: string;
  text: string;
  topic: string;
  note: string;
}

export interface AdhkarSettings extends BaseEntity {
  /** life area the module belongs to (chosen by the person, by id) */
  areaId: string | null;
  /** set id → habit marked practiced when the whole set is read (the habit's one record) */
  habits: Record<string, string>;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "adhkar.set.completed": { setId: string; date: string };
  }
}
