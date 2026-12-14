import { matchesSearch } from "@life-os/kernel";
import { COLLECTIONS, ITEMS, TOPICS, type Dhikr } from "./data/hisn";
import type { PersonalDua } from "./types";

/** One readable entry: a narrated dhikr/dua from the book, or a personal dua. */
export type Entry = (Dhikr & { personal?: false }) | { id: string; personal: true; text: string; title: string; topic: string; note: string; count: 1; source: string };

export const setById = (id: string) => COLLECTIONS.find((c) => c.id === id);
export const personalEntry = (d: PersonalDua): Entry => ({ id: `personal:${d.id}`, personal: true, text: d.text, title: d.title, topic: d.topic, note: d.note, count: 1, source: "دعاء شخصي" });

/** Where an entry is read from: a set, a book chapter, the favorites, or the personal duas. */
export function entriesFor(read: string, personal: PersonalDua[], favorites: string[]): { title: string; entries: Entry[] } | null {
  const set = setById(read);
  if (set) return { title: set.name, entries: set.items.map((i) => ITEMS[i]!).filter(Boolean) };
  const m = /^chapter:([a-z]+):(\d+)$/.exec(read);
  if (m) {
    const ch = TOPICS.find((t) => t.id === m[1])?.chapters[Number(m[2])];
    return ch ? { title: ch.name, entries: ch.items.map((i) => ITEMS[i]!).filter(Boolean) } : null;
  }
  if (read === "favorites") return { title: "المفضلة", entries: favorites.map((f) => resolve(f, personal)).filter((e): e is Entry => !!e) };
  if (read === "personal") return { title: "أدعيتي", entries: personal.map(personalEntry) };
  return null;
}

export function resolve(ref: string, personal: PersonalDua[]): Entry | undefined {
  if (ref.startsWith("personal:")) {
    const d = personal.find((p) => `personal:${p.id}` === ref);
    return d ? personalEntry(d) : undefined;
  }
  return ITEMS[ref];
}

/** Search across the book's texts, chapter names and the personal duas. */
export function search(q: string, personal: PersonalDua[]): { entry: Entry; where: string; read: string }[] {
  if (!q.trim()) return [];
  const out: { entry: Entry; where: string; read: string }[] = [];
  for (const c of COLLECTIONS) for (const id of c.items) { const it = ITEMS[id]!; if (matchesSearch(`${it.text} ${it.quran ?? ""}`, q)) out.push({ entry: it, where: c.name, read: c.id }); }
  TOPICS.forEach((t) => t.chapters.forEach((ch, i) => ch.items.forEach((id) => { const it = ITEMS[id]!; if (matchesSearch(`${ch.name} ${it.text}`, q)) out.push({ entry: it, where: ch.name, read: `chapter:${t.id}:${i}` }); })));
  for (const d of personal) if (matchesSearch(`${d.title} ${d.topic} ${d.text}`, q)) out.push({ entry: personalEntry(d), where: "أدعيتي", read: "personal" });
  const seen = new Set<string>();
  return out.filter((x) => !seen.has(x.entry.id) && seen.add(x.entry.id));
}

/** The set that suits the hour (a suggestion only). */
export function suggestedSet(now = new Date()): string {
  const h = now.getHours();
  return h < 4 ? "sleep" : h < 12 ? "morning" : h < 15 ? "prayer" : h < 21 ? "evening" : "sleep";
}
