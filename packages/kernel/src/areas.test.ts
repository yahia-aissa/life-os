import { describe, expect, it } from "vitest";
import { areaDescendants, areaTree, createKernel, exportBackup, importBackup, DEFAULT_AREAS, defineModule, mergeAreas, wouldCreateCycle, type AreaRow, type BaseEntity } from "./index";

let n = 0;
const fresh = () => `areas-test-${++n}-${Date.now()}`;
const row = (p: Partial<AreaRow> & { id: string }): AreaRow => ({
  name: "x", icon: "star", order: 0, hidden: false,
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", deletedAt: null, ...p,
});

describe("mergeAreas", () => {
  it("starts with the ten default areas in order", () => {
    const areas = mergeAreas([]);
    expect(areas.map((a) => a.id)).toEqual(DEFAULT_AREAS.map((a) => a.id));
    expect(areas).toHaveLength(10);
    expect(areas.every((a) => a.builtIn && a.parentId === null && a.importance === 3)).toBe(true);
  });

  it("lets a row override a default area and adds custom ones", () => {
    const areas = mergeAreas([row({ id: "faith", name: "الروح", order: 50 }), row({ id: "c1", name: "التطوع", order: 0.5 })]);
    expect(areas.find((a) => a.id === "faith")).toMatchObject({ name: "الروح", builtIn: true, color: "emerald" });
    expect(areas[0]).toMatchObject({ id: "c1", builtIn: false, color: "slate", priority: "medium" });
  });

  it("removes deleted areas (default or custom) and lifts orphaned sub-areas", () => {
    const areas = mergeAreas([
      row({ id: "faith", deletedAt: "2026-12-02T00:00:00.000Z" }),
      row({ id: "c1", deletedAt: "2026-12-02T00:00:00.000Z" }),
      row({ id: "c2", parentId: "c1" }),
    ]);
    expect(areas.some((a) => a.id === "faith" || a.id === "c1")).toBe(false);
    expect(areas.find((a) => a.id === "c2")?.parentId).toBeNull();
  });
});

describe("tree helpers", () => {
  const areas = mergeAreas([row({ id: "quran", parentId: "faith", order: 0 }), row({ id: "tajweed", parentId: "quran", order: 0 }), row({ id: "adhkar", parentId: "faith", order: 1 })]);
  it("finds descendants and detects loops", () => {
    expect(areaDescendants(areas, "faith").sort()).toEqual(["adhkar", "quran", "tajweed"]);
    expect(wouldCreateCycle(areas, "faith", "tajweed")).toBe(true);
    expect(wouldCreateCycle(areas, "faith", "faith")).toBe(true);
    expect(wouldCreateCycle(areas, "tajweed", "health")).toBe(false);
    expect(wouldCreateCycle(areas, "tajweed", null)).toBe(false);
  });
  it("lists areas in tree order with depth", () => {
    const tree = areaTree(areas);
    const i = tree.findIndex((a) => a.id === "faith");
    expect(tree.slice(i, i + 4).map((a) => [a.id, a.depth])).toEqual([["faith", 0], ["quran", 1], ["tajweed", 2], ["adhkar", 1]]);
  });
});

describe("kernel.areas", () => {
  it("edits, archives, adds, nests, reorders, deletes and restores areas", async () => {
    const k = await createKernel({ modules: [], dbName: fresh() });
    await k.areas.save({ id: "work", name: "مسيرتي", vision: " أن أتقن عملي ", color: "sky", importance: 9, priority: "high" });
    expect(await k.areas.get("work")).toMatchObject({ name: "مسيرتي", vision: "أن أتقن عملي", color: "sky", importance: 5, priority: "high", builtIn: true });

    await k.areas.archive("money");
    expect((await k.areas.list()).some((a) => a.id === "money")).toBe(false);
    expect((await k.areas.list({ includeArchived: true })).some((a) => a.id === "money")).toBe(true);
    await k.areas.archive("money", false);
    expect((await k.areas.get("money"))?.archivedAt).toBeNull();

    const quran = await k.areas.save({ name: "  القرآن ", parentId: "faith", color: "nope" });
    expect(quran).toMatchObject({ name: "القرآن", parentId: "faith", order: 0, color: "slate", builtIn: false });
    await expect(k.areas.save({ id: "faith", parentId: quran.id })).rejects.toThrow();
    await expect(k.areas.save({ name: "x", parentId: "missing" })).rejects.toThrow();
    await expect(k.areas.save({ name: "  " })).rejects.toThrow();

    const roots = (await k.areas.list()).filter((a) => !a.parentId).map((a) => a.id);
    await k.areas.reorder(["leisure", ...roots.filter((id) => id !== "leisure")]);
    expect((await k.areas.list())[0]?.id).toBe("leisure");

    await k.areas.remove("faith");
    expect(await k.areas.get("faith")).toBeUndefined();
    expect((await k.areas.get(quran.id))?.parentId).toBeNull();
    expect((await k.areas.deleted()).map((a) => a.id)).toEqual(["faith"]);
    await k.areas.restore("faith");
    expect((await k.areas.get("faith"))?.name).toBe("الجانب الروحي والإيماني");
    k.close();
  });

  it("links any entity to an area and gathers area items from every module", async () => {
    interface Thing extends BaseEntity { title: string; areaId: string | null }
    const things = defineModule({
      id: "things",
      name: "t",
      version: "1",
      storage: { tables: { things: "id" } },
      entities: (ctx) => [{
        type: "thing", label: "شيء", icon: "star",
        get: async (id) => { const t = await ctx.table<Thing>("things").get(id); return t && !t.deletedAt ? { type: "thing", id, title: t.title, icon: "star", path: "/t" } : undefined; },
        search: async () => [],
      }],
      areaItems: (ctx) => ({
        items: async () => (await ctx.table<Thing>("things").toArray()).filter((t) => t.areaId && !t.deletedAt).map((t) => ({ areaId: t.areaId!, type: "thing", id: t.id, title: t.title, icon: "star", path: "/t", progress: 40 })),
      }),
    });
    const k = await createKernel({ modules: [things], dbName: fresh() });
    const repo = k.context("things").repository<Thing>("things", "thing");
    const project = await repo.create({ title: "مشروع", areaId: "work" });
    const child = await repo.create({ title: "مهمة المشروع", areaId: null });
    const note = await repo.create({ title: "فكرة", areaId: null });
    const gone = await repo.create({ title: "محذوف", areaId: null });
    await k.links.link({ type: "thing", id: child.id }, { type: "thing", id: project.id }, "belongs");
    await k.areas.link({ type: "thing", id: note.id }, "talents");
    await k.areas.link({ type: "thing", id: project.id }, "work"); // duplicate of the direct one
    await k.areas.link({ type: "thing", id: gone.id }, "talents");
    await repo.remove(gone.id);

    const items = await k.areaItems();
    const of = (areaId: string) => items.filter((i) => i.areaId === areaId).map((i) => [i.title, i.via]);
    expect(of("work")).toEqual([["مشروع", "direct"], ["مهمة المشروع", "inherited"]]);
    expect(of("talents")).toEqual([["فكرة", "link"]]);
    expect(items.find((i) => i.id === project.id)?.progress).toBe(40);

    expect(await k.areas.linkedAreas({ type: "thing", id: note.id })).toEqual(["talents"]);
    await k.areas.unlink({ type: "thing", id: note.id }, "talents");
    expect((await k.areaItems()).some((i) => i.id === note.id)).toBe(false);
    k.close();
  });

  it("survives a backup export and import", async () => {
    const k = await createKernel({ modules: [], dbName: fresh() });
    await k.areas.save({ id: "faith", vision: "رؤية" });
    const mine = await k.areas.save({ name: "التطوع", parentId: "community" });
    await k.areas.link({ type: "task", id: "t1" }, mine.id);
    const backup = await exportBackup(k.db);
    expect(backup.tables.core_areas).toHaveLength(2);
    k.close();
    const k2 = await createKernel({ modules: [], dbName: fresh() });
    await importBackup(k2.db, backup);
    expect(await k2.areas.get(mine.id)).toMatchObject({ name: "التطوع", parentId: "community" });
    expect((await k2.areas.get("faith"))?.vision).toBe("رؤية");
    expect(await k2.areas.linkedAreas({ type: "task", id: "t1" })).toEqual([mine.id]);
    k2.close();
  });

  it("is reachable from a module context", async () => {
    const k = await createKernel({ modules: [{ id: "probe", name: "p", version: "1" }], dbName: fresh() });
    expect((await k.context("probe").areas.list()).length).toBe(DEFAULT_AREAS.length);
    k.close();
  });
});
