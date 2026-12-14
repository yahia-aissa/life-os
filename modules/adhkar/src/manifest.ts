import { defineModule, matchesSearch } from "@life-os/kernel";
import { z } from "zod";
import { AdhkarPage } from "./AdhkarPage";
import { COLLECTIONS, ITEMS } from "./data/hisn";
import { createAdhkarService } from "./service";
import { TodayAdhkarWidget } from "./TodayAdhkarWidget";
import { MODULE_ID, SET_ENTITY } from "./types";

const setInfo = (c: (typeof COLLECTIONS)[number]) => ({ type: SET_ENTITY, id: c.id, title: c.name, icon: c.icon, path: `/adhkar?read=${c.id}`, subtitle: `أذكار · ${c.items.length}` });

/**
 * Adhkar & Dua (ADR-0015) — a specialized module: narrated texts from «حصن المسلم»
 * (confirmed by a second digitisation, with the source), personal duas kept apart.
 * Not listed in the sidebar; reached through quick access, search, its life area and Today.
 */
export const adhkarModule = defineModule({
  id: MODULE_ID,
  name: "الأذكار والأدعية",
  version: "0.1.0",
  description: "أذكار اليوم والليلة والأدعية المأثورة من حصن المسلم، مع الأدعية الشخصية",

  storage: { tables: { favorites: "id, ref", duas: "id", settings: "id" } },

  nav: [{
    label: "الأذكار والأدعية", icon: "sparkles", path: "/adhkar", order: 11, sidebar: false,
    keywords: ["أذكار", "ذكر", "دعاء", "أدعية", "الصباح", "المساء", "حصن المسلم"],
    children: [
      { id: "overview", label: "النظرة العامة", path: "/adhkar" },
      { id: "adhkar", label: "الأذكار", path: "/adhkar?tab=adhkar" },
      { id: "duas", label: "الأدعية", path: "/adhkar?tab=duas" },
      { id: "favorites", label: "المفضلة", path: "/adhkar?tab=favorites" },
    ],
  }],
  routes: [{ path: "/adhkar", component: AdhkarPage }],
  widgets: [{ id: "today-adhkar", title: "الأذكار", slots: ["today"], size: "md", order: 17, component: TodayAdhkarWidget }],

  entities: () => [{
    type: SET_ENTITY, label: "أذكار", plural: "مجموعات الأذكار", icon: "sparkles",
    get: async (id) => { const c = COLLECTIONS.find((x) => x.id === id); return c ? setInfo(c) : undefined; },
    search: async (q) => COLLECTIONS.filter((c) => matchesSearch(`${c.name} أذكار ذكر`, q)).map(setInfo),
  }],

  areaItems: (ctx) => {
    const service = createAdhkarService(ctx);
    return {
      items: async () => {
        const s = await service.getSettings();
        return s.areaId ? [{ areaId: s.areaId, type: "page", id: "adhkar", title: "الأذكار والأدعية", icon: "sparkles", path: "/adhkar", subtitle: `${COLLECTIONS.length} مجموعات · ${Object.keys(s.habits).length} مرتبطة بعادات`, status: "active" }] : [];
      },
    };
  },

  aiTools: (ctx) => {
    const service = createAdhkarService(ctx);
    return [{
      name: "adhkar_sets",
      description: "مجموعات الأذكار المتاحة (من حصن المسلم) وعدد عناصرها والعادة المرتبطة بكل مجموعة. للاطلاع فقط؛ النصوص لا تُعدّل",
      mutates: false,
      input: z.object({}),
      execute: async () => {
        const s = await service.getSettings();
        return COLLECTIONS.map((c) => ({ id: c.id, name: c.name, items: c.items.length, quranPassages: c.items.filter((i) => ITEMS[i]?.quran).length, linkedHabit: s.habits[c.id] ?? null, open: `/adhkar?read=${c.id}` }));
      },
    }];
  },
});
