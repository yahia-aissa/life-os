import { createKernel, defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { HIZB_STARTS, JUZ_STARTS, RIWAYA, SURAHS } from "./data/warsh";
import { ayahCount, formatRange, globalOf, hizbOf, isRef, juzOf, khatmaProgress, memorizedBySurah, memorizedInJuz, refOf, union, unionSize, versesIn, wirdEnd } from "./engine";
import { quranModule } from "./manifest";
import { createQuranService } from "./service";

vi.mock("./QuranPage", () => ({ QuranPage: () => null, QURAN_TABS: [{ value: "overview", label: "x" }] }));
vi.mock("./TodayQuranWidget", () => ({ TodayQuranWidget: () => null }));

describe("verified Warsh metadata", () => {
  it("114 surahs, 6214 ayahs (last Madani counting), ordered divisions", () => {
    expect(SURAHS).toHaveLength(114);
    expect(SURAHS.reduce((t, [, n]) => t + n, 0)).toBe(RIWAYA.total);
    expect(RIWAYA.total).toBe(6214);
    expect(JUZ_STARTS).toHaveLength(30);
    expect(HIZB_STARTS).toHaveLength(60);
    for (const list of [JUZ_STARTS, HIZB_STARTS]) {
      const g = list.map(([s, a]) => globalOf({ s, a }));
      expect(g[0]).toBe(1);
      expect(g.every((x, i) => i === 0 || x > g[i - 1]!)).toBe(true);
    }
    // every juz start is a hizb start
    const hz = new Set(HIZB_STARTS.map(([s, a]) => `${s}:${a}`));
    expect(JUZ_STARTS.every(([s, a]) => hz.has(`${s}:${a}`))).toBe(true);
    // Warsh counting differs from Hafs (e.g. Al-Fatiha 7 without the basmalah, Al-Baqarah 285)
    expect([ayahCount(1), ayahCount(2), ayahCount(114)]).toEqual([7, 285, 6]);
  });
});

describe("engine", () => {
  it("positions, ranges, divisions", () => {
    expect(globalOf({ s: 1, a: 1 })).toBe(1);
    expect(globalOf({ s: 114, a: 6 })).toBe(6214);
    expect(refOf(8)).toEqual({ s: 2, a: 1 });
    expect(isRef({ s: 2, a: 286 })).toBe(false); // no 2:286 in Warsh counting
    expect(versesIn({ s: 1, a: 1 }, { s: 2, a: 5 })).toBe(12);
    expect(juzOf({ s: 2, a: 141 })).toBe(2);
    expect(juzOf({ s: 2, a: 140 })).toBe(1);
    expect(hizbOf({ s: 114, a: 6 })).toBe(60);
    expect(formatRange({ s: 112, a: 1 }, { s: 112, a: 4 })).toContain("كاملة");
  });

  it("memorized union never counts an ayah twice", () => {
    const iv = union([{ surah: 2, from: 1, to: 10 }, { surah: 2, from: 5, to: 20 }, { surah: 114, from: 1, to: 6 }, { surah: 113, from: 1, to: 5 }]);
    expect(unionSize(iv)).toBe(20 + 11);
    expect(memorizedBySurah(iv).get(2)).toBe(20);
    expect(memorizedInJuz(iv, 30)).toMatchObject({ done: 11 });
  });

  it("wird ends at the next division for hizb/juz units; khatma progress", () => {
    expect(wirdEnd({ s: 1, a: 1 }, { unit: "ayah", amount: 10 })).toEqual({ s: 2, a: 3 });
    expect(globalOf(wirdEnd({ s: 1, a: 1 }, { unit: "juz", amount: 1 })) + 1).toBe(globalOf({ s: 2, a: 141 }));
    expect(globalOf(wirdEnd({ s: 2, a: 200 }, { unit: "hizb", amount: 1 }))).toBeLessThan(globalOf({ s: 2, a: 251 }));
    expect(wirdEnd({ s: 114, a: 1 }, { unit: "juz", amount: 2 })).toEqual({ s: 114, a: 6 });
    expect(khatmaProgress(null, false).percent).toBe(0);
    expect(khatmaProgress({ s: 2, a: 1 }, false).read).toBe(7);
  });
});

/* a stand-in habits module (public tool only) */
const habitLogs: { habitId: string; date: string }[] = [];
const habitsStub = defineModule({
  id: "habits", name: "h", version: "1",
  aiTools: () => [{ name: "habits_log", description: "", mutates: true, input: z.any(), execute: async (i) => { const x = i as { habitId: string; date: string }; if (!habitLogs.some((l) => l.habitId === x.habitId && l.date === x.date)) habitLogs.push(x); return x; } }],
});
const setup = async () => {
  const kernel = await createKernel({ modules: [quranModule, habitsStub], dbName: `quran-${Math.random()}` });
  return { kernel, q: createQuranService(kernel.context("quran")) };
};

describe("service", () => {
  it("prior + new memorization, review updates mastery, invalid ayahs refused", async () => {
    const { q } = await setup();
    await q.addMemorized({ surah: 114, origin: "prior" });
    await q.addMemorized({ surah: 113, origin: "prior", mastery: "weak" });
    await expect(q.addMemorized({ surah: 1, from: 1, to: 8, origin: "prior" })).rejects.toThrow(/ورش/);
    await q.log({ kind: "memorize", date: "2026-12-14", from: { s: 112, a: 1 }, to: { s: 112, a: 4 } });
    const segs = await q.listSegments();
    expect(segs.map((s) => [s.surah, s.origin])).toEqual([[112, "new"], [113, "prior"], [114, "prior"]]);
    await q.updateSegment(segs[1]!.id, { review: true });
    await q.log({ kind: "review", date: "2026-12-14", from: { s: 113, a: 1 }, to: { s: 113, a: 5 }, mastery: "good" });
    const after = (await q.listSegments()).find((s) => s.surah === 113)!;
    expect(after).toMatchObject({ mastery: "good", lastReviewedAt: "2026-12-14", review: true });
    await expect(q.log({ kind: "memorize", from: { s: 113, a: 1 }, to: { s: 114, a: 2 } })).rejects.toThrow(/سورة/);
  });

  it("khatma: wird moves the position; finishing the last ayah completes it; linked habit recorded once", async () => {
    const { q } = await setup();
    await q.saveSettings({ wird: { unit: "juz", amount: 1 }, habitId: "h1" });
    const k = await q.startKhatma();
    await q.logWird(k.id, { date: "2026-12-14" });
    let cur = (await q.listKhatmas())[0]!;
    expect(cur.position).toEqual({ s: 2, a: 141 });
    await q.log({ kind: "recite", date: "2026-12-14", from: { s: 2, a: 141 }, to: { s: 2, a: 150 }, khatmaId: k.id });
    expect(habitLogs.filter((l) => l.habitId === "h1" && l.date === "2026-12-14")).toHaveLength(1);
    // an older passage does not move the position back
    await q.log({ kind: "recite", from: { s: 1, a: 1 }, to: { s: 1, a: 7 }, khatmaId: k.id });
    cur = (await q.listKhatmas())[0]!;
    expect(cur.position).toEqual({ s: 2, a: 151 });
    await q.setPosition(k.id, { s: 114, a: 1 });
    await q.log({ kind: "recite", from: { s: 114, a: 1 }, to: { s: 114, a: 6 }, khatmaId: k.id, date: "2026-12-20" });
    cur = (await q.listKhatmas())[0]!;
    expect(cur.completedAt).toBe("2026-12-20");
    await expect(q.logWird(k.id)).rejects.toThrow(/مكتملة/);
  });

  it("metrics, tools, backup", async () => {
    const { q, kernel } = await setup();
    await q.addMemorized({ surah: 112, origin: "prior" });
    await q.log({ kind: "recite", date: "2026-12-14", from: { s: 1, a: 1 }, to: { s: 2, a: 3 } });
    await q.log({ kind: "review", date: "2026-12-14", from: { s: 112, a: 1 }, to: { s: 112, a: 4 } });
    const m = await kernel.metrics("2026-12-14", "2026-12-14");
    const v = (id: string) => m.metrics.find((x) => x.id === id)?.value;
    expect([v("quran-recited"), v("quran-reviews")]).toEqual([10, 1]);
    const p = await kernel.runTool<{ recited: number }>("quran_progress", { from: "2026-12-01", to: "2026-12-31" });
    expect(p.recited).toBe(10);
    await expect(kernel.runTool("quran_log", { kind: "recite", from: { s: 2, a: 286 }, to: { s: 2, a: 286 } })).rejects.toThrow();
    const fresh = await setup();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect(await fresh.q.listSessions()).toHaveLength(2);
    expect(await fresh.q.listSegments()).toHaveLength(1);
  });
});
