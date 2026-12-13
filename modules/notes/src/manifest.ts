import { defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { NotesPage } from "./NotesPage";
import { createNotesService, preview } from "./service";
import { MODULE_ID, NOTE_ENTITY, type Note } from "./types";

const info = (n: Note) => ({ type: NOTE_ENTITY, id: n.id, title: n.title || "بدون عنوان", icon: "notebook", path: `/notes?id=${n.id}`, subtitle: "ملاحظة" });

export const notesModule = defineModule({
  id: MODULE_ID,
  name: "الملاحظات",
  version: "0.1.0",
  description: "ملاحظات مترابطة ومعرفة شخصية",

  storage: { tables: { notes: "id, updatedAt, pinned, inbox" } },

  nav: [{ label: "الملاحظات", icon: "notebook", path: "/notes", order: 20, group: "knowledge", keywords: ["ملاحظة", "فكرة"] }],
  routes: [{ path: "/notes", component: NotesPage }],

  metrics: (ctx) => {
    const service = createNotesService(ctx);
    return metricsProvider(
      async () => (await service.notes.list()).map((n) => localDate(new Date(n.updatedAt))),
      (days, from, to) => ({ metrics: [{ id: "notes-touched", label: "ملاحظات مكتوبة", icon: "notebook", value: days.filter((d) => d >= from && d <= to).length, format: "count" }] }),
    );
  },

  entities: (ctx) => {
    const service = createNotesService(ctx);
    return [{
      type: NOTE_ENTITY, label: "ملاحظة", plural: "الملاحظات", icon: "notebook",
      get: async (id) => { const n = await service.notes.get(id); return n && !n.deletedAt ? info(n) : undefined; },
      search: async (q, limit) =>
        (await service.notes.list((n) => matchesSearch(`${n.title} ${n.text}`, q))).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit).map(info),
    }];
  },

  commands: (ctx) => {
    const service = createNotesService(ctx);
    return [{
      id: "new-note", label: "ملاحظة جديدة", icon: "notebook", needsText: true, keywords: ["ملاحظة", "فكرة"],
      run: async ({ text }) => `/notes?id=${(await service.create({ title: text })).id}`,
    }];
  },

  aiTools: (ctx) => {
    const service = createNotesService(ctx);
    return [
      {
        name: "notes_search",
        description: "البحث في ملاحظات المستخدم وإرجاع العناوين والمقتطفات",
        mutates: false,
        input: z.object({ query: z.string() }),
        execute: async (input) => {
          const { query } = input as { query: string };
          return (await service.search(query)).slice(0, 10).map((n) => ({ id: n.id, title: n.title, tags: n.tags, excerpt: preview(n, 300) }));
        },
      },
      {
        name: "notes_create",
        description: "إنشاء ملاحظة جديدة (تذهب إلى الوارد)",
        mutates: true,
        input: z.object({ title: z.string().min(1), text: z.string().default("") }),
        execute: async (input) => {
          const { title, text } = input as { title: string; text: string };
          return service.create({ title, text, inbox: true });
        },
      },
    ];
  },
});
