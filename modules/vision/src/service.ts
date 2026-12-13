import { AREA_COLORS, localDate, nowIso, type EntityRef, type ModuleContext } from "@life-os/kernel";
import {
  FUTURE_SELF_SHEET,
  HORIZONS,
  LEGACY_SHEET,
  LIFE_VISION_ID,
  MISSION_SHEET,
  ROLE_ENTITY,
  SERVES,
  SHEETS,
  STATEMENT_ID,
  VALUE_ENTITY,
  VISION_ENTITY,
  type BoardImage,
  type BoardItem,
  type BoardKind,
  type BoardSize,
  type CoreValue,
  type Horizon,
  type LifeRole,
  type ReviewKind,
  type SheetDef,
  type SheetId,
  type StrategicReview,
  type VersionEntry,
  type Vision,
  type VisionStatement,
} from "./types";

/* =========================================================================
 * Pure helpers
 * ========================================================================= */

export const EMPTY_STATEMENT = { mission: "", vision: "", values: [], fields: {} } as Pick<VisionStatement, "mission" | "vision" | "values" | "fields">;

/** Trimmed, non-empty, without duplicates, order kept. */
export function cleanList(list: readonly string[] | undefined): string[] {
  const out: string[] = [];
  for (const raw of list ?? []) {
    const v = raw.trim();
    if (v && !out.includes(v)) out.push(v);
  }
  return out;
}

/** The fields of a sheet as plain text by key (the mission sits on its own column for the Today widget). */
export function sheetData(def: SheetDef, row: Pick<VisionStatement, "mission" | "fields"> | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of def.fields) {
    out[field.key] = (def.id === STATEMENT_ID && field.key === "mission" ? row?.mission : row?.fields?.[field.key]) ?? "";
  }
  return out;
}

export function hasContent(data: Record<string, string | string[] | null | undefined>): boolean {
  return Object.values(data).some((v) => (Array.isArray(v) ? v.length > 0 : !!v && String(v).trim() !== ""));
}

/** How filled a sheet is: fields with text / all fields. */
export function sheetProgress(def: SheetDef, data: Record<string, string>): { filled: number; total: number } {
  return { filled: def.fields.filter((f) => data[f.key]?.trim()).length, total: def.fields.length };
}

/** Same day `years` later (29 Feb falls back to 28 Feb). */
export function addYears(day: string, years: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const ty = y + years;
  const last = new Date(Date.UTC(ty, m, 0)).getUTCDate();
  return `${ty}-${String(m).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

export function horizonYears(h: Horizon): number | null {
  return h === "5y" ? 5 : h === "10y" ? 10 : h === "20y" ? 20 : null;
}

export function horizonLabel(v: Pick<Vision, "horizon" | "label">): string {
  return v.horizon === "custom" ? v.label || "أفق مخصص" : HORIZONS.find((h) => h.value === v.horizon)?.label ?? "";
}

/** Timeline order: by target date (sooner first), undated custom visions next, the lifetime vision last. */
export function sortVisions<T extends Pick<Vision, "horizon" | "targetDate" | "createdAt">>(visions: T[]): T[] {
  const rank = (v: T) => (v.horizon === "life" ? 2 : v.targetDate ? 0 : 1);
  return [...visions].sort((a, b) => rank(a) - rank(b) || (a.targetDate ?? "").localeCompare(b.targetDate ?? "") || a.createdAt.localeCompare(b.createdAt));
}

/** The vision that guides now: the nearest one still ahead, else the lifetime vision, else the latest. */
export function currentVision<T extends Pick<Vision, "horizon" | "targetDate" | "createdAt" | "archivedAt">>(visions: T[], today = localDate()): T | undefined {
  const active = sortVisions(visions.filter((v) => !v.archivedAt));
  return active.find((v) => v.targetDate && v.targetDate >= today) ?? active.find((v) => v.horizon === "life") ?? active.at(-1);
}

/** Whole years (rounded down) from `from` to `to`; negative when past. */
export function yearsUntil(to: string, from = localDate()): number {
  const [fy, fm, fd] = from.split("-").map(Number) as [number, number, number];
  const [ty, tm, td] = to.split("-").map(Number) as [number, number, number];
  let years = ty - fy;
  if (tm < fm || (tm === fm && td < fd)) years -= 1;
  return years;
}

/** Keep a previous state only once per editing session (an edit after `gapMs` of quiet starts a new one). */
export const SNAPSHOT_GAP_MS = 6 * 60 * 60 * 1000;
export function needsSnapshot(lastAt: string | undefined, now: string, gapMs = SNAPSHOT_GAP_MS): boolean {
  return !lastAt || Date.parse(now) - Date.parse(lastAt) >= gapMs;
}

export type DiffPart = { text: string; type: "same" | "add" | "del" };

/** Word-level diff (LCS), whitespace kept, for comparing two versions of a text. */
export function wordDiff(before: string, after: string): DiffPart[] {
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  if (a.length * b.length > 4_000_000) {
    return [...(before ? [{ text: before, type: "del" as const }] : []), ...(after ? [{ text: after, type: "add" as const }] : [])];
  }
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
    }
  }
  const out: DiffPart[] = [];
  const push = (text: string, type: DiffPart["type"]) => {
    const last = out.at(-1);
    if (last && last.type === type) last.text += text;
    else out.push({ text, type });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push(a[i]!, "same"); i++; j++; }
    else if (dp[i + 1]![j]! >= dp[i]![j + 1]!) push(a[i++]!, "del");
    else push(b[j++]!, "add");
  }
  while (i < a.length) push(a[i++]!, "del");
  while (j < b.length) push(b[j++]!, "add");
  return out;
}

/** Field-by-field comparison of two snapshots; lists are compared as lines. */
export function compareData(before: Record<string, string | string[]>, after: Record<string, string | string[]>) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])];
  const text = (v: string | string[] | undefined) => (Array.isArray(v) ? v.join("\n") : (v ?? ""));
  return keys.map((key) => {
    const a = text(before[key]);
    const b = text(after[key]);
    return { key, changed: a !== b, parts: wordDiff(a, b) };
  });
}

const validColor = (c: string | undefined, fallback: string) => (c && AREA_COLORS[c] ? c : fallback);

/* =========================================================================
 * Service
 * ========================================================================= */

export interface VisionInput {
  id?: string;
  horizon: Horizon;
  label?: string;
  title: string;
  description?: string;
  targetDate?: string | null;
  ambitions?: string[];
  areaIds?: string[];
}

export interface ValueInput {
  id?: string;
  name: string;
  icon?: string;
  color?: string;
  definition?: string;
  behaviors?: string[];
  areaIds?: string[];
}

export interface RoleInput {
  id?: string;
  name: string;
  icon?: string;
  color?: string;
  description?: string;
  responsibilities?: string[];
  ambitions?: string[];
  areaId?: string | null;
}

export interface BoardInput {
  kind: BoardKind;
  text?: string;
  caption?: string;
  size?: BoardSize;
  color?: string;
  visionId?: string | null;
  areaId?: string | null;
}

export interface ReviewInput {
  id?: string;
  date?: string;
  kind: ReviewKind;
  title?: string;
  answers?: Record<string, string>;
  notes?: string;
  decisions?: string[];
}

export interface VisionDoc {
  docKey: string;
  title: string;
  data: Record<string, string | string[]>;
}

const visionData = (v: Pick<Vision, "title" | "description" | "ambitions" | "targetDate">) => ({ title: v.title, description: v.description, ambitions: v.ambitions, targetDate: v.targetDate ?? "" });
const valueData = (v: Pick<CoreValue, "name" | "definition" | "behaviors">) => ({ name: v.name, definition: v.definition, behaviors: v.behaviors });
const roleData = (r: Pick<LifeRole, "name" | "description" | "responsibilities" | "ambitions">) => ({ name: r.name, description: r.description, responsibilities: r.responsibilities, ambitions: r.ambitions });

const MAX_IMAGE_CHARS = 3_000_000;

export function createVisionService(ctx: ModuleContext) {
  const statements = ctx.repository<VisionStatement>("statements", "vision-statement");
  const visions = ctx.repository<Vision>("visions", VISION_ENTITY);
  const values = ctx.repository<CoreValue>("values", VALUE_ENTITY);
  const roles = ctx.repository<LifeRole>("roles", ROLE_ENTITY);
  const board = ctx.repository<BoardItem>("board", "vision-board-item");
  const images = ctx.repository<BoardImage>("images", "vision-board-image");
  const reviews = ctx.repository<StrategicReview>("reviews", "vision-review");
  const history = ctx.repository<VersionEntry>("history", "vision-version");

  const alive = <T extends { deletedAt: string | null }>(row: T | undefined) => (row && !row.deletedAt ? row : undefined);
  const byOrder = <T extends { order: number; createdAt: string }>(rows: T[]) => rows.sort((a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt));

  /** Keeps the previous state of a document before it changes (once per editing session). */
  async function track(docKey: string, title: string, before: Record<string, string | string[]>, after: Record<string, string | string[]>) {
    if (JSON.stringify(before) === JSON.stringify(after) || !hasContent(before)) return;
    const now = nowIso();
    const last = (await history.list((h) => h.docKey === docKey)).sort((a, b) => b.at.localeCompare(a.at))[0];
    if (!needsSnapshot(last?.at, now)) return;
    await history.create({ docKey, title, data: before, at: now, reason: "edit", reviewId: null });
  }

  const getSheet = async (id: SheetId) => alive(await statements.get(id));

  /** Moves data written by the first version of this page (one vision text, values inside the statement). */
  async function migrate() {
    const main = await statements.get(STATEMENT_ID);
    if (!main) return;
    const tryCreate = async (fn: () => Promise<unknown>) => {
      try { await fn(); } catch { /* created meanwhile by a parallel call */ }
    };
    if (main.vision?.trim() && !(await visions.get(LIFE_VISION_ID))) {
      await tryCreate(() => visions.create({ id: LIFE_VISION_ID, horizon: "life", label: "", title: "رؤيتي للحياة", description: main.vision.trim(), targetDate: null, ambitions: [], areaIds: [], archivedAt: null }));
    }
    let order = (await values.list()).length;
    for (const v of main.values ?? []) {
      if (await values.get(v.id)) continue;
      await tryCreate(() => values.create({ id: v.id, name: v.name, icon: "star", color: "gold", definition: v.meaning ?? "", behaviors: [], order: order++, areaIds: [], archivedAt: null }));
    }
  }

  async function saveSheet(def: SheetDef, patch: Record<string, string>) {
    const existing = await statements.get(def.id);
    const before = sheetData(def, alive(existing));
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(patch)) if (def.fields.some((f) => f.key === k)) clean[k] = v.trim();
    const after = { ...before, ...clean };
    if (JSON.stringify(before) === JSON.stringify(after) && existing && !existing.deletedAt) return existing;
    await track(def.docKey, def.title, before, after);
    const { mission, ...rest } = after;
    const columns = def.id === STATEMENT_ID ? { mission: mission ?? "", fields: { ...(existing?.fields ?? {}), ...rest } } : { fields: { ...(existing?.fields ?? {}), ...after } };
    let row: VisionStatement;
    if (!existing) row = await statements.create({ id: def.id, ...EMPTY_STATEMENT, ...columns });
    else {
      if (existing.deletedAt) await statements.restore(def.id);
      row = await statements.update(def.id, columns);
    }
    if (def.id === STATEMENT_ID) await ctx.events.emit("vision.statement.saved", { mission: row.mission });
    return row;
  }

  async function documents(): Promise<VisionDoc[]> {
    const docs: VisionDoc[] = [];
    for (const def of SHEETS) docs.push({ docKey: def.docKey, title: def.title, data: sheetData(def, await getSheet(def.id)) });
    for (const v of await visions.list()) docs.push({ docKey: `vision:${v.id}`, title: v.title, data: visionData(v) });
    for (const v of await values.list()) docs.push({ docKey: `value:${v.id}`, title: `قيمة: ${v.name}`, data: valueData(v) });
    for (const r of await roles.list()) docs.push({ docKey: `role:${r.id}`, title: `دور: ${r.name}`, data: roleData(r) });
    return docs;
  }

  return {
    statements, visions, values, roles, board, images, reviews, history,
    migrate,
    getSheet,
    sheet: async (def: SheetDef) => sheetData(def, await getSheet(def.id)),
    saveSheet,
    saveField: (def: SheetDef, key: string, text: string) => saveSheet(def, { [key]: text }),
    /** Kept for the Today widget and older callers: the mission text. */
    saveMission: (mission: string) => saveSheet(MISSION_SHEET, { mission }),
    documents,

    /* ---------------- visions ---------------- */
    async listVisions(options: { includeArchived?: boolean } = {}) {
      return sortVisions(await visions.list((v) => options.includeArchived || !v.archivedAt));
    },

    async saveVision(input: VisionInput): Promise<Vision> {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب عنواناً للرؤية");
      const custom = input.horizon === "custom";
      const label = custom ? (input.label?.trim() || "أفق مخصص") : "";
      if (input.targetDate && !/^\d{4}-\d{2}-\d{2}$/.test(input.targetDate)) throw new Error("تاريخ غير صالح");
      const areas = await ctx.areas.list({ includeArchived: true });
      const data = {
        horizon: input.horizon,
        label,
        title,
        description: (input.description ?? "").trim(),
        targetDate: input.horizon === "life" ? null : (input.targetDate ?? null),
        ambitions: cleanList(input.ambitions),
        areaIds: [...new Set(input.areaIds ?? [])].filter((id) => areas.some((a) => a.id === id)),
      };
      if (input.id) {
        const existing = await visions.get(input.id);
        if (!existing) throw new Error("الرؤية غير موجودة");
        await track(`vision:${existing.id}`, existing.title, visionData(existing), visionData(data));
        return visions.update(existing.id, data);
      }
      if (input.horizon === "life") {
        const life = await visions.get(LIFE_VISION_ID);
        if (life && !life.deletedAt) throw new Error("رؤية الحياة الشاملة موجودة — عدّلها بدل إنشاء أخرى");
        if (life) {
          await visions.restore(LIFE_VISION_ID);
          return visions.update(LIFE_VISION_ID, { ...data, archivedAt: null });
        }
        return visions.create({ id: LIFE_VISION_ID, ...data, archivedAt: null });
      }
      return visions.create({ ...data, archivedAt: null });
    },

    archiveVision: (id: string, archived = true) => visions.update(id, { archivedAt: archived ? nowIso() : null }),
    removeVision: (id: string) => visions.remove(id),

    /* ---------------- values ---------------- */
    async listValues(options: { includeArchived?: boolean } = {}) {
      return byOrder(await values.list((v) => options.includeArchived || !v.archivedAt));
    },

    async saveValue(input: ValueInput): Promise<CoreValue> {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم القيمة");
      const all = await values.list();
      if (all.some((v) => v.name === name && v.id !== input.id)) throw new Error(`القيمة «${name}» موجودة`);
      const data = {
        name,
        icon: input.icon || "star",
        color: validColor(input.color, "gold"),
        definition: (input.definition ?? "").trim(),
        behaviors: cleanList(input.behaviors),
        areaIds: [...new Set(input.areaIds ?? [])],
      };
      if (input.id) {
        const existing = await values.get(input.id);
        if (!existing) throw new Error("القيمة غير موجودة");
        await track(`value:${existing.id}`, `قيمة: ${existing.name}`, valueData(existing), valueData(data));
        return values.update(existing.id, data);
      }
      const order = all.reduce((m, v) => Math.max(m, v.order + 1), 0);
      return values.create({ ...data, order, archivedAt: null });
    },

    async reorderValues(ids: string[]) {
      for (const [order, id] of ids.entries()) {
        const v = await values.get(id);
        if (v && v.order !== order) await values.update(id, { order });
      }
    },
    archiveValue: (id: string, archived = true) => values.update(id, { archivedAt: archived ? nowIso() : null }),
    removeValue: (id: string) => values.remove(id),

    /* ---------------- roles ---------------- */
    async listRoles(options: { includeArchived?: boolean } = {}) {
      return byOrder(await roles.list((r) => options.includeArchived || !r.archivedAt));
    },

    async saveRole(input: RoleInput): Promise<LifeRole> {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم الدور");
      const all = await roles.list();
      if (all.some((r) => r.name === name && r.id !== input.id)) throw new Error(`الدور «${name}» موجود`);
      const data = {
        name,
        icon: input.icon || "user",
        color: validColor(input.color, "sky"),
        description: (input.description ?? "").trim(),
        responsibilities: cleanList(input.responsibilities),
        ambitions: cleanList(input.ambitions),
        areaId: input.areaId ?? null,
      };
      if (input.id) {
        const existing = await roles.get(input.id);
        if (!existing) throw new Error("الدور غير موجود");
        await track(`role:${existing.id}`, `دور: ${existing.name}`, roleData(existing), roleData(data));
        return roles.update(existing.id, data);
      }
      const order = all.reduce((m, r) => Math.max(m, r.order + 1), 0);
      return roles.create({ ...data, order, archivedAt: null });
    },

    async reorderRoles(ids: string[]) {
      for (const [order, id] of ids.entries()) {
        const r = await roles.get(id);
        if (r && r.order !== order) await roles.update(id, { order });
      }
    },
    archiveRole: (id: string, archived = true) => roles.update(id, { archivedAt: archived ? nowIso() : null }),
    removeRole: (id: string) => roles.remove(id),

    /* ---------------- vision board ---------------- */
    listBoard: async () => byOrder(await board.list()),

    async addBoardItem(input: BoardInput, image?: { dataUrl: string; width: number; height: number }): Promise<BoardItem> {
      const text = (input.text ?? "").trim();
      if (input.kind === "image" && !image) throw new Error("اختر صورة");
      if (input.kind !== "image" && !text) throw new Error("اكتب نص البطاقة");
      let imageId: string | null = null;
      if (image) {
        if (!image.dataUrl.startsWith("data:image/")) throw new Error("الملف ليس صورة");
        if (image.dataUrl.length > MAX_IMAGE_CHARS) throw new Error("الصورة كبيرة جداً");
        imageId = (await images.create({ dataUrl: image.dataUrl, width: image.width, height: image.height })).id;
      }
      const order = (await board.list()).reduce((m, b) => Math.min(m, b.order - 1), 0);
      return board.create({
        kind: input.kind,
        text,
        caption: (input.caption ?? "").trim(),
        imageId,
        size: input.size ?? (input.kind === "image" ? "t" : "s"),
        color: validColor(input.color, "gold"),
        order,
        visionId: input.visionId ?? null,
        areaId: input.areaId ?? null,
      });
    },

    async updateBoardItem(id: string, patch: Partial<Pick<BoardItem, "text" | "caption" | "size" | "color" | "visionId" | "areaId">>) {
      const clean = { ...patch };
      if (clean.text !== undefined) clean.text = clean.text.trim();
      if (clean.caption !== undefined) clean.caption = clean.caption.trim();
      if (clean.color !== undefined) clean.color = validColor(clean.color, "gold");
      return board.update(id, clean);
    },

    async reorderBoard(ids: string[]) {
      for (const [order, id] of ids.entries()) {
        const b = await board.get(id);
        if (b && b.order !== order) await board.update(id, { order });
      }
    },

    async removeBoardItem(id: string) {
      const item = await board.get(id);
      if (!item) return;
      await board.remove(id);
      if (item.imageId) await images.remove(item.imageId);
    },

    /* ---------------- strategic review & history ---------------- */
    listReviews: async () => (await reviews.list()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),

    /** Saves the review and keeps the state of every document at that moment, so later edits can be compared to it. */
    async saveReview(input: ReviewInput): Promise<StrategicReview> {
      const date = input.date ?? localDate();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("تاريخ غير صالح");
      const answers: Record<string, string> = {};
      for (const [k, v] of Object.entries(input.answers ?? {})) if (v.trim()) answers[k] = v.trim();
      const data = {
        date,
        kind: input.kind,
        title: (input.title ?? "").trim(),
        answers,
        notes: (input.notes ?? "").trim(),
        decisions: cleanList(input.decisions),
      };
      if (!hasContent(answers) && !data.notes && !data.decisions.length) throw new Error("اكتب إجابة أو ملاحظة أو قراراً واحداً على الأقل");
      if (input.id) return reviews.update(input.id, data);
      const row = await reviews.create(data);
      const at = nowIso();
      for (const doc of await documents()) {
        if (hasContent(doc.data)) await history.create({ docKey: doc.docKey, title: doc.title, data: doc.data, at, reason: "review", reviewId: row.id });
      }
      await ctx.events.emit("vision.review.completed", { id: row.id, date: row.date });
      return row;
    },
    removeReview: (id: string) => reviews.remove(id),

    /** Earlier states of one document, newest first. */
    versions: async (docKey: string) => (await history.list((h) => h.docKey === docKey)).sort((a, b) => b.at.localeCompare(a.at)),

    /* ---------------- what serves what ---------------- */
    /** Goals, projects, habits… linked as serving a vision, value or role. */
    async servedBy(target: EntityRef) {
      const links = await ctx.links.to(target, SERVES);
      const items = await Promise.all(links.map(async (l) => ({ linkId: l.id, info: await ctx.resolve({ type: l.sourceType, id: l.sourceId }) })));
      return items.filter((x): x is { linkId: string; info: NonNullable<typeof x.info> } => !!x.info);
    },
    /** The visions, values and roles an item (a goal, a project…) serves. */
    async serves(source: EntityRef) {
      const links = (await ctx.links.from(source, SERVES)).filter((l) => [VISION_ENTITY, VALUE_ENTITY, ROLE_ENTITY].includes(l.targetType));
      const items = await Promise.all(links.map(async (l) => ({ linkId: l.id, info: await ctx.resolve({ type: l.targetType, id: l.targetId }) })));
      return items.filter((x): x is { linkId: string; info: NonNullable<typeof x.info> } => !!x.info);
    },
    link: (source: EntityRef, target: EntityRef) => ctx.links.link(source, target, SERVES),
    unlink: (linkId: string) => ctx.links.unlink(linkId),
  };
}

export type VisionService = ReturnType<typeof createVisionService>;

export { FUTURE_SELF_SHEET, LEGACY_SHEET, MISSION_SHEET };
