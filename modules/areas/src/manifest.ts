import { AREA_ENTITY, defineModule, matchesSearch } from "@life-os/kernel";
import { z } from "zod";
import { AreasOverviewWidget } from "./AreasOverviewWidget";
import { AreasPage } from "./AreasPage";
import { areaStats, createAreasService, itemsOfArea, latestScore } from "./service";
import { MODULE_ID } from "./types";

export const areasModule = defineModule({
  id: MODULE_ID,
  name: "مجالات الحياة",
  version: "0.1.0",
  description: "مجالات الحياة ومجالاتها الفرعية، لوحة كل مجال، وعجلة الحياة",

  storage: { tables: { assessments: "id, date" } },

  nav: [{
    label: "مجالات الحياة",
    icon: "grid",
    path: "/areas",
    order: 20,
    group: "strategy",
    keywords: ["مجال", "عجلة الحياة"],
    children: [
      { id: "areas", label: "المجالات", path: "/areas" },
      { id: "wheel", label: "عجلة الحياة", path: "/areas?tab=wheel", icon: "gauge" },
    ],
  }],
  routes: [{ path: "/areas", component: AreasPage }],
  widgets: [{ id: "areas-overview", title: "مجالات الحياة", slots: ["overview"], size: "md", order: 30, component: AreasOverviewWidget }],

  reviewQuestions: [{ id: "areas-wheel", prompt: "قيّم رضاك عن مجالات حياتك في «عجلة الحياة». أي مجال تريد أن تمنحه اهتماماً أكبر الشهر القادم؟", periods: ["monthly"] }],

  entities: (ctx) => [{
    type: AREA_ENTITY, label: "مجال حياة", plural: "مجالات الحياة", icon: "grid",
    get: async (id) => {
      const a = await ctx.areas.get(id);
      return a ? { type: AREA_ENTITY, id, title: a.name, icon: a.icon, path: `/areas?id=${id}`, subtitle: "مجال حياة" } : undefined;
    },
    search: async (q, limit) => (await ctx.areas.list()).filter((a) => matchesSearch(`${a.name} ${a.description}`, q)).slice(0, limit)
      .map((a) => ({ type: AREA_ENTITY, id: a.id, title: a.name, icon: a.icon, path: `/areas?id=${a.id}`, subtitle: "مجال حياة" })),
  }],

  aiTools: (ctx) => {
    const service = createAreasService(ctx);
    return [
      {
        name: "areas_overview",
        description: "مجالات حياة المستخدم (والفرعية) مع الوصف والرؤية والأهمية (1-5) والأولوية الحالية وآخر تقييم للرضا (1-10). الرضا شعور شخصي مستقل عن تقدم الأهداف.",
        mutates: false,
        input: z.object({ includeArchived: z.boolean().default(false) }),
        execute: async (input) => {
          const { includeArchived } = input as { includeArchived: boolean };
          const [areas, assessments] = await Promise.all([ctx.areas.list({ includeArchived }), service.list()]);
          return areas.map((a) => {
            const s = latestScore(assessments, a.id);
            return {
              id: a.id, name: a.name, parentId: a.parentId, description: a.description, vision: a.vision,
              importance: a.importance, priority: a.priority, hidden: a.hidden, archived: !!a.archivedAt,
              satisfaction: s ? { score: s.score, date: s.date, previous: s.previous } : null,
            };
          });
        },
      },
      {
        name: "areas_wheel_history",
        description: "سجل تقييمات عجلة الحياة (التاريخ، النوع، الدرجات لكل مجال من 1 إلى 10، الملاحظات)، الأحدث أولاً",
        mutates: false,
        input: z.object({ limit: z.number().min(1).max(24).default(6) }),
        execute: async (input) => {
          const { limit } = input as { limit: number };
          return (await service.list()).slice(0, limit).map((a) => ({ date: a.date, period: a.period, scores: a.scores, notes: a.notes, note: a.note }));
        },
      },
      {
        name: "areas_items",
        description: "كل ما يرتبط بمجال حياة من الوحدات الأخرى (أهداف، مشاريع، مهام، عادات، روتين، مواعيد، ملاحظات…) مع أرقام ملخصة حقيقية",
        mutates: false,
        input: z.object({ areaId: z.string().min(1), includeSubAreas: z.boolean().default(true) }),
        execute: async (input) => {
          const { areaId, includeSubAreas } = input as { areaId: string; includeSubAreas: boolean };
          const areas = await ctx.areas.list({ includeArchived: true });
          if (!areas.some((a) => a.id === areaId)) throw new Error("المجال غير موجود");
          const items = itemsOfArea(await ctx.areaItems(), areas, areaId, includeSubAreas);
          return {
            stats: areaStats(items),
            items: items.slice(0, 80).map((i) => ({ type: i.type, id: i.id, title: i.title, areaId: i.areaId, status: i.status, done: i.done, progress: i.progress, date: i.date })),
          };
        },
      },
      {
        name: "areas_link_item",
        description: "ربط عنصر موجود (مهمة، ملاحظة، موعد، هدف، مشروع…) بمجال حياة",
        mutates: true,
        input: z.object({ areaId: z.string().min(1), type: z.string().min(1), id: z.string().min(1) }),
        execute: async (input) => {
          const { areaId, type, id } = input as { areaId: string; type: string; id: string };
          if (!(await ctx.areas.get(areaId))) throw new Error("المجال غير موجود");
          await ctx.areas.link({ type, id }, areaId);
          return { linked: true };
        },
      },
    ];
  },
});
