import { matchesSearch, normalizeArabic, type ModuleContext } from "@life-os/kernel";
import { NOTE_ENTITY, type Note } from "./types";

const WIKI = /\[\[([^\[\]\n]{1,120})\]\]/g;
const TAG = /(?:^|\s)#([\p{L}\p{N}_-]{2,40})/gu;

export function extractWikiLinks(text: string): string[] {
  return [...new Set([...text.matchAll(WIKI)].map((m) => m[1]!.trim()).filter(Boolean))];
}

export function extractTags(text: string): string[] {
  return [...new Set([...text.matchAll(TAG)].map((m) => m[1]!))];
}

export const sameTitle = (a: string, b: string) => normalizeArabic(a) === normalizeArabic(b);

export function preview(note: Pick<Note, "text" | "title">, length = 90): string {
  const body = note.text.replace(/\s+/g, " ").trim();
  const withoutTitle = body.startsWith(note.title) ? body.slice(note.title.length).trim() : body;
  return withoutTitle.length > length ? `${withoutTitle.slice(0, length)}…` : withoutTitle;
}

/** Minimal Tiptap document from plain text (paragraph per line). */
export function docFromText(text: string) {
  return {
    type: "doc",
    content: text.split("\n").map((line) => (line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" })),
  };
}

export function createNotesService(ctx: ModuleContext) {
  const notes = ctx.repository<Note>("notes", NOTE_ENTITY);

  const service = {
    notes,

    async create(input: { title?: string; text?: string; inbox?: boolean } = {}) {
      const text = input.text ?? "";
      return notes.create({
        title: input.title?.trim() ?? "",
        content: docFromText(text),
        text,
        tags: extractTags(text),
        wikiLinks: extractWikiLinks(text),
        pinned: false,
        inbox: input.inbox ?? false,
      });
    },

    async saveContent(id: string, title: string, content: unknown, text: string) {
      const note = await notes.update(id, {
        title: title.trim(),
        content,
        text,
        tags: extractTags(text),
        wikiLinks: extractWikiLinks(text),
      });
      await ctx.events.emit("notes.note.saved", { noteId: id, title: note.title });
      return note;
    },

    setPinned: (id: string, pinned: boolean) => notes.update(id, { pinned }),
    setInbox: (id: string, inbox: boolean) => notes.update(id, { inbox }),
    remove: (id: string) => notes.remove(id),

    /** Find a note by title or create it (used when following a [[link]]). */
    async openByTitle(title: string) {
      const existing = (await notes.list((n) => sameTitle(n.title, title)))[0];
      return existing ?? service.create({ title });
    },

    async search(query: string) {
      return notes.list((n) => matchesSearch(`${n.title} ${n.text}`, query));
    },
  };
  return service;
}

export type NotesService = ReturnType<typeof createNotesService>;

/** Notes that link to `note` with [[its title]]. */
export function backlinks(all: Note[], note: Note): Note[] {
  if (!note.title) return [];
  return all.filter((n) => n.id !== note.id && n.wikiLinks.some((t) => sameTitle(t, note.title)));
}

/** Notes sharing the most tags / title words with `note` (excluding direct links). */
export function similarNotes(all: Note[], note: Note, limit = 3): Note[] {
  const words = (n: Note) => new Set([...n.tags.map((t) => `#${t}`), ...normalizeArabic(n.title).split(" ").filter((w) => w.length > 3)]);
  const mine = words(note);
  if (!mine.size) return [];
  const linked = new Set([...note.wikiLinks.map(normalizeArabic), ...backlinks(all, note).map((n) => normalizeArabic(n.title))]);
  return all
    .filter((n) => n.id !== note.id && !linked.has(normalizeArabic(n.title)))
    .map((n) => ({ n, score: [...words(n)].filter((w) => mine.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.n);
}
