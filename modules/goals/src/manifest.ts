import { defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { FocusGoalsWidget } from "./FocusGoalsWidget";
import { GoalsPage } from "./GoalsPage";
import { createGoalsService, goalProgress, goalsAreaItems, paceStatus } from "./service";
import { GOAL_ENTITY, MODULE_ID, PROJECT_ENTITY } from "./types";

export const goalsModule = defineModule({
  id: MODULE_ID,
  name: "الأهداف",
  version: "0.1.0",
  description: "الأهداف والنتائج الرئيسية والمشاريع",

  storage: { tables: { goals: "id, status, order", projects: "id, goalId, status" } },

  nav: [{ label: "الأهداف", icon: "goals", path: "/goals", order: 40 }],
  routes: [{ path: "/goals", component: GoalsPage }],
  widgets: [{ id: "focus-goals", title: "أهداف في التركيز", slots: ["today"], size: "md", order: 30, component: FocusGoalsWidget }],

  reviewQuestions: [
    { id: "goals-still", prompt: "هل ما زالت أهدافك الحالية مهمة لك؟ ماذا تغيّر؟", periods: ["weekly", "monthly"] },
    { id: "goals-next", prompt: "ما الخطوة الواحدة التي ستُحدث أكبر فرق في أهم هدف الأسبوع القادم؟", periods: ["weekly"] },
  ],

  metrics: (ctx) => {
    const service = createGoalsService(ctx);
    return metricsProvider(
      () => service.goals.list(),
      (goals, from, to) => {
        const active = goals.filter((g) => g.status === "active");
        const completed = goals.filter((g) => g.status === "done" && localDate(new Date(g.updatedAt)) >= from && localDate(new Date(g.updatedAt)) <= to);
        const byArea: Record<string, number> = {};
        for (const g of active) if (g.areaId) byArea[g.areaId] = (byArea[g.areaId] ?? 0) + 1;
        return {
          metrics: active.length
            ? [{ id: "goals-progress", label: "تقدم الأهداف", icon: "goals", value: Math.round(active.reduce((s, g) => s + goalProgress(g), 0) / active.length), format: "percent", byArea }]
            : [],
          highlights: completed.map((g) => `حققت هدف «${g.title}» 🎉`),
        };
      },
    );
  },

  areaItems: (ctx) => {
    const service = createGoalsService(ctx);
    return { items: async () => goalsAreaItems(await service.goals.list(), await service.projects.list()) };
  },

  entities: (ctx) => {
    const service = createGoalsService(ctx);
    return [
      {
        type: GOAL_ENTITY, label: "هدف", icon: "goals",
        get: async (id) => { const g = await service.goals.get(id); return g && !g.deletedAt ? { type: GOAL_ENTITY, id, title: g.title, icon: "goals", path: "/goals", subtitle: "هدف" } : undefined; },
        search: async (q, limit) => (await service.goals.list((g) => g.status !== "dropped" && matchesSearch(g.title, q))).slice(0, limit).map((g) => ({ type: GOAL_ENTITY, id: g.id, title: g.title, icon: "goals", path: "/goals", subtitle: "هدف" })),
      },
      {
        type: PROJECT_ENTITY, label: "مشروع", icon: "layers",
        get: async (id) => { const p = await service.projects.get(id); return p && !p.deletedAt ? { type: PROJECT_ENTITY, id, title: p.title, icon: "layers", path: "/goals", subtitle: "مشروع", done: p.status === "done" } : undefined; },
        search: async (q, limit) => (await service.projects.list((p) => matchesSearch(p.title, q))).slice(0, limit).map((p) => ({ type: PROJECT_ENTITY, id: p.id, title: p.title, icon: "layers", path: "/goals", subtitle: "مشروع", done: p.status === "done" })),
      },
    ];
  },

  aiTools: (ctx) => {
    const service = createGoalsService(ctx);
    return [
      {
        name: "goals_overview",
        description: "أهداف المستخدم النشطة مع التقدم والنتائج الرئيسية وحالة الوتيرة والمشاريع",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const [goals, projects] = await Promise.all([service.goals.list((g) => g.status === "active"), service.projects.list()]);
          const areas = await ctx.areas.list({ includeArchived: true });
          return goals.map((g) => {
            const progress = goalProgress(g);
            return {
              id: g.id, title: g.title, area: areas.find((a) => a.id === g.areaId)?.name, why: g.why, dueDate: g.dueDate, focus: g.focus,
              progress: Math.round(progress), pace: paceStatus(g, progress),
              keyResults: g.keyResults.map((k) => ({ id: k.id, title: k.title, current: k.current, target: k.target, unit: k.unit })),
              projects: projects.filter((p) => p.goalId === g.id).map((p) => ({ id: p.id, title: p.title, status: p.status })),
            };
          });
        },
      },
      {
        name: "goals_update_key_result",
        description: "تحديث القيمة الحالية لنتيجة رئيسية",
        mutates: true,
        input: z.object({ goalId: z.string(), keyResultId: z.string(), current: z.number() }),
        execute: async (input) => {
          const { goalId, keyResultId, current } = input as { goalId: string; keyResultId: string; current: number };
          const g = await service.goals.get(goalId);
          if (!g) throw new Error("goal not found");
          return service.setKeyResult(g, keyResultId, current);
        },
      },
    ];
  },
});
