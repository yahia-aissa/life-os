import { createKernel, defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { entriesFor, search, suggestedSet } from "./catalog";
import { COLLECTIONS, ITEMS, TOPICS } from "./data/hisn";
import { adhkarModule } from "./manifest";
import { createAdhkarService } from "./service";

vi.mock("./AdhkarPage", () => ({ AdhkarPage: () => null }));
vi.mock("./TodayAdhkarWidget", () => ({ TodayAdhkarWidget: () => null }));

describe("narrated texts", () => {
  it("every item has a source; Quranic passages are references without text", () => {
    const all = Object.values(ITEMS);
    expect(all.length).toBeGreaterThan(150);
    for (const it of all) {
      expect(it.source).toMatch(/^حصن المسلم — /);
      expect(it.count).toBeGreaterThanOrEqual(1);
      if (it.quran) expect(it.text).toBe("");
      else {
        expect(it.text.length).toBeGreaterThan(5);
        expect(it.text).not.toMatch(/[﴿﴾{}]/); // no Quranic text slipped in
      }
    }
    // morning/evening carry the book's takhrij
    expect(COLLECTIONS.find((c) => c.id === "morning")!.items.every((i) => ITEMS[i]!.takhrij)).toBe(true);
  });

  it("the sets and topics only point to existing items", () => {
    for (const c of COLLECTIONS) for (const i of c.items) expect(ITEMS[i]).toBeTruthy();
    for (const t of TOPICS) for (const ch of t.chapters) for (const i of ch.items) expect(ITEMS[i]).toBeTruthy();
    expect(COLLECTIONS.map((c) => c.id)).toEqual(["morning", "evening", "sleep", "waking", "prayer", "daily"]);
  });

  it("search, reading lists, the hour's suggestion", () => {
    expect(search("سيد", []).length + search("أصبحنا", []).length).toBeGreaterThan(0);
    expect(entriesFor("morning", [], [])!.entries.length).toBe(COLLECTIONS[0]!.items.length);
    expect(entriesFor(`chapter:${TOPICS[0]!.id}:0`, [], [])!.entries.length).toBeGreaterThan(0);
    expect(entriesFor("nope", [], [])).toBeNull();
    expect(suggestedSet(new Date("2026-12-14T07:00:00"))).toBe("morning");
    expect(suggestedSet(new Date("2026-12-14T18:00:00"))).toBe("evening");
  });
});

const logged: { habitId: string; date: string }[] = [];
const habitsStub = defineModule({
  id: "habits", name: "h", version: "1",
  aiTools: () => [{ name: "habits_log", description: "", mutates: true, input: z.any(), execute: async (i) => { const x = i as { habitId: string; date: string }; if (!logged.some((l) => l.habitId === x.habitId && l.date === x.date)) logged.push(x); return x; } }],
});
const setup = async () => {
  const kernel = await createKernel({ modules: [adhkarModule, habitsStub], dbName: `adhkar-${Math.random()}` });
  return { kernel, s: createAdhkarService(kernel.context("adhkar")) };
};

describe("service", () => {
  it("favorites toggle (one row per item); personal duas are apart and their favorites go with them", async () => {
    const { s } = await setup();
    const first = COLLECTIONS[0]!.items[0]!;
    expect(await s.toggleFavorite(first)).toBe(true);
    expect(await s.toggleFavorite(first)).toBe(false);
    await s.toggleFavorite(first);
    const d = await s.saveDua({ title: "", text: "اللهم اغفر لوالديّ" });
    await s.toggleFavorite(`personal:${d.id}`);
    expect(await s.listFavorites()).toEqual([first, `personal:${d.id}`]);
    const favs = entriesFor("favorites", await s.listDuas(), await s.listFavorites())!.entries;
    expect(favs.map((e) => e.personal ?? false)).toEqual([false, true]);
    await expect(s.saveDua({ title: "x", text: "  " })).rejects.toThrow();
    await s.removeDua(d.id);
    expect(await s.listFavorites()).toEqual([first]);
  });

  it("finishing a set records the linked habit once — no practice log here", async () => {
    const { s } = await setup();
    expect(await s.completeSet("morning", "2026-12-14")).toEqual({ habitLogged: false });
    await s.saveSettings({ habits: { morning: "h-m" } });
    await s.completeSet("morning", "2026-12-14");
    await s.completeSet("morning", "2026-12-14");
    expect(logged.filter((l) => l.habitId === "h-m")).toHaveLength(1);
    await expect(s.saveSettings({ habits: { nope: "x" } })).rejects.toThrow();
  });

  it("set entities and backup", async () => {
    const { s, kernel } = await setup();
    expect((await kernel.entities.search("أذكار الصباح", 10)).some((e) => e.type === "adhkar-set" && e.id === "morning")).toBe(true);
    await s.saveDua({ title: "دعاء", text: "نص" });
    await s.toggleFavorite(COLLECTIONS[1]!.items[0]!);
    const fresh = await setup();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect(await fresh.s.listDuas()).toHaveLength(1);
    expect(await fresh.s.listFavorites()).toHaveLength(1);
  });
});
