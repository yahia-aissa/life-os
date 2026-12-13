import type { Table } from "dexie";
import type { EventBus } from "./events";
import { nowIso, uuidv7 } from "./ids";
import type { EntityRef, LinksApi } from "./links";
import type { BaseEntity } from "./repository";

/**
 * Life areas — the shared backbone for vision, goals, projects, tasks, habits,
 * calendar, notes, reviews and analytics (ADR-0007). Modules reference areas
 * by id (`areaId` field, or a link with relation "area"), never by name.
 *
 * Areas are the person's own data: a few default areas exist from the start
 * (stable ids such as "faith"), and the person can rename, recolor, reorder,
 * nest, hide, archive, delete them or add new ones. Edits live in the kernel
 * table `core_areas`, which syncs and is backed up like any other table.
 * A row whose id matches a default area overrides it; a deleted row removes it.
 */
export type AreaPriority = "high" | "medium" | "low";

export interface LifeArea {
  id: string;
  name: string;
  icon: string;
  /** key of AREA_COLORS */
  color: string;
  /** one-line description of what the area covers */
  description: string;
  /** the person's vision and ambitions for this area, may be empty */
  vision: string;
  /** parent area for sub-areas, null for top-level areas */
  parentId: string | null;
  /** lower comes first among siblings */
  order: number;
  /** how important the area is in the person's life, 1 (low) … 5 (essential) */
  importance: number;
  /** current priority — what deserves attention in this season */
  priority: AreaPriority;
  /** hidden from overviews and the wheel; still usable everywhere */
  hidden: boolean;
  /** archived areas are not offered for new items but still name old ones */
  archivedAt: string | null;
  /** true for the areas that ship with the app */
  builtIn: boolean;
}

export interface AreaRow extends BaseEntity {
  name: string;
  icon: string;
  color?: string;
  description?: string;
  vision?: string;
  parentId?: string | null;
  order: number;
  importance?: number;
  priority?: AreaPriority;
  hidden: boolean;
  archivedAt?: string | null;
}

export const AREAS_TABLE = "core_areas";
export const AREAS_SCHEMA = "id";
export const AREA_ENTITY = "area";
/** Relation of a link from any entity to an area: link(item → {type:"area", id}, "area"). */
export const AREA_LINK = "area";

/** Calm colors that read well on both the dark and the light theme. */
export const AREA_COLORS: Record<string, { label: string; hex: string }> = {
  emerald: { label: "زمردي", hex: "#3eb489" },
  rose: { label: "وردي", hex: "#e2708f" },
  amber: { label: "كهرماني", hex: "#e89a4e" },
  teal: { label: "فيروزي", hex: "#2fa9a9" },
  sky: { label: "سماوي", hex: "#5b95e6" },
  violet: { label: "بنفسجي", hex: "#9583ef" },
  orange: { label: "برتقالي", hex: "#ee8659" },
  gold: { label: "ذهبي", hex: "#c9a43c" },
  indigo: { label: "نيلي", hex: "#7380ea" },
  lime: { label: "ليموني", hex: "#7fb24a" },
  coral: { label: "مرجاني", hex: "#e8705f" },
  slate: { label: "رمادي", hex: "#8b97ab" },
};

export const AREA_PRIORITY_LABEL: Record<AreaPriority, string> = { high: "أولوية عالية", medium: "أولوية متوسطة", low: "أولوية منخفضة" };
export const AREA_IMPORTANCE_LABEL = ["", "ثانوي", "مفيد", "مهم", "مهم جداً", "أساسي"] as const;

/** Icons offered when choosing an area's icon (names from @life-os/ui). */
export const AREA_ICONS = ["heart", "moon", "zap", "flame", "work", "users", "learning", "book", "brain", "growth", "user", "wallet", "palette", "mic", "star", "sun", "home", "goals", "flag", "chat", "compass", "idea"] as const;

const base = { vision: "", parentId: null, importance: 3, priority: "medium" as AreaPriority, hidden: false, archivedAt: null, builtIn: true };
export const DEFAULT_AREAS: readonly LifeArea[] = [
  { id: "faith", name: "الجانب الروحي والإيماني", icon: "heart", color: "emerald", description: "علاقتي بالله: الصلاة والقرآن والأذكار والدعاء." },
  { id: "health", name: "الصحة والرياضة", icon: "zap", color: "rose", description: "الجسد والطاقة: الرياضة والنوم والتغذية." },
  { id: "work", name: "العمل وريادة الأعمال", icon: "work", color: "amber", description: "مساري المهني ومشاريعي وأعمالي." },
  { id: "community", name: "العمل الجمعوي والمجتمعي", icon: "users", color: "teal", description: "خدمة المجتمع والتطوع والجمعيات." },
  { id: "learning", name: "التعلم والتطوير المعرفي", icon: "learning", color: "sky", description: "القراءة واللغات والمهارات الجديدة." },
  { id: "personal", name: "التطوير الشخصي", icon: "growth", color: "violet", description: "الأخلاق والعادات وتنظيم الذات." },
  { id: "family", name: "العائلة والعلاقات الاجتماعية", icon: "home", color: "orange", description: "الأهل والأصدقاء وصلة الرحم." },
  { id: "money", name: "الإدارة المالية الشخصية", icon: "wallet", color: "gold", description: "الدخل والإنفاق والادخار والاستثمار." },
  { id: "talents", name: "المواهب والهوايات", icon: "palette", color: "indigo", description: "المواهب والهوايات التي أحبها وأنمّيها." },
  { id: "leisure", name: "الترفيه والاستجمام", icon: "sun", color: "lime", description: "الراحة والسفر والاستمتاع المتوازن." },
].map((a, i) => ({ ...base, ...a, order: i }));

const BUILT_IN = new Map(DEFAULT_AREAS.map((a) => [a.id, a]));

export function areaColor(area: Pick<LifeArea, "color"> | undefined): string {
  return AREA_COLORS[area?.color ?? ""]?.hex ?? AREA_COLORS.slate!.hex;
}

const clampImportance = (n: unknown) => (typeof n === "number" && Number.isFinite(n) ? Math.min(5, Math.max(1, Math.round(n))) : 3);
const asPriority = (p: unknown): AreaPriority => (p === "high" || p === "low" ? p : "medium");

/**
 * The person's areas: defaults overridden by their rows, plus their own areas,
 * in order. A deleted row removes the area (default or not). Rows written by
 * older versions (without the newer fields) get sensible values.
 */
export function mergeAreas(rows: readonly AreaRow[]): LifeArea[] {
  const byId = new Map<string, LifeArea>(DEFAULT_AREAS.map((a) => [a.id, a]));
  for (const r of rows) {
    if (r.deletedAt) {
      byId.delete(r.id);
      continue;
    }
    const d = BUILT_IN.get(r.id);
    byId.set(r.id, {
      id: r.id,
      name: r.name,
      icon: r.icon,
      color: r.color && AREA_COLORS[r.color] ? r.color : d?.color ?? "slate",
      description: r.description ?? d?.description ?? "",
      vision: r.vision ?? "",
      parentId: r.parentId ?? null,
      order: r.order,
      importance: clampImportance(r.importance),
      priority: asPriority(r.priority),
      hidden: !!r.hidden,
      archivedAt: r.archivedAt ?? null,
      builtIn: !!d,
    });
  }
  // a parent that no longer exists makes its children top-level
  for (const a of byId.values()) if (a.parentId && !byId.has(a.parentId)) a.parentId = null;
  return [...byId.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ar"));
}

/** Ids of an area's sub-areas at any depth (not including the area itself). */
export function areaDescendants(areas: readonly LifeArea[], id: string): string[] {
  const out: string[] = [];
  const walk = (pid: string) => {
    for (const a of areas) if (a.parentId === pid && !out.includes(a.id)) { out.push(a.id); walk(a.id); }
  };
  walk(id);
  return out;
}

/** Would making `parentId` the parent of `id` create a loop? */
export function wouldCreateCycle(areas: readonly LifeArea[], id: string, parentId: string | null): boolean {
  if (!parentId) return false;
  return parentId === id || areaDescendants(areas, id).includes(parentId);
}

/** Areas in tree order (each parent followed by its sub-areas), with their depth. */
export function areaTree(areas: readonly LifeArea[]): (LifeArea & { depth: number })[] {
  const ids = new Set(areas.map((a) => a.id));
  const out: (LifeArea & { depth: number })[] = [];
  const walk = (pid: string | null, depth: number) => {
    for (const a of areas) {
      const parent = a.parentId && ids.has(a.parentId) ? a.parentId : null;
      if (parent === pid) { out.push({ ...a, depth }); walk(a.id, depth + 1); }
    }
  };
  walk(null, 0);
  return out;
}

export interface AreaInput {
  id?: string;
  name?: string;
  icon?: string;
  color?: string;
  description?: string;
  vision?: string;
  parentId?: string | null;
  order?: number;
  importance?: number;
  priority?: AreaPriority;
  hidden?: boolean;
}

/**
 * Something that belongs to an area, gathered from every module (ADR-0007).
 * `type` is the entity type ("goal", "task", "habit", "event", "note"…), so
 * future modules appear without any change here.
 */
export interface AreaItem {
  areaId: string;
  type: string;
  id: string;
  title: string;
  icon: string;
  path: string;
  subtitle?: string;
  /** free status from the owning module ("active", "done", "paused"…) */
  status?: string;
  done?: boolean;
  /** 0–100 for measurable items (e.g. goals with key results); null when not measurable */
  progress?: number | null;
  /** due date or day of the item, YYYY-MM-DD */
  date?: string;
  /** field on the item ("direct"), an explicit link ("link"), or through a parent such as a project ("inherited") */
  via: "direct" | "link" | "inherited";
}

/** What a module contributes: its own items that carry an area (e.g. goals with `areaId`). */
export interface AreaItemsProvider {
  items(): Promise<Omit<AreaItem, "via">[]>;
}

export interface AreasApi {
  /** Areas in order; archived ones only with `includeArchived`. Hidden areas are included. */
  list(options?: { includeArchived?: boolean }): Promise<LifeArea[]>;
  /** Any existing area by id, archived ones included. */
  get(id: string | null | undefined): Promise<LifeArea | undefined>;
  /** Create (no id) or change an area. Refuses loops between sub-areas. */
  save(input: AreaInput): Promise<LifeArea>;
  /** New order of sibling areas: `ids` in the order they should appear. */
  reorder(ids: string[]): Promise<void>;
  archive(id: string, archived?: boolean): Promise<void>;
  /** Delete (soft): sub-areas move up to the deleted area's parent. */
  remove(id: string): Promise<void>;
  /** Bring back a deleted area. */
  restore(id: string): Promise<void>;
  /** Deleted areas that can be restored. */
  deleted(): Promise<LifeArea[]>;
  /** Attach any entity to an area (no change to the owning module). */
  link(ref: EntityRef, areaId: string): Promise<void>;
  unlink(ref: EntityRef, areaId: string): Promise<void>;
  /** Areas an entity is linked to (explicit links only). */
  linkedAreas(ref: EntityRef): Promise<string[]>;
  readonly table: Table<AreaRow, string>;
}

export function createAreasApi(table: Table<AreaRow, string>, events: EventBus, links: LinksApi): AreasApi {
  const all = async () => mergeAreas(await table.toArray());

  const write = async (area: LifeArea) => {
    const existing = await table.get(area.id);
    const now = nowIso();
    const row: AreaRow = {
      ...existing,
      id: area.id,
      name: area.name,
      icon: area.icon,
      color: area.color,
      description: area.description,
      vision: area.vision,
      parentId: area.parentId,
      order: area.order,
      importance: area.importance,
      priority: area.priority,
      hidden: area.hidden,
      archivedAt: area.archivedAt,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      deletedAt: null,
    };
    await table.put(row);
    await events.emit(existing && !existing.deletedAt ? "entity.updated" : "entity.created", { entityType: AREA_ENTITY, id: row.id });
  };

  const api: AreasApi = {
    table,
    async list(options) {
      const areas = await all();
      return options?.includeArchived ? areas : areas.filter((a) => !a.archivedAt);
    },
    async get(id) {
      if (!id) return undefined;
      return (await all()).find((a) => a.id === id);
    },
    async save(input) {
      const areas = await all();
      const current = input.id ? areas.find((a) => a.id === input.id) : undefined;
      if (input.id && !current) throw new Error("المجال غير موجود");
      const name = (input.name ?? current?.name ?? "").trim();
      if (!name) throw new Error("اسم المجال مطلوب");
      const id = current?.id ?? uuidv7();
      const parentId = input.parentId === undefined ? current?.parentId ?? null : input.parentId;
      if (parentId && !areas.some((a) => a.id === parentId)) throw new Error("المجال الأب غير موجود");
      if (wouldCreateCycle(areas, id, parentId)) throw new Error("لا يمكن أن يكون المجال فرعاً من نفسه أو من أحد فروعه");
      const siblings = areas.filter((a) => a.parentId === parentId && a.id !== id);
      const area: LifeArea = {
        id,
        name,
        icon: input.icon ?? current?.icon ?? "star",
        color: input.color && AREA_COLORS[input.color] ? input.color : current?.color ?? "slate",
        description: (input.description ?? current?.description ?? "").trim(),
        vision: (input.vision ?? current?.vision ?? "").trim(),
        parentId,
        order: input.order ?? (current && current.parentId === parentId ? current.order : Math.max(-1, ...siblings.map((a) => a.order)) + 1),
        importance: clampImportance(input.importance ?? current?.importance),
        priority: asPriority(input.priority ?? current?.priority),
        hidden: input.hidden ?? current?.hidden ?? false,
        archivedAt: current?.archivedAt ?? null,
        builtIn: current?.builtIn ?? false,
      };
      await write(area);
      return area;
    },
    async reorder(ids) {
      const areas = await all();
      for (const [order, id] of ids.entries()) {
        const area = areas.find((a) => a.id === id);
        if (area && area.order !== order) await write({ ...area, order });
      }
    },
    async archive(id, archived = true) {
      const area = (await all()).find((a) => a.id === id);
      if (!area || !!area.archivedAt === archived) return;
      await write({ ...area, archivedAt: archived ? nowIso() : null });
    },
    async remove(id) {
      const areas = await all();
      const area = areas.find((a) => a.id === id);
      if (!area) return;
      for (const child of areas.filter((a) => a.parentId === id)) await write({ ...child, parentId: area.parentId });
      const existing = await table.get(id);
      const now = nowIso();
      await table.put({ ...(existing ?? { ...area, createdAt: now }), deletedAt: now, updatedAt: now } as AreaRow);
      await events.emit("entity.deleted", { entityType: AREA_ENTITY, id });
    },
    async restore(id) {
      const existing = await table.get(id);
      if (!existing?.deletedAt) return;
      await table.put({ ...existing, deletedAt: null, updatedAt: nowIso() });
      await events.emit("entity.updated", { entityType: AREA_ENTITY, id });
    },
    async deleted() {
      const rows = (await table.toArray()).filter((r) => r.deletedAt);
      return mergeAreas(rows.map((r) => ({ ...r, deletedAt: null }))).filter((a) => rows.some((r) => r.id === a.id));
    },
    async link(ref, areaId) {
      await links.link(ref, { type: AREA_ENTITY, id: areaId }, AREA_LINK);
    },
    async unlink(ref, areaId) {
      for (const l of await links.from(ref, AREA_LINK)) if (l.targetType === AREA_ENTITY && l.targetId === areaId) await links.unlink(l.id);
    },
    async linkedAreas(ref) {
      return (await links.from(ref, AREA_LINK)).filter((l) => l.targetType === AREA_ENTITY).map((l) => l.targetId);
    },
  };
  return api;
}
