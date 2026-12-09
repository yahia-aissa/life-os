import { addDays, type ModuleContext } from "@life-os/kernel";
import type { JournalEntry } from "./types";

export type EntryPatch = Partial<Pick<JournalEntry, "mood" | "energy" | "tags" | "answers" | "text">>;

export function createJournalService(ctx: ModuleContext) {
  const entries = ctx.repository<JournalEntry>("entries", "journal-entry");

  const byDate = (date: string) => entries.table.where("date").equals(date).filter((e) => e.deletedAt === null).first();

  return {
    entries,
    byDate,

    /** Create-or-update the entry for a day. */
    async save(date: string, patch: EntryPatch) {
      const existing = await byDate(date);
      // answers are merged so concurrent edits of different prompts never overwrite each other
      const merged = existing && patch.answers ? { ...patch, answers: { ...existing.answers, ...patch.answers } } : patch;
      const entry = existing
        ? await entries.update(existing.id, merged)
        : await entries.create({ date, mood: null, energy: null, tags: [], answers: {}, text: "", ...patch });
      await ctx.events.emit("journal.entry.saved", { date, mood: entry.mood, energy: entry.energy });
      return entry;
    },
  };
}

export type JournalService = ReturnType<typeof createJournalService>;

/** An entry counts as "written" when it has any content. */
export function hasContent(e: JournalEntry): boolean {
  return e.mood !== null || e.text.trim() !== "" || Object.values(e.answers).some((a) => a.trim() !== "");
}

/** Consecutive written days ending today (or yesterday if today isn't written yet). */
export function writingStreak(entries: JournalEntry[], today: string): number {
  const days = new Set(entries.filter(hasContent).map((e) => e.date));
  let d = days.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Mood series for the last `days` days (oldest first), null where missing. */
export function moodSeries(entries: JournalEntry[], today: string, days: number): { date: string; mood: number | null }[] {
  const map = new Map(entries.map((e) => [e.date, e.mood]));
  return Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i - days + 1);
    return { date, mood: map.get(date) ?? null };
  });
}

/**
 * The tag with the strongest positive association with mood.
 * Requires ≥3 days with the tag and ≥3 without, and a difference ≥ 0.5.
 */
export function tagMoodEffect(entries: JournalEntry[]): { tag: string; diff: number } | null {
  const rated = entries.filter((e) => e.mood !== null && e.deletedAt === null);
  const tags = new Set(rated.flatMap((e) => e.tags));
  let best: { tag: string; diff: number } | null = null;
  for (const tag of tags) {
    const withTag = rated.filter((e) => e.tags.includes(tag)).map((e) => e.mood!);
    const without = rated.filter((e) => !e.tags.includes(tag)).map((e) => e.mood!);
    if (withTag.length < 3 || without.length < 3) continue;
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const diff = avg(withTag) - avg(without);
    if (diff >= 0.5 && (!best || diff > best.diff)) best = { tag, diff };
  }
  return best;
}

export function averageMood(entries: JournalEntry[], from: string, to: string): number | null {
  const xs = entries.filter((e) => e.date >= from && e.date <= to && e.mood !== null).map((e) => e.mood!);
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}
