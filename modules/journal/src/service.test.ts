import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { journalModule } from "./manifest";
import { createJournalService, moodSeries, tagMoodEffect, writingStreak } from "./service";
import type { JournalEntry } from "./types";

const entry = (date: string, mood: number | null, tags: string[] = [], text = ""): JournalEntry => ({
  id: date, date, mood, energy: null, tags, answers: {}, text, createdAt: "", updatedAt: "", deletedAt: null,
});

describe("journal service", () => {
  it("keeps one entry per day and emits on save", async () => {
    const kernel = await createKernel({ modules: [journalModule], dbName: `journal-${Math.random()}` });
    const service = createJournalService(kernel.context("journal"));
    const saved: Array<number | null> = [];
    kernel.events.on("journal.entry.saved", ({ mood }) => { saved.push(mood); });

    await service.save("2026-12-10", { mood: 4 });
    await service.save("2026-12-10", { text: "يوم جيد", answers: { gratitude: "العائلة" } });
    const all = await service.entries.list();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ mood: 4, text: "يوم جيد", answers: { gratitude: "العائلة" } });
    expect(saved).toEqual([4, 4]);
    kernel.close();
  });
});

describe("journal logic", () => {
  it("counts the writing streak", () => {
    const es = [entry("2026-12-07", 3), entry("2026-12-08", null, [], "نص"), entry("2026-12-09", 4)];
    expect(writingStreak(es, "2026-12-10")).toBe(3); // today not written yet
    expect(writingStreak([...es, entry("2026-12-10", 5)], "2026-12-10")).toBe(4);
    expect(writingStreak([entry("2026-12-08", null)], "2026-12-10")).toBe(0); // empty entry doesn't count
  });

  it("builds a mood series with gaps", () => {
    expect(moodSeries([entry("2026-12-09", 4)], "2026-12-10", 3).map((p) => p.mood)).toEqual([null, 4, null]);
  });

  it("finds the tag that lifts mood", () => {
    const es = [
      entry("1", 5, ["رياضة"]), entry("2", 4, ["رياضة"]), entry("3", 5, ["رياضة"]),
      entry("4", 3), entry("5", 2), entry("6", 3, ["توتر"]),
    ];
    expect(tagMoodEffect(es)).toMatchObject({ tag: "رياضة" });
    expect(tagMoodEffect(es.slice(0, 4))).toBeNull(); // not enough days without the tag
  });
});
