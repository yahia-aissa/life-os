import { HIZB_STARTS, JUZ_STARTS, RIWAYA, SURAHS } from "./data/warsh";
import type { Ref, Segment, WirdUnit } from "./types";

/**
 * Pure Quran arithmetic over the verified Warsh metadata (data/warsh.ts):
 * positions, ranges, the memorized union, juz/hizb, the wird. No text.
 */
export const TOTAL = RIWAYA.total;
const CUM: number[] = [0];
for (const [, n] of SURAHS) CUM.push(CUM[CUM.length - 1]! + n);

export const surahName = (s: number) => SURAHS[s - 1]?.[0] ?? "";
export const ayahCount = (s: number) => SURAHS[s - 1]?.[1] ?? 0;
export const isRef = (r: Ref | null | undefined): r is Ref => !!r && Number.isInteger(r.s) && Number.isInteger(r.a) && r.s >= 1 && r.s <= 114 && r.a >= 1 && r.a <= ayahCount(r.s);

/** 1-based position in the whole mushaf (1 … 6214). */
export function globalOf(r: Ref): number {
  if (!isRef(r)) throw new RangeError(`آية غير موجودة: ${JSON.stringify(r)}`);
  return CUM[r.s - 1]! + r.a;
}
export function refOf(g: number): Ref {
  const n = Math.min(TOTAL, Math.max(1, Math.round(g)));
  let s = 1;
  while (CUM[s]! < n) s++;
  return { s, a: n - CUM[s - 1]! };
}
export const compare = (a: Ref, b: Ref) => globalOf(a) - globalOf(b);

/** Number of ayahs from `from` to `to`, both included (0 if reversed). */
export const versesIn = (from: Ref, to: Ref) => Math.max(0, globalOf(to) - globalOf(from) + 1);

/** Which juz / hizb (1-based) an ayah is in. */
const divisionOf = (starts: readonly (readonly [number, number])[], r: Ref) => {
  const g = globalOf(r);
  let i = 0;
  while (i + 1 < starts.length && globalOf({ s: starts[i + 1]![0], a: starts[i + 1]![1] }) <= g) i++;
  return i + 1;
};
export const juzOf = (r: Ref) => divisionOf(JUZ_STARTS, r);
export const hizbOf = (r: Ref) => divisionOf(HIZB_STARTS, r);
const startOf = (starts: readonly (readonly [number, number])[], i: number): number | null => (i >= 1 && i <= starts.length ? globalOf({ s: starts[i - 1]![0], a: starts[i - 1]![1] }) : null);

/** Ayah ranges (inside one surah) as global intervals, merged: the memorized union. */
export function union(segments: Pick<Segment, "surah" | "from" | "to">[]): [number, number][] {
  const iv = segments
    .filter((x) => isRef({ s: x.surah, a: x.from }) && isRef({ s: x.surah, a: x.to }) && x.from <= x.to)
    .map((x) => [globalOf({ s: x.surah, a: x.from }), globalOf({ s: x.surah, a: x.to })] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [a, b] of iv) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const unionSize = (iv: [number, number][]) => iv.reduce((t, [a, b]) => t + b - a + 1, 0);

/** Memorized ayahs per surah (from the union), for surahs that have any. */
export function memorizedBySurah(iv: [number, number][]): Map<number, number> {
  const out = new Map<number, number>();
  for (const [a, b] of iv) {
    for (let s = refOf(a).s; s <= refOf(b).s; s++) {
      const lo = Math.max(a, CUM[s - 1]! + 1), hi = Math.min(b, CUM[s]!);
      if (hi >= lo) out.set(s, (out.get(s) ?? 0) + hi - lo + 1);
    }
  }
  return out;
}
/** Memorized ayahs in juz n. */
export function memorizedInJuz(iv: [number, number][], n: number): { done: number; of: number } {
  const lo = startOf(JUZ_STARTS, n)!, hi = (startOf(JUZ_STARTS, n + 1) ?? TOTAL + 1) - 1;
  let done = 0;
  for (const [a, b] of iv) done += Math.max(0, Math.min(b, hi) - Math.max(a, lo) + 1);
  return { done, of: hi - lo + 1 };
}

/** Last ayah of one wird read from `start` (whole hizb/juz units end at the next division). */
export function wirdEnd(start: Ref, wird: { unit: WirdUnit; amount: number }): Ref {
  const g = globalOf(start);
  const n = Math.max(1, Math.round(wird.amount));
  if (wird.unit === "ayah") return refOf(Math.min(TOTAL, g + n - 1));
  const starts = wird.unit === "juz" ? JUZ_STARTS : HIZB_STARTS;
  const cur = divisionOf(starts, start);
  const next = startOf(starts, cur + n);
  return refOf(next === null ? TOTAL : next - 1);
}
/** Ayahs in one wird starting at `start`. */
export const wirdSize = (start: Ref, wird: { unit: WirdUnit; amount: number }) => versesIn(start, wirdEnd(start, wird));

/** The ayah after `r`, or null after the last ayah of the mushaf. */
export const nextRef = (r: Ref): Ref | null => (globalOf(r) >= TOTAL ? null : refOf(globalOf(r) + 1));

/** Khatma progress from its position (the next ayah to read). */
export function khatmaProgress(position: Ref | null, completed: boolean): { read: number; percent: number } {
  if (completed) return { read: TOTAL, percent: 100 };
  const read = position ? globalOf(position) - 1 : 0;
  return { read, percent: Math.round((read / TOTAL) * 1000) / 10 };
}

export const formatRef = (r: Ref) => `${surahName(r.s)} ${r.a}`;
export function formatRange(from: Ref, to: Ref): string {
  if (from.s === to.s) return from.a === 1 && to.a === ayahCount(from.s) ? `سورة ${surahName(from.s)} كاملة` : `${surahName(from.s)} ${from.a}–${to.a}`;
  return `من ${formatRef(from)} إلى ${formatRef(to)}`;
}
