import { describe, expect, it } from "vitest";
import { createKernel, DEFAULT_AREAS, mergeAreas, type AreaRow } from "./index";

let n = 0;
const kernel = () => createKernel({ modules: [], dbName: `areas-test-${++n}-${Date.now()}` });
const row = (p: Partial<AreaRow> & { id: string }): AreaRow => ({
  name: "x", icon: "star", order: 0, hidden: false, description: "",
  createdAt: "2026-12-01T00:00:00.000Z", updatedAt: "2026-12-01T00:00:00.000Z", deletedAt: null, ...p,
});

describe("mergeAreas", () => {
  it("starts with the built-in areas in order", () => {
    const areas = mergeAreas([]);
    expect(areas.map((a) => a.id)).toEqual(DEFAULT_AREAS.map((a) => a.id));
    expect(areas.every((a) => a.builtIn)).toBe(true);
  });

  it("lets a row override a built-in area and adds custom ones", () => {
    const areas = mergeAreas([row({ id: "faith", name: "الروح", order: 5 }), row({ id: "c1", name: "التطوع", order: 0.5 })]);
    expect(areas.find((a) => a.id === "faith")).toMatchObject({ name: "الروح", builtIn: true, order: 5 });
    expect(areas[0]).toMatchObject({ id: "c1", builtIn: false });
  });

  it("falls back to the built-in when its row is deleted, and drops deleted custom areas", () => {
    const areas = mergeAreas([row({ id: "faith", name: "الروح", deletedAt: "2026-12-02T00:00:00.000Z" }), row({ id: "c1", deletedAt: "2026-12-02T00:00:00.000Z" })]);
    expect(areas.find((a) => a.id === "faith")?.name).toBe("الإيمان");
    expect(areas.some((a) => a.id === "c1")).toBe(false);
  });
});

describe("kernel.areas", () => {
  it("renames, hides, adds, reorders and removes areas", async () => {
    const k = await kernel();
    await k.areas.save({ id: "work", name: "مسيرتي المهنية", description: "أن أتقن عملي" });
    expect(await k.areas.get("work")).toMatchObject({ name: "مسيرتي المهنية", description: "أن أتقن عملي", builtIn: true });

    await k.areas.save({ id: "money", hidden: true });
    expect((await k.areas.list()).some((a) => a.id === "money")).toBe(false);
    expect((await k.areas.get("money"))?.hidden).toBe(true);

    const mine = await k.areas.save({ name: "  التطوع ", icon: "heart" });
    expect(mine).toMatchObject({ name: "التطوع", builtIn: false });
    expect((await k.areas.list()).at(-1)?.id).toBe(mine.id);

    const ids = (await k.areas.list({ includeHidden: true })).map((a) => a.id);
    await k.areas.reorder([mine.id, ...ids.filter((id) => id !== mine.id)]);
    expect((await k.areas.list())[0]?.id).toBe(mine.id);

    await expect(k.areas.remove("faith")).rejects.toThrow();
    await k.areas.remove(mine.id);
    expect(await k.areas.get(mine.id)).toBeUndefined();
    expect((await k.areas.table.get(mine.id))?.deletedAt).not.toBeNull();
    k.close();
  });

  it("refuses an empty name and is reachable from a module context", async () => {
    const k = await createKernel({ modules: [{ id: "probe", name: "p", version: "1" }], dbName: `areas-ctx-${Date.now()}` });
    await expect(k.areas.save({ name: "  " })).rejects.toThrow();
    expect((await k.context("probe").areas.list()).length).toBe(DEFAULT_AREAS.length);
    k.close();
  });
});
