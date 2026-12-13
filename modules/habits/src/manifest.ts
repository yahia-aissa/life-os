import { addDays, defineModule, localDate, matchesSearch, metricsProvider, startOfWeek, type Reminder } from "@life-os/kernel";
import { z } from "zod";
import { criterionLabel, dayInfo, indexLogs, quotaState, scheduleLabel, stats, streak, targetOn, type LogIndex } from "./engine";
import { HABITS_TABS, HabitsPage } from "./HabitsPage";
import { createHabitsService } from "./service";
import { TodayHabitsWidget } from "./TodayHabitsWidget";
import { HABIT_ENTITY, MODULE_ID, ROUTINE_ENTITY, type Habit } from "./types";

const EVENING_AT = 21 * 60;
const habitInfo = (h: Habit) => ({ type: HABIT_ENTITY, id: h.id, title: h.name, icon: h.icon, path: `/habits?id=${h.id}`, subtitle: `عادة · ${scheduleLabel(h.schedule)}` });

/** The 21:00 nudge for habits still open today, and quiet nudges for flexible ones running out of days. */
export function habitReminders(habits: Habit[], idx: LogIndex, date: string): Reminder[] {
  const out: Reminder[] = [];
  const open = habits.filter((h) => dayInfo(h, idx, date, date).state === "pending");
  if (open.length) {
    const names = open.slice(0, 3).map((h) => h.name).join("، ") + (open.length > 3 ? "…" : "");
    out.push({ key: `evening:${date}`, date, at: EVENING_AT, group: "evening", text: `بقيت لليوم: ${names}`.slice(0, 300), label: "عادات اليوم", path: "/habits" });
  }
  for (const h of habits) {
    const info = dayInfo(h, idx, date, date);
    if (h.reminder && (info.state === "pending" || info.state === "optional")) {
      out.push({ key: `practice:${h.id}:${date}`, date, at: h.reminder.at, group: "practice", text: `وقت «${h.name}»`, label: h.name, path: `/habits?id=${h.id}` });
    }
    const q = quotaState(h, idx, date, date);
    // flexible: only when the remaining days are just enough (no pressure before that)
    if (q && !q.met && q.remaining > 0 && q.remaining === q.daysLeft && !info.log) {
      out.push({ key: `flexible:${h.id}:${date}`, date, at: 18 * 60, group: "flexible", text: `«${h.name}»: بقيت ${q.remaining} من ${q.times} والأيام المتبقية تكفي بالضبط`, label: h.name, path: `/habits?id=${h.id}` });
    }
    for (const s of h.seasons) if (s.from === date) out.push({ key: `season:${h.id}:${s.id}`, date, at: 8 * 60, group: "season", text: `يبدأ اليوم إعداد «${s.label}» لعادة «${h.name}»`, label: h.name, path: `/habits?id=${h.id}` });
  }
  return out;
}

export const habitsModule = defineModule({
  id: MODULE_ID,
  name: "العادات",
  version: "0.2.0",
  description: "العادات: التعريف والجدولة والتسجيل والخطط والمواسم والتحليل، والروتين",

  storage: {
    tables: {
      habits: "id, order, archivedAt",
      logs: "id, [habitId+date], date, updatedAt",
      routines: "id, order",
      runs: "id, [routineId+date], date",
      templates: "id",
    },
  },

  nav: [{
    label: "العادات والروتين",
    icon: "habits",
    path: "/habits",
    order: 40,
    group: "execution",
    keywords: ["عادة", "روتين", "سلسلة", "متابعة"],
    children: HABITS_TABS.map((t) => ({ id: t.value, label: t.label, icon: t.icon, path: t.value === "overview" ? "/habits" : `/habits?tab=${t.value}` })),
  }],
  routes: [{ path: "/habits", component: HabitsPage }],
  widgets: [{ id: "today-habits", title: "عادات اليوم", slots: ["today"], size: "md", order: 20, component: TodayHabitsWidget }],

  /* time from the calendar's timer (one timer in the app) counts for a linked habit — once per entry */
  subscriptions: (ctx) => ({
    "calendar.time.tracked": async ({ entryId, minutes, ref }) => {
      await createHabitsService(ctx).onTimeTracked(entryId, minutes, ref);
    },
  }),

  reviewQuestions: [
    { id: "habits-hardest", prompt: "أي عادة كانت الأصعب هذا الأسبوع، وما الذي عرقلها؟", periods: ["weekly"] },
    { id: "habits-fit", prompt: "هل معدل التكرار ومعيار كل عادة مناسبان لظروفك؟ ما الذي تريد تعديله أو تعليقه؟ (يمكنك تسجيل القرار من «العادات ← مراجعة العادات»)", periods: ["weekly", "monthly"] },
    { id: "habits-keep", prompt: "هل هناك عادة تريد إضافتها أو التخلي عنها؟", periods: ["monthly"] },
  ],

  reminders: (ctx) => {
    const service = createHabitsService(ctx);
    return {
      groups: [
        { id: "evening", label: "تذكير العادات المسائي", description: "في التاسعة مساءً، إن بقيت عادات لم تُسجلها", icon: "habits", defaultLead: 0 },
        { id: "practice", label: "وقت ممارسة العادة", description: "للعادات التي حددت لها وقت تذكير", icon: "bell", defaultLead: 0, leads: [0, 5, 10, 15] },
        { id: "flexible", label: "العادات المرنة", description: "تذكير هادئ عندما تكفي الأيام المتبقية بالكاد لإتمام العدد", icon: "clock", defaultLead: 0 },
        { id: "season", label: "بداية إعداد موسمي", description: "عندما تبدأ إعدادات موسم لإحدى عاداتك", icon: "sun", defaultLead: 0 },
      ],
      items: async (date) => {
        const [habits, logs] = await Promise.all([service.listHabits(), service.logs.list()]);
        return habitReminders(habits, indexLogs(logs), date);
      },
    };
  },

  /* the same engine numbers feed reviews and analytics (no second report logic) */
  metrics: (ctx) => {
    const service = createHabitsService(ctx);
    return metricsProvider(
      async () => {
        const [habits, logs] = await Promise.all([service.listHabits({ includeArchived: true }), service.logs.list()]);
        return { habits, idx: indexLogs(logs), today: localDate() };
      },
      ({ habits, idx, today }, from, to) => {
        if (!habits.length || from > today) return { metrics: [] };
        let done = 0;
        let known = 0;
        let practiced = 0;
        let unrecorded = 0;
        const byArea: Record<string, number> = {};
        for (const h of habits) {
          const s = stats(h, idx, from, to, today);
          practiced += s.practiced;
          unrecorded += s.unrecorded;
          if (h.schedule.kind === "quota") {
            done += s.windowsMet;
            known += s.windows;
          } else {
            done += s.done;
            known += s.required - s.unrecorded - s.pending;
          }
          if (h.areaId && s.practiced) byArea[h.areaId] = (byArea[h.areaId] ?? 0) + s.practiced;
        }
        const streaks = habits.filter((h) => h.showStreak && h.status === "active").map((h) => ({ h, s: streak(h, idx, to < today ? to : today) })).filter((x) => x.s >= 7).sort((a, b) => b.s - a.s);
        return {
          metrics: [
            { id: "habits-rate", label: "تحقيق العادات", icon: "habits", value: known ? Math.round((done / known) * 100) : null, format: "percent", byArea },
            { id: "habits-practiced", label: "ممارسات مسجلة", icon: "check", value: practiced, format: "count" },
            { id: "habits-unrecorded", label: "أيام عادات بلا تسجيل", icon: "eye-off", value: unrecorded || null, format: "count" },
          ],
          highlights: streaks.slice(0, 3).map(({ h, s }) => `استمرار ${s} في «${h.name}»`),
        };
      },
    );
  },

  areaItems: (ctx) => {
    const service = createHabitsService(ctx);
    return {
      items: async () => {
        const [habits, routines] = await Promise.all([service.listHabits(), service.routines.list((r) => !!r.areaId)]);
        return [
          ...habits.filter((h) => h.areaId).map((h) => ({ areaId: h.areaId!, type: HABIT_ENTITY, id: h.id, title: h.name, icon: h.icon, path: `/habits?id=${h.id}`, subtitle: `عادة · ${scheduleLabel(h.schedule)}`, status: h.status === "paused" ? "paused" : "active" })),
          ...routines.map((r) => ({ areaId: r.areaId!, type: ROUTINE_ENTITY, id: r.id, title: r.name, icon: "clock", path: "/habits?tab=routines", subtitle: `روتين · ${r.steps.length} خطوات`, status: "active" })),
        ];
      },
    };
  },

  entities: (ctx) => {
    const service = createHabitsService(ctx);
    return [{
      type: HABIT_ENTITY, label: "عادة", plural: "العادات", icon: "habits",
      get: async (id) => { const h = await service.getHabit(id); return h ? habitInfo(h) : undefined; },
      search: async (q, limit) => (await service.listHabits()).filter((h) => matchesSearch(`${h.name} ${h.description}`, q)).slice(0, limit).map(habitInfo),
    }];
  },

  /*
   * Public API. Reads give a future assistant real data; writes are `mutates`
   * (the assistant asks first). Nothing changes a criterion or schedule on its own.
   */
  aiTools: (ctx) => {
    const service = createHabitsService(ctx);
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    const snapshot = async () => {
      const [habits, logs] = await Promise.all([service.listHabits(), service.logs.list()]);
      return { habits, idx: indexLogs(logs) };
    };
    return [
      {
        name: "habits_today",
        description: "عادات اليوم: المطلوب منها وحالته، والعادات المرنة (عدد مرات في الأسبوع/الشهر) وما بقي منها",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const { habits, idx } = await snapshot();
          const today = localDate();
          return {
            habits: habits.map((h) => ({ h, i: dayInfo(h, idx, today, today), q: quotaState(h, idx, today, today) }))
              .filter(({ i, q }) => i.required || i.log || (q && !q.met))
              .map(({ h, i, q }) => ({ id: h.id, name: h.name, schedule: scheduleLabel(h.schedule), criterion: criterionLabel(h, i.target), state: i.state, value: i.value, done: i.state === "done", flexible: q ? { done: q.done, of: q.times, daysLeft: q.daysLeft } : null, streak: h.showStreak ? streak(h, idx, today) : undefined })),
          };
        },
      },
      {
        name: "habits_overview",
        description: "كل العادات النشطة مع نوعها وتكرارها ومعيارها الحالي ونسبة تحقيقها في آخر 4 أسابيع وطريقة احتسابها",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const { habits, idx } = await snapshot();
          const today = localDate();
          const from = addDays(startOfWeek(today), -21);
          return habits.map((h) => {
            const s = stats(h, idx, from, today, today);
            return { id: h.id, name: h.name, status: h.status, measure: h.measure, schedule: scheduleLabel(h.schedule), criterion: criterionLabel(h, targetOn(h, today)), areaId: h.areaId, last4Weeks: { rate: s.rate, unrecorded: s.unrecorded, how: s.explanation }, why: h.why || undefined };
          });
        },
      },
      {
        name: "habits_progress",
        description: "ما سُجّل لعادة بين تاريخين: عدد الممارسات المكتملة، ومجموع القيم أو الدقائق بوحدتها (لقياس هدف مرتبط بها)",
        mutates: false,
        input: z.object({ habitId: z.string(), from: day, to: day }),
        execute: async (input) => {
          const { habitId, from, to } = input as { habitId: string; from: string; to: string };
          const h = await service.getHabit(habitId);
          if (!h) return null;
          const s = stats(h, await service.index(), from, to, localDate());
          return { name: h.name, measure: h.measure, unit: h.unit, completed: s.done, practiced: s.practiced, total: Math.round(s.total * 100) / 100 };
        },
      },
      {
        name: "habits_routines",
        description: "الروتين المحفوظ للمستخدم: الاسم ووقت اليوم ومجموع مدة الخطوات بالدقائق والعادات التي يحتويها",
        mutates: false,
        input: z.object({}),
        execute: async () =>
          (await service.routines.list()).sort((a, b) => a.order - b.order).map((r) => ({ id: r.id, name: r.name, timeOfDay: r.timeOfDay, minutes: r.steps.reduce((s, x) => s + (x.minutes || 0), 0), areaId: r.areaId ?? null, habits: r.steps.filter((x) => x.habitId).map((x) => x.habitId) })),
      },
      {
        name: "habits_log",
        description: "تسجيل ممارسة عادة ليوم: الحالة (done/partial/skipped/missed/rest) و/أو القيمة. السجل واحد لكل يوم ويُحدَّث ولا يتكرر",
        mutates: true,
        input: z.object({ habitId: z.string(), date: day, value: z.number().min(0).optional(), status: z.enum(["done", "partial", "skipped", "missed", "rest"]).optional() }),
        execute: async (input) => {
          const { habitId, date, value, status } = input as { habitId: string; date: string; value?: number; status?: "done" | "partial" | "skipped" | "missed" | "rest" };
          const h = await service.getHabit(habitId);
          if (!h) throw new Error("العادة غير موجودة");
          return service.log(habitId, date, value !== undefined ? { value } : { status: status ?? "done", value: status === "done" || !status ? targetOn(h, date) : undefined });
        },
      },
      {
        name: "habits_create",
        description: "إنشاء عادة جديدة (ثنائية أو كمية أو زمنية، يومية أو عدد مرات أسبوعياً)",
        mutates: true,
        input: z.object({
          name: z.string().min(1),
          measure: z.enum(["binary", "quantity", "duration"]).default("binary"),
          target: z.number().min(1).default(1),
          unit: z.string().optional(),
          timesPerWeek: z.number().min(1).max(7).optional(),
          timeOfDay: z.enum(["morning", "anytime", "evening"]).default("anytime"),
        }),
        execute: async (input) => {
          const i = input as { name: string; measure: "binary" | "quantity" | "duration"; target: number; unit?: string; timesPerWeek?: number; timeOfDay: "morning" | "anytime" | "evening" };
          return service.saveHabit({
            name: i.name, measure: i.measure, target: i.target, unit: i.unit ?? (i.measure === "duration" ? "دقيقة" : ""), timeOfDay: i.timeOfDay,
            schedule: i.timesPerWeek && i.timesPerWeek < 7 ? { kind: "quota", times: i.timesPerWeek, per: "week" } : undefined,
          });
        },
      },
    ];
  },
});
