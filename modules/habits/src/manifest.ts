import { addDays, daysBetween, defineModule, localDate, matchesSearch, metricsProvider, startOfWeek, type Reminder } from "@life-os/kernel";
import { z } from "zod";
import { criterionLabel, dayInfo, quotaState, scheduleLabel, stats, streak, targetOn, type LogIndex } from "./engine";
import { HABITS_TABS, HabitsPage } from "./HabitsPage";
import { routineDay, routineStats, scheduleText, totalMinutes, type FullRoutine, type FullSession } from "./routine";
import { createRoutineService } from "./routineService";
import { createHabitsService } from "./service";
import { TodayHabitsWidget } from "./TodayHabitsWidget";
import { TodayRoutinesWidget } from "./TodayRoutinesWidget";
import { HABIT_ENTITY, MODULE_ID, ROUTINE_ENTITY, SESSION_STATUS_LABEL, type Habit } from "./types";

const EVENING_AT = 21 * 60;
const routineInfo = (r: FullRoutine) => ({ type: ROUTINE_ENTITY, id: r.id, title: r.name, icon: r.icon, path: `/habits?tab=routines&routine=${r.id}`, subtitle: `روتين · ${r.steps.length} خطوات · ${totalMinutes(r.steps)} د` });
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

/** Routine nudges: its start time, a paused session, and a quiet weekly look back. All optional. */
export function routineReminders(routines: FullRoutine[], sessions: FullSession[], date: string): Reminder[] {
  const out: Reminder[] = [];
  for (const r of routines) {
    const d = routineDay(r, sessions, date);
    const at = r.reminder?.at ?? null;
    if (at !== null && (d.due || (d.quota && d.quota.done < d.quota.times)) && !d.sessions.some((x) => x.status !== "paused" && x.status !== "running")) {
      out.push({ key: `routine:${r.id}:${date}`, date, at, group: "routine-start", text: `وقت «${r.name}» (${totalMinutes(r.steps)} دقيقة)`, label: r.name, path: `/habits?tab=routines&routine=${r.id}` });
    }
  }
  for (const s of sessions) {
    if (s.status !== "paused" || !s.pausedAt) continue;
    const at = new Date(new Date(s.pausedAt).getTime() + 30 * 60000);
    if (localDate(at) !== date) continue;
    out.push({ key: `routine-paused:${s.id}`, date, at: at.getHours() * 60 + at.getMinutes(), group: "routine-paused", text: `جلسة «${s.snapshot.name}» متوقفة مؤقتاً — يمكنك استئنافها أو إنهاؤها`, label: s.snapshot.name, path: `/habits?tab=routines&run=${s.id}` });
  }
  const weekEnd = addDays(startOfWeek(date), 6);
  if (date === weekEnd && sessions.some((s) => s.date >= startOfWeek(date) && s.date <= date && s.startedAt)) {
    out.push({ key: `routine-review:${date}`, date, at: 19 * 60, group: "routine-review", text: "نظرة هادئة على روتين هذا الأسبوع: المدة والترتيب والخطوات", label: "مراجعة الروتين", path: "/habits?tab=routines&view=analytics" });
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
      routine_templates: "id",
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
  widgets: [
    { id: "today-routines", title: "روتين اليوم", slots: ["today"], size: "md", order: 18, component: TodayRoutinesWidget },
    { id: "today-habits", title: "عادات اليوم", slots: ["today"], size: "md", order: 20, anyDay: true, component: TodayHabitsWidget },
  ],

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
    { id: "routine-fit", prompt: "هل مدة روتينك وترتيب أنشطته مناسبان؟ ما الخطوات التي تحتاج إلى تعديل؟", periods: ["weekly", "monthly"] },
    { id: "routine-short", prompt: "هل تحتاج إلى نسخة مختصرة من روتينك للأيام المزدحمة؟ وما التغييرات التي تريد اعتمادها؟", periods: ["monthly"] },
  ],

  reminders: (ctx) => {
    const service = createHabitsService(ctx);
    return {
      groups: [
        { id: "evening", label: "تذكير العادات المسائي", description: "في التاسعة مساءً، إن بقيت عادات لم تُسجلها", icon: "habits", defaultLead: 0 },
        { id: "practice", label: "وقت ممارسة العادة", description: "للعادات التي حددت لها وقت تذكير", icon: "bell", defaultLead: 0, leads: [0, 5, 10, 15] },
        { id: "flexible", label: "العادات المرنة", description: "تذكير هادئ عندما تكفي الأيام المتبقية بالكاد لإتمام العدد", icon: "clock", defaultLead: 0 },
        { id: "season", label: "بداية إعداد موسمي", description: "عندما تبدأ إعدادات موسم لإحدى عاداتك", icon: "sun", defaultLead: 0 },
        { id: "routine-start", label: "بداية الروتين", description: "في الوقت الذي تحدده لكل روتين، إن لم تبدأه بعد", icon: "clock", defaultLead: 0, leads: [0, 5, 10, 15] },
        { id: "routine-paused", label: "جلسة روتين متوقفة", description: "بعد نصف ساعة من إيقاف جلسة مؤقتاً", icon: "clock", defaultLead: 0, defaultOn: false },
        { id: "routine-review", label: "مراجعة الروتين الأسبوعية", description: "آخر يوم في الأسبوع، إن نفّذت روتيناً خلاله", icon: "history", defaultLead: 0, defaultOn: false },
      ],
      items: async (date) => {
        const routinesSvc = createRoutineService(ctx, service);
        // a day's state and its week/month quota need ~6 weeks of logs, not the whole history
        const [habits, idx, routines, sessions] = await Promise.all([service.listHabits(), service.recentIndex(addDays(date, -45)), routinesSvc.listRoutines(), routinesSvc.listSessions()]);
        return [...habitReminders(habits, idx, date), ...routineReminders(routines, sessions, date)];
      },
    };
  },

  /* the same engine numbers feed reviews and analytics (no second report logic) */
  metrics: (ctx) => {
    const service = createHabitsService(ctx);
    return metricsProvider(
      async (span) => {
        const habits = await service.listHabits({ includeArchived: true });
        // streak highlights need the history; otherwise the asked period plus a month of quota windows is enough (AUD-03)
        const streaks = habits.some((h) => h.showStreak && h.status === "active");
        const [idx, sessions] = await Promise.all([streaks ? service.index() : service.recentIndex(addDays(span.from, -40)), createRoutineService(ctx, service).listSessions()]);
        return { habits, idx, today: localDate(), sessions };
      },
      ({ habits, idx, today, sessions }, from, to) => {
        const inRange = sessions.filter((x) => x.date >= from && x.date <= to);
        const rs = routineStats(inRange);
        const routineMetrics = rs.sessions ? [
          { id: "routines-sessions", label: "جلسات الروتين", icon: "clock", value: rs.sessions, format: "count" as const },
          { id: "routines-required", label: "خطوات الروتين المطلوبة المنجزة", icon: "check", value: rs.requiredRate, format: "percent" as const },
        ] : [];
        if (!habits.length || from > today) return { metrics: routineMetrics };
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
            ...routineMetrics,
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
        const [habits, routines] = await Promise.all([service.listHabits(), createRoutineService(ctx, service).listRoutines().then((l) => l.filter((r) => r.areaId))]);
        return [
          ...habits.filter((h) => h.areaId).map((h) => ({ areaId: h.areaId!, type: HABIT_ENTITY, id: h.id, title: h.name, icon: h.icon, path: `/habits?id=${h.id}`, subtitle: `عادة · ${scheduleLabel(h.schedule)}`, status: h.status === "paused" ? "paused" : "active" })),
          ...routines.map((r) => ({ ...routineInfo(r), areaId: r.areaId!, status: r.status === "paused" ? "paused" : "active" })),
        ];
      },
    };
  },

  entities: (ctx) => {
    const service = createHabitsService(ctx);
    const routines = createRoutineService(ctx, service);
    return [{
      type: HABIT_ENTITY, label: "عادة", plural: "العادات", icon: "habits",
      get: async (id) => { const h = await service.getHabit(id); return h ? habitInfo(h) : undefined; },
      search: async (q, limit) => (await service.listHabits()).filter((h) => matchesSearch(`${h.name} ${h.description}`, q)).slice(0, limit).map(habitInfo),
    }, {
      type: ROUTINE_ENTITY, label: "روتين", plural: "الروتين", icon: "clock",
      get: async (id) => { const r = await routines.getRoutine(id); return r ? routineInfo(r) : undefined; },
      search: async (q, limit) => (await routines.listRoutines()).filter((r) => matchesSearch(`${r.name} ${r.description} ${r.kind}`, q)).slice(0, limit).map(routineInfo),
    }];
  },

  /* routines planned on a day, shown in the calendar as dated items — unless a time block already holds them */
  agenda: (ctx) => {
    const routines = createRoutineService(ctx);
    return {
      items: async (from, to) => {
        const today = localDate();
        // a very wide range ("everything until today", as Today asks for open items) only needs today
        const wide = daysBetween(from, to) > 92;
        const start = wide ? (today > from ? today : from) : from < addDays(today, -60) ? addDays(today, -60) : from;
        if (start > to) return [];
        const [list, sessions] = await Promise.all([routines.listRoutines(), routines.listSessions()]);
        const days: string[] = [];
        for (let d = start; d <= to && days.length < 62; d = addDays(d, 1)) days.push(d);
        const blocks = await ctx.runTool<{ id: string; date: string }[]>("calendar_blocks_for", { type: ROUTINE_ENTITY, from: start, days: Math.max(1, Math.min(90, days.length)) }).catch(() => []);
        const held = new Set(blocks.map((b) => `${b.id}|${b.date}`));
        return list.flatMap((r) => days.flatMap((d) => {
          const info = routineDay(r, sessions, d);
          if ((!info.due && !info.sessions.length) || held.has(`${r.id}|${d}`)) return [];
          const done = info.sessions.some((x) => x.status === "completed" || x.status === "partial");
          return [{ key: `routine:${r.id}:${d}`, date: d, title: `روتين: ${r.name}`, icon: "clock", path: `/habits?tab=routines&routine=${r.id}`, done, ref: { type: ROUTINE_ENTITY, id: r.id } }];
        }));
      },
    };
  },

  /*
   * Public API. Reads give a future assistant real data; writes are `mutates`
   * (the assistant asks first). Nothing changes a criterion or schedule on its own.
   */
  aiTools: (ctx) => {
    const service = createHabitsService(ctx);
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    /** `from`: read logs from that day only (null = the whole history, e.g. for streaks). */
    const snapshot = async (from: string | null) => {
      const [habits, idx] = await Promise.all([service.listHabits(), from ? service.recentIndex(from) : service.index()]);
      return { habits, idx };
    };
    return [
      {
        name: "habits_today",
        description: "عادات اليوم: المطلوب منها وحالته، والعادات المرنة (عدد مرات في الأسبوع/الشهر) وما بقي منها",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const today = localDate();
          const streaks = (await service.listHabits()).some((h) => h.showStreak);
          const { habits, idx } = await snapshot(streaks ? null : addDays(today, -45));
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
          const today = localDate();
          const from = addDays(startOfWeek(today), -21);
          const { habits, idx } = await snapshot(from);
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
        description: "روتينات المستخدم: الاسم والنوع ووقت اليوم والوقت المفضل والجدولة وطريقة التنفيذ والخطوات (مع العناصر المرتبطة) ومجموع المدة بالدقائق والنسخ البديلة",
        mutates: false,
        input: z.object({}),
        execute: async () =>
          (await createRoutineService(ctx, service).listRoutines()).map((r) => ({
            id: r.id, name: r.name, kind: r.kind || undefined, status: r.status, timeOfDay: r.timeOfDay, preferredAt: r.preferredAt, schedule: scheduleText(r.schedule), flow: r.flow,
            minutes: totalMinutes(r.steps), areaId: r.areaId, purpose: r.purpose || undefined,
            steps: r.steps.map((x) => ({ title: x.title, kind: x.kind, minutes: x.minutes, optional: x.optional, linked: x.ref })),
            habits: r.steps.filter((x) => x.ref?.type === "habit").map((x) => x.ref!.id),
            variants: r.variants.map((v) => ({ name: v.name, steps: v.stepIds.length })),
          })),
      },
      {
        name: "habits_routine_sessions",
        description: "جلسات الروتين المسجلة بين تاريخين: الحالة، والخطوات المنجزة والمتخطاة، والمدة المخططة والفعلية. لا تُستنتج أسباب عدم التنفيذ",
        mutates: false,
        input: z.object({ from: day, to: day, routineId: z.string().optional() }),
        execute: async (input) => {
          const { from, to, routineId } = input as { from: string; to: string; routineId?: string };
          const sessions = await createRoutineService(ctx, service).listSessions((x) => x.date >= from && x.date <= to && (!routineId || x.routineId === routineId));
          const st = routineStats(sessions);
          return {
            summary: { sessions: st.sessions, requiredRate: st.requiredRate, avgActualMinutes: st.avgActual, avgPlannedMinutes: st.avgPlanned, oftenSkipped: st.skippedSteps.slice(0, 5) },
            sessions: sessions.slice(0, 60).map((x) => ({ date: x.date, routine: x.snapshot.name, version: x.snapshot.variant, status: SESSION_STATUS_LABEL[x.status], steps: x.snapshot.steps.map((st2) => ({ title: st2.title, status: x.steps.find((e) => e.stepId === st2.id)?.status ?? "pending" })), note: x.note || undefined })),
          };
        },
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
