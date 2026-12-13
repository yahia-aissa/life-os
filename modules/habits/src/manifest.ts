import { defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { HabitsPage } from "./HabitsPage";
import { completionRate, dayProgress, indexLogs, isDoneOn, isDue, scheduleLabel, streak, eveningNudge } from "./logic";
import { createHabitsService } from "./service";
import { TodayHabitsWidget } from "./TodayHabitsWidget";
import { MODULE_ID } from "./types";

export const habitsModule = defineModule({
  id: MODULE_ID,
  name: "العادات",
  version: "0.1.0",
  description: "العادات اليومية والروتين والسلاسل",

  storage: {
    tables: {
      habits: "id, order, archivedAt",
      logs: "id, [habitId+date], date, updatedAt",
      routines: "id, order",
      runs: "id, [routineId+date], date",
    },
  },

  nav: [{ label: "العادات والروتين", icon: "habits", path: "/habits", order: 40, group: "execution", keywords: ["عادة", "روتين"] }],
  routes: [{ path: "/habits", component: HabitsPage }],
  widgets: [{ id: "today-habits", title: "عادات اليوم", slots: ["today"], size: "md", order: 20, component: TodayHabitsWidget }],

  reviewQuestions: [
    { id: "habits-hardest", prompt: "أي عادة كانت الأصعب هذا الأسبوع، وما الذي عرقلها؟", periods: ["weekly"] },
    { id: "habits-keep", prompt: "هل هناك عادة تريد إضافتها أو التخلي عنها؟", periods: ["monthly"] },
  ],

  reminders: (ctx) => {
    const service = createHabitsService(ctx);
    return {
      groups: [{ id: "evening", label: "تذكير العادات المسائي", description: "في التاسعة مساءً، إن بقيت عادات لم تُكملها", icon: "habits", defaultLead: 0 }],
      items: async (date) => {
        const [habits, logs] = await Promise.all([service.habits.list((h) => !h.archivedAt), service.logs.list()]);
        const r = eveningNudge(habits, indexLogs(logs), date);
        return r ? [r] : [];
      },
    };
  },

  metrics: (ctx) => {
    const service = createHabitsService(ctx);
    return metricsProvider(
      async () => {
        const [habits, logs] = await Promise.all([service.habits.list((h) => !h.archivedAt), service.logs.list()]);
        return { habits, logs, idx: indexLogs(logs), today: localDate() };
      },
      ({ habits, logs, idx, today }, from, to) => {
        if (!habits.length) return { metrics: [] };
        const end = to < today ? to : today;
        const byArea: Record<string, number> = {};
        for (const l of logs) {
          if (l.date < from || l.date > to) continue;
          const h = habits.find((x) => x.id === l.habitId);
          if (h?.areaId && l.value >= h.target) byArea[h.areaId] = (byArea[h.areaId] ?? 0) + 1;
        }
        const streaks = habits.map((h) => ({ h, s: streak(h, idx, end) })).filter((x) => x.s >= 7).sort((a, b) => b.s - a.s);
        return {
          metrics: [{ id: "habits-rate", label: "التزام العادات", icon: "habits", value: from <= end ? Math.round(completionRate(habits, idx, from, end)) : null, format: "percent", byArea }],
          highlights: streaks.slice(0, 3).map(({ h, s }) => `سلسلة ${s} في «${h.name}»`),
        };
      },
    );
  },

  areaItems: (ctx) => {
    const service = createHabitsService(ctx);
    return {
      items: async () => {
        const [habits, routines] = await Promise.all([service.habits.list((h) => !h.archivedAt && !!h.areaId), service.routines.list((r) => !!r.areaId)]);
        return [
          ...habits.map((h) => ({ areaId: h.areaId!, type: "habit", id: h.id, title: h.name, icon: h.icon, path: "/habits", subtitle: `عادة · ${scheduleLabel(h)}`, status: "active" })),
          ...routines.map((r) => ({ areaId: r.areaId!, type: "routine", id: r.id, title: r.name, icon: "clock", path: "/habits", subtitle: `روتين · ${r.steps.length} خطوات`, status: "active" })),
        ];
      },
    };
  },

  entities: (ctx) => {
    const service = createHabitsService(ctx);
    const info = (h: { id: string; name: string; icon: string } & Parameters<typeof scheduleLabel>[0]) => ({ type: "habit", id: h.id, title: h.name, icon: h.icon, path: "/habits", subtitle: `عادة · ${scheduleLabel(h)}` });
    return [{
      type: "habit", label: "عادة", plural: "العادات", icon: "habits",
      get: async (id) => { const h = await service.habits.get(id); return h && !h.deletedAt ? info(h) : undefined; },
      search: async (q, limit) => (await service.habits.list((h) => !h.archivedAt && matchesSearch(h.name, q))).slice(0, limit).map(info),
    }];
  },

  aiTools: (ctx) => {
    const service = createHabitsService(ctx);
    const snapshot = async () => {
      const [habits, logs] = await Promise.all([service.habits.list((h) => !h.archivedAt), service.logs.list()]);
      return { habits, idx: indexLogs(logs) };
    };
    return [
      {
        name: "habits_today",
        description: "عادات المستخدم المجدولة اليوم مع حالة الإنجاز والسلسلة",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const { habits, idx } = await snapshot();
          const today = localDate();
          return {
            progress: dayProgress(habits, idx, today),
            habits: habits.filter((h) => isDue(h, idx, today)).map((h) => ({ id: h.id, name: h.name, schedule: scheduleLabel(h), done: isDoneOn(h, idx, today), streak: streak(h, idx, today) })),
          };
        },
      },
      {
        name: "habits_routines",
        description: "الروتين المحفوظ للمستخدم: الاسم ووقت اليوم ومجموع مدة الخطوات بالدقائق",
        mutates: false,
        input: z.object({}),
        execute: async () =>
          (await service.routines.list()).sort((a, b) => a.order - b.order).map((r) => ({ id: r.id, name: r.name, timeOfDay: r.timeOfDay, minutes: r.steps.reduce((s, x) => s + (x.minutes || 0), 0), areaId: r.areaId ?? null })),
      },
      {
        name: "habits_log",
        description: "تسجيل إنجاز عادة (القيمة = الهدف لعادات تمّ/لم يتم)",
        mutates: true,
        input: z.object({ habitId: z.string(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), value: z.number().min(0) }),
        execute: async (input) => {
          const { habitId, date, value } = input as { habitId: string; date: string; value: number };
          const habit = await service.habits.get(habitId);
          if (!habit) throw new Error("habit not found");
          return service.setValue(habit, date, value);
        },
      },
      {
        name: "habits_create",
        description: "إنشاء عادة جديدة",
        mutates: true,
        input: z.object({
          name: z.string().min(1),
          kind: z.enum(["check", "count"]).default("check"),
          target: z.number().min(1).default(1),
          unit: z.string().optional(),
          timesPerWeek: z.number().min(1).max(7).optional(),
          timeOfDay: z.enum(["morning", "anytime", "evening"]).default("anytime"),
        }),
        execute: async (input) => {
          const i = input as { name: string; kind: "check" | "count"; target: number; unit?: string; timesPerWeek?: number; timeOfDay: "morning" | "anytime" | "evening" };
          return service.createHabit({
            name: i.name, icon: "star", kind: i.kind, target: i.kind === "check" ? 1 : i.target, unit: i.unit, timeOfDay: i.timeOfDay, areaId: null,
            schedule: i.timesPerWeek && i.timesPerWeek < 7 ? { type: "perWeek", times: i.timesPerWeek } : { type: "daily" },
          });
        },
      },
    ];
  },
});
