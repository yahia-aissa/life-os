import { createKernel, defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { visionModule } from "./manifest";
import {
  addYears,
  cleanList,
  compareData,
  createVisionService,
  currentVision,
  FUTURE_SELF_SHEET,
  LEGACY_SHEET,
  MISSION_SHEET,
  needsSnapshot,
  sheetData,
  sortVisions,
  wordDiff,
  yearsUntil,
} from "./service";
import { LIFE_VISION_ID, ROLE_ENTITY, STATEMENT_ID, VALUE_ENTITY, VISION_ENTITY, type Vision } from "./types";

/** A stand-in for the goals module: one entity type other modules can link. */
const goalsStub = defineModule({
  id: "goals-stub",
  name: "goals",
  version: "0",
  entities: () => [{ type: "goal", label: "هدف", icon: "goals", get: async (id) => (id === "g1" ? { type: "goal", id, title: "حفظ القرآن", icon: "goals", path: "/goals" } : undefined), search: async () => [] }],
  aiTools: () => [{ name: "noop", description: "x", mutates: false, input: z.object({}), execute: async () => ({}) }],
});

const setup = async () => {
  const kernel = await createKernel({ modules: [visionModule, goalsStub], dbName: `vision-${Date.now()}-${Math.random()}` });
  return { kernel, service: createVisionService(kernel.context("vision")) };
};

const v = (p: Partial<Vision>) => ({ horizon: "5y", targetDate: null, createdAt: "2026-01-01T00:00:00Z", archivedAt: null, ...p }) as Vision;

describe("helpers", () => {
  it("cleans lists", () => {
    expect(cleanList([" a ", "", "b", "a", "  "])).toEqual(["a", "b"]);
    expect(cleanList(undefined)).toEqual([]);
  });

  it("reads a sheet with the mission on its own column", () => {
    const data = sheetData(MISSION_SHEET, { mission: "رسالتي", fields: { purpose: "غاية" } });
    expect(data.mission).toBe("رسالتي");
    expect(data.purpose).toBe("غاية");
    expect(data.impact).toBe("");
    expect(sheetData(LEGACY_SHEET, undefined).family).toBe("");
  });

  it("adds years, keeping the end of February valid", () => {
    expect(addYears("2026-12-13", 5)).toBe("2031-12-13");
    expect(addYears("2028-02-29", 1)).toBe("2029-02-28");
    expect(yearsUntil("2031-12-13", "2026-12-13")).toBe(5);
    expect(yearsUntil("2031-12-12", "2026-12-13")).toBe(4);
  });

  it("orders the timeline and picks the guiding vision", () => {
    const list = [v({ id: "life", horizon: "life" }), v({ id: "b", targetDate: "2040-01-01" }), v({ id: "c", horizon: "custom" }), v({ id: "a", targetDate: "2030-01-01" })];
    expect(sortVisions(list).map((x) => x.id)).toEqual(["a", "b", "c", "life"]);
    expect(currentVision(list, "2026-12-13")?.id).toBe("a");
    expect(currentVision(list, "2035-01-01")?.id).toBe("b");
    expect(currentVision(list, "2050-01-01")?.id).toBe("life");
    expect(currentVision([v({ id: "a", targetDate: "2030-01-01", archivedAt: "x" })])).toBeUndefined();
  });

  it("snapshots once per editing session", () => {
    expect(needsSnapshot(undefined, "2026-01-01T00:00:00Z")).toBe(true);
    expect(needsSnapshot("2026-01-01T00:00:00Z", "2026-01-01T05:00:00Z")).toBe(false);
    expect(needsSnapshot("2026-01-01T00:00:00Z", "2026-01-01T06:00:00Z")).toBe(true);
  });

  it("diffs words", () => {
    const parts = wordDiff("أن أكون نافعاً لأهلي", "أن أكون نافعاً لأهلي ومجتمعي");
    expect(parts.filter((p) => p.type === "add").map((p) => p.text.trim())).toEqual(["ومجتمعي"]);
    expect(parts.some((p) => p.type === "del")).toBe(false);
    expect(wordDiff("", "جديد")).toEqual([{ text: "جديد", type: "add" }]);
    const cmp = compareData({ a: "x", list: ["1"] }, { a: "x", list: ["1", "2"] });
    expect(cmp.find((c) => c.key === "a")?.changed).toBe(false);
    expect(cmp.find((c) => c.key === "list")?.changed).toBe(true);
  });
});

describe("sheets", () => {
  it("keeps one row per sheet, merges fields and emits the mission", async () => {
    const { kernel, service } = await setup();
    const seen: string[] = [];
    kernel.events.on("vision.statement.saved", ({ mission }) => { seen.push(mission); });
    await service.saveField(MISSION_SHEET, "mission", "  أن أكون نافعاً  ");
    await service.saveField(MISSION_SHEET, "purpose", "رضا الله");
    await service.saveField(FUTURE_SELF_SHEET, "traits", "صبور");
    await service.saveField(MISSION_SHEET, "purpose", "رضا الله"); // unchanged: no write
    expect(await service.statements.list()).toHaveLength(2);
    expect(await service.sheet(MISSION_SHEET)).toMatchObject({ mission: "أن أكون نافعاً", purpose: "رضا الله" });
    expect((await service.sheet(FUTURE_SELF_SHEET)).traits).toBe("صبور");
    expect(seen).toEqual(["أن أكون نافعاً", "أن أكون نافعاً"]);
    // unknown keys are ignored
    await service.saveSheet(LEGACY_SHEET, { nope: "x", family: "أبناء صالحون" });
    expect((await service.statements.get("legacy"))?.fields).toEqual({ family: "أبناء صالحون", professional: "", community: "", knowledge: "", spiritual: "", contributions: "" });
  });

  it("keeps the previous text instead of overwriting it", async () => {
    const { service } = await setup();
    await service.saveField(MISSION_SHEET, "mission", "الأولى");
    expect(await service.versions("mission")).toHaveLength(0); // nothing before the first text
    await service.saveField(MISSION_SHEET, "mission", "الثانية");
    const versions = await service.versions("mission");
    expect(versions).toHaveLength(1);
    expect(versions[0]!.data.mission).toBe("الأولى");
    // a quick second edit in the same session does not add another version
    await service.saveField(MISSION_SHEET, "mission", "الثالثة");
    expect(await service.versions("mission")).toHaveLength(1);
    // after a pause, the state before the new session is kept
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 7 * 3600_000);
    await service.saveField(MISSION_SHEET, "mission", "الرابعة");
    vi.useRealTimers();
    expect((await service.versions("mission")).map((x) => x.data.mission)).toEqual(["الثالثة", "الأولى"]);
  });
});

describe("migration from the first version", () => {
  it("moves the single vision and the values, once", async () => {
    const { service } = await setup();
    await service.statements.create({ id: STATEMENT_ID, mission: "م", vision: "بيت هادئ", values: [{ id: "v1", name: "الصدق", meaning: "قول الحق" }] });
    await Promise.all([service.migrate(), service.migrate()]);
    await service.migrate();
    const visions = await service.listVisions();
    expect(visions).toHaveLength(1);
    expect(visions[0]).toMatchObject({ id: LIFE_VISION_ID, horizon: "life", description: "بيت هادئ" });
    const values = await service.listValues();
    expect(values).toHaveLength(1);
    expect(values[0]).toMatchObject({ id: "v1", name: "الصدق", definition: "قول الحق" });
    // a value removed after migration does not come back
    await service.removeValue("v1");
    await service.migrate();
    expect(await service.listValues()).toHaveLength(0);
  });
});

describe("visions", () => {
  it("validates, keeps a single lifetime vision and drops unknown areas", async () => {
    const { service } = await setup();
    await expect(service.saveVision({ horizon: "5y", title: "  " })).rejects.toThrow();
    const life = await service.saveVision({ horizon: "life", title: "حياتي", targetDate: "2030-01-01" });
    expect(life.id).toBe(LIFE_VISION_ID);
    expect(life.targetDate).toBeNull();
    await expect(service.saveVision({ horizon: "life", title: "أخرى" })).rejects.toThrow(/موجودة/);
    const five = await service.saveVision({ horizon: "5y", title: "بعد خمس", targetDate: "2031-12-13", ambitions: ["بيت", " ", "بيت"], areaIds: ["faith", "nope"] });
    expect(five.ambitions).toEqual(["بيت"]);
    expect(five.areaIds).toEqual(["faith"]);
    const custom = await service.saveVision({ horizon: "custom", label: "", title: "قريب" });
    expect(custom.label).toBe("أفق مخصص");
    await service.archiveVision(five.id);
    expect((await service.listVisions()).map((x) => x.id)).toEqual([custom.id, LIFE_VISION_ID]);
    expect(await service.listVisions({ includeArchived: true })).toHaveLength(3);
    // editing keeps the earlier text
    await service.saveVision({ ...life, horizon: "life", title: "حياتي", description: "جديد" });
    expect((await service.versions(`vision:${LIFE_VISION_ID}`))[0]?.data.description).toBe("");
  });
});

describe("values and roles", () => {
  it("orders, rejects duplicates, archives", async () => {
    const { service } = await setup();
    const a = await service.saveValue({ name: "الإتقان", color: "nope" });
    const b = await service.saveValue({ name: "الأمانة", behaviors: ["أردّ الأمانات", ""] });
    expect(a.color).toBe("gold");
    expect(b.behaviors).toEqual(["أردّ الأمانات"]);
    await expect(service.saveValue({ name: "الإتقان" })).rejects.toThrow(/موجودة/);
    await service.reorderValues([b.id, a.id]);
    expect((await service.listValues()).map((x) => x.name)).toEqual(["الأمانة", "الإتقان"]);
    await service.archiveValue(a.id);
    expect(await service.listValues()).toHaveLength(1);
    await service.saveValue({ id: b.id, name: "الأمانة", definition: "حفظ الحقوق" });
    expect((await service.versions(`value:${b.id}`))[0]?.data.behaviors).toEqual(["أردّ الأمانات"]);

    const role = await service.saveRole({ name: "أب", responsibilities: ["التربية"], areaId: "family" });
    await expect(service.saveRole({ name: "أب" })).rejects.toThrow();
    expect(role).toMatchObject({ icon: "user", areaId: "family", responsibilities: ["التربية"] });
  });
});

describe("vision board", () => {
  it("adds cards with or without a picture and removes the picture with its card", async () => {
    const { service } = await setup();
    await expect(service.addBoardItem({ kind: "quote", text: " " })).rejects.toThrow();
    await expect(service.addBoardItem({ kind: "image" })).rejects.toThrow();
    await expect(service.addBoardItem({ kind: "image" }, { dataUrl: "javascript:x", width: 1, height: 1 })).rejects.toThrow();
    const quote = await service.addBoardItem({ kind: "quote", text: "اعمل لدنياك", caption: "أثر" });
    const pic = await service.addBoardItem({ kind: "image", text: "" }, { dataUrl: "data:image/jpeg;base64,AAAA", width: 10, height: 20 });
    expect(pic.size).toBe("t");
    expect((await service.listBoard()).map((b) => b.id)).toEqual([pic.id, quote.id]); // newest first
    await service.updateBoardItem(quote.id, { size: "l", text: " جديد " });
    expect((await service.board.get(quote.id))?.text).toBe("جديد");
    await service.reorderBoard([quote.id, pic.id]);
    expect((await service.listBoard()).map((b) => b.id)).toEqual([quote.id, pic.id]);
    await service.removeBoardItem(pic.id);
    expect(await service.images.list()).toHaveLength(0);
  });
});

describe("strategic review", () => {
  it("saves a review with a snapshot of every document", async () => {
    const { kernel, service } = await setup();
    const done: string[] = [];
    kernel.events.on("vision.review.completed", ({ id }) => { done.push(id); });
    await service.saveField(MISSION_SHEET, "mission", "رسالة");
    await service.saveValue({ name: "الصدق" });
    await expect(service.saveReview({ kind: "annual", answers: { closer: "  " } })).rejects.toThrow();
    const review = await service.saveReview({ kind: "annual", date: "2026-12-13", answers: { closer: "الصلاة" }, decisions: ["أقلل السهر"] });
    expect(done).toEqual([review.id]);
    expect((await service.versions("mission"))[0]).toMatchObject({ reason: "review", reviewId: review.id });
    const all = await service.history.list();
    expect(all.map((h) => h.docKey).sort()).toEqual(["mission", expect.stringMatching(/^value:/)]);
    expect((await service.listReviews())[0]?.decisions).toEqual(["أقلل السهر"]);
  });
});

describe("integration", () => {
  it("links goals to values and resolves both directions", async () => {
    const { kernel, service } = await setup();
    const value = await service.saveValue({ name: "الإتقان", areaIds: ["work"] });
    await kernel.runTool("vision_link", { sourceType: "goal", sourceId: "g1", target: "value", targetId: value.id });
    const served = await kernel.runTool<{ items: { title: string }[] }>("vision_serving", { type: VALUE_ENTITY, id: value.id });
    expect(served.items.map((x) => x.title)).toEqual(["حفظ القرآن"]);
    const serves = await kernel.runTool<{ items: { title: string }[] }>("vision_serving", { type: "goal", id: "g1" });
    expect(serves.items.map((x) => x.title)).toEqual(["الإتقان"]);
    await expect(kernel.runTool("vision_link", { sourceType: "goal", sourceId: "missing", target: "value", targetId: value.id })).rejects.toThrow();
    // the value shows in its area's dashboard and is searchable
    const items = await kernel.areaItems();
    expect(items.find((i) => i.type === VALUE_ENTITY)).toMatchObject({ areaId: "work", title: "الإتقان" });
    expect((await kernel.entities.search("اتقان")).some((e) => e.type === VALUE_ENTITY)).toBe(true);
    const role = await service.saveRole({ name: "أب", areaId: "family" });
    expect(await kernel.entities.resolve({ type: ROLE_ENTITY, id: role.id })).toMatchObject({ title: "أب" });
    const vision = await service.saveVision({ horizon: "10y", title: "عشر سنوات", targetDate: "2036-12-13" });
    expect(await kernel.entities.resolve({ type: VISION_ENTITY, id: vision.id })).toMatchObject({ path: `/vision?tab=visions&id=${vision.id}` });
  });

  it("gives the assistant the whole picture", async () => {
    const { kernel, service } = await setup();
    await service.saveField(MISSION_SHEET, "mission", "رسالتي");
    await service.saveVision({ horizon: "5y", title: "خمس", targetDate: "2031-01-01" });
    await service.saveRole({ name: "أخ" });
    const out = await kernel.runTool<{ mission: { mission: string }; visions: { horizon: string }[]; roles: unknown[]; areas: unknown[]; lastReview: unknown }>("vision_get", {});
    expect(out.mission.mission).toBe("رسالتي");
    expect(out.visions[0]?.horizon).toBe("بعد 5 سنوات");
    expect(out.roles).toHaveLength(1);
    expect(out.areas.length).toBeGreaterThan(0);
    expect(out.lastReview).toBeNull();
  });

  it("survives a backup round trip, pictures included", async () => {
    const { kernel, service } = await setup();
    await service.saveField(MISSION_SHEET, "mission", "رسالة");
    await service.addBoardItem({ kind: "image" }, { dataUrl: "data:image/jpeg;base64,AAAA", width: 1, height: 1 });
    const backup = await exportBackup(kernel.db);
    const fresh = await setup();
    await importBackup(fresh.kernel.db, backup, "replace");
    expect((await fresh.service.sheet(MISSION_SHEET)).mission).toBe("رسالة");
    expect((await fresh.service.images.list())[0]?.dataUrl).toBe("data:image/jpeg;base64,AAAA");
  });
});
