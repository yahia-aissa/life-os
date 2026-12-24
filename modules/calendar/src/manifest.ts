import { addDays, defineModule, localDate, matchesSearch, metricsProvider, NO_REPEAT } from "@life-os/kernel";
import { z } from "zod";
import { CALENDAR_TABS, CalendarPage } from "./CalendarPage";
import { conflictKeys, dayLoad, distribution, expand, freeSlots, minutesOf, parseTime, plannedVsTracked, toTimeInput } from "./schedule";
import { calendarReminders, cityOf, createCalendarService, TimerConflictError } from "./service";
import { PRAYER_LABEL, prayerTimes } from "./prayer";
import { TodayScheduleWidget } from "./TodayScheduleWidget";
import { EVENT_ENTITY, MODULE_ID, TEMPLATE_ENTITY } from "./types";

export const calendarModule = defineModule({
  id: MODULE_ID,
  name: "التقويم",
  version: "0.1.0",
  description: "المواعيد وحجز الوقت وأوقات الصلاة",

  storage: {
    tables: {
      events: "id, date, updatedAt",
      settings: "id",
      exceptions: "id, eventId, date",
      templates: "id",
      programs: "id, start",
      weeks: "id, week",
      entries: "id, date",
    },
  },

  nav: [{
    label: "التقويم والبرنامج",
    icon: "calendar",
    path: "/calendar",
    order: 30,
    group: "execution",
    keywords: ["تقويم", "موعد", "حدث", "برنامج", "صلاة", "وقت", "جدول"],
    children: CALENDAR_TABS.map((t) => ({ id: t.value, label: t.label, icon: t.icon, path: t.value === "calendar" ? "/calendar" : `/calendar?tab=${t.value}` })),
  }],
  routes: [{ path: "/calendar", component: CalendarPage }],
  widgets: [{ id: "today-schedule", title: "برنامج اليوم", slots: ["today"], size: "md", order: 15, anyDay: true, component: TodayScheduleWidget }],

  reviewQuestions: [
    { id: "time-hard", prompt: "ما الذي صعّب تنفيذ برنامجك هذا الأسبوع؟ (تعارضات، تقديرات، طوارئ…)", periods: ["weekly"] },
    { id: "time-next", prompt: "ما التعديل الذي ستجربه في برنامج الأسبوع القادم أو في قالبك المعتاد؟", periods: ["weekly", "monthly"] },
  ],

  /* planned vs actual time for reviews and analytics (the one source: this module's data) */
  metrics: (ctx) => {
    const service = createCalendarService(ctx);
    return metricsProvider(
      async () => {
        const [events, exceptions, entries] = await Promise.all([service.listEvents(), service.exceptions.list(), service.entries.list()]);
        return { events, exceptions, entries };
      },
      ({ events, exceptions, entries }, from, to) => {
        const occ = expand(events, exceptions, from, to);
        // only the days that can hold data (a caller may ask for a huge range)
        const first = [...events.map((e) => e.date), ...entries.map((e) => e.date)].sort()[0];
        const days: string[] = [];
        if (first) for (let d = from < first ? first : from; d <= to; d = addDays(d, 1)) days.push(d);
        const pvt = plannedVsTracked(occ, entries.filter((e) => e.date >= from && e.date <= to), days);
        const planned = pvt.reduce((s, d) => s + d.planned, 0);
        const tracked = pvt.reduce((s, d) => s + d.tracked, 0);
        const blocks = occ.filter((o) => o.event.kind === "block" && o.event.flex !== "open" && !o.continued);
        const done = blocks.filter((o) => o.status === "done" || o.status === "partial").length;
        const postponed = blocks.filter((o) => o.status === "moved" || o.status === "skipped").length;
        const focus = blocks.filter((o) => o.event.category === "focus" && o.start !== null).reduce((s, o) => s + minutesOf(o), 0);
        const highlights: string[] = [];
        if (tracked > 0) highlights.push(`سجّلت ${Math.round((tracked / 60) * 10) / 10} ساعة من الوقت الفعلي`);
        return {
          metrics: [
            { id: "planned-hours", label: "الوقت المخطط", icon: "calendar", value: blocks.length || planned ? Math.round((planned / 60) * 10) / 10 : null, format: "hours" },
            { id: "tracked-hours", label: "الوقت المسجل", icon: "clock", value: entries.some((e) => e.date >= from && e.date <= to) ? Math.round((tracked / 60) * 10) / 10 : null, format: "hours" },
            { id: "focus-hours", label: "ساعات العمل العميق", icon: "zap", value: Math.round((focus / 60) * 10) / 10, format: "hours" },
            { id: "blocks-done", label: "أوقات منفذة", icon: "check", value: blocks.length ? done : null, format: "count" },
            { id: "blocks-postponed", label: "أوقات مؤجلة أو متروكة", icon: "history", value: blocks.length ? postponed : null, format: "count" },
          ],
          highlights,
        };
      },
    );
  },

  agenda: (ctx) => {
    const service = createCalendarService(ctx);
    return {
      items: async (from, to) => {
        const { occ } = await service.load(from, to);
        return occ.filter((o) => !o.continued && o.status !== "moved").map((o) => ({
          key: `event:${o.key}`, date: o.date, start: o.start ?? undefined, end: o.end ?? undefined,
          title: o.title, icon: "calendar", path: "/calendar", done: o.status === "done", ref: { type: EVENT_ENTITY, id: o.event.id },
        }));
      },
    };
  },

  reminders: (ctx) => {
    const service = createCalendarService(ctx);
    return {
      groups: [
        { id: "prayer", label: "أوقات الصلاة", description: "تنبيه عند كل أذان، أو قبله بدقائق", icon: "moon", defaultLead: 0, leads: [0, 5, 10, 15] },
        { id: "events", label: "المواعيد", description: "قبل بداية كل موعد", icon: "calendar", defaultLead: 10, leads: [0, 5, 10, 15, 30] },
        { id: "blocks", label: "بداية الأوقات المخصصة", description: "عند بداية وقت خصصته لنشاط في برنامجك", icon: "clock", defaultLead: 0, leads: [0, 5, 10], defaultOn: false },
        { id: "planning", label: "التخطيط الأسبوعي", description: "في اليوم والوقت الذي تختاره من إعدادات التقويم", icon: "layers", defaultLead: 0 },
      ],
      items: async (date) => {
        const [events, exceptions, settings] = await Promise.all([service.listEvents(), service.exceptions.list(), service.getSettings()]);
        return calendarReminders(date, events, settings, exceptions);
      },
    };
  },

  entities: (ctx) => {
    const service = createCalendarService(ctx);
    const info = (e: { id: string; title: string; date: string; kind?: string }) => ({ type: EVENT_ENTITY, id: e.id, title: e.title, icon: "calendar", path: `/calendar?view=day&date=${e.date}`, subtitle: `${e.kind === "block" ? "وقت مخصص" : "موعد"} · ${e.date}` });
    const tpl = (t: { id: string; name: string }) => ({ type: TEMPLATE_ENTITY, id: t.id, title: t.name, icon: "grid", path: "/calendar?tab=templates", subtitle: "برنامج أسبوعي ثابت" });
    return [
      {
        type: EVENT_ENTITY, label: "حدث", plural: "المواعيد والأوقات", icon: "calendar",
        get: async (id) => { const e = await service.events.get(id); return e && !e.deletedAt ? info(e) : undefined; },
        search: async (q, limit) => (await service.events.list((e) => matchesSearch(e.title, q))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit).map(info),
      },
      {
        type: TEMPLATE_ENTITY, label: "برنامج أسبوعي ثابت", plural: "البرامج الأسبوعية الثابتة", icon: "grid",
        get: async (id) => { const t = await service.templates.get(id); return t && !t.deletedAt && !t.archivedAt ? tpl(t) : undefined; },
        search: async (q, limit) => (await service.listTemplates()).filter((t) => matchesSearch(t.name, q)).slice(0, limit).map(tpl),
      },
    ];
  },

  /*
   * Public API (assistant + other modules). Read tools give the facts a future
   * planning assistant needs; tools that change the schedule are marked
   * `mutates`, so the assistant must ask the person first. None of them
   * reorders the program or cancels a commitment on its own.
   */
  aiTools: (ctx) => {
    const service = createCalendarService(ctx);
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    return [
      {
        name: "calendar_schedule",
        description: "برنامج المستخدم لعدد من الأيام: المواعيد والأوقات المخصصة (مع حالتها ومرونتها والعنصر المرتبط) وأوقات الصلاة والتعارضات",
        mutates: false,
        input: z.object({ from: day.optional(), days: z.number().min(1).max(14).default(1) }),
        execute: async (input) => {
          const { from = localDate(), days } = input as { from?: string; days: number };
          const to = addDays(from, days - 1);
          const [settings, { occ }] = await Promise.all([service.getSettings(), service.load(from, to)]);
          const clash = conflictKeys(occ);
          return Array.from({ length: days }, (_, i) => {
            const d = addDays(from, i);
            const pt = settings.showPrayers ? prayerTimes(d, cityOf(settings)) : null;
            return {
              date: d,
              items: occ.filter((o) => o.date === d).map((o) => ({
                id: o.event.id, occurrence: o.origin, title: o.title, start: o.start === null ? null : toTimeInput(o.start), end: o.end === null ? null : toTimeInput(o.end),
                kind: o.event.kind, category: o.event.category, flex: o.event.flex, status: o.status, linked: o.event.ref, repeating: o.event.rule.freq !== "none", conflict: clash.has(o.key),
              })),
              prayers: pt && Object.fromEntries(Object.entries(pt).map(([k, v]) => [PRAYER_LABEL[k as keyof typeof PRAYER_LABEL], toTimeInput(v)])),
            };
          });
        },
      },
      {
        name: "calendar_free_time",
        description: "الوقت المتاح والحمل لكل يوم: الأوقات الفارغة، الوقت المخطط، الوقت الذي حدده المستخدم كمتاح",
        mutates: false,
        input: z.object({ from: day.optional(), days: z.number().min(1).max(14).default(7), minMinutes: z.number().min(5).max(480).default(30) }),
        execute: async (input) => {
          const { from = localDate(), days, minMinutes } = input as { from?: string; days: number; minMinutes: number };
          const to = addDays(from, days - 1);
          const [s, { occ }] = await Promise.all([service.getSettings(), service.load(from, to)]);
          return Array.from({ length: days }, (_, i) => {
            const d = addDays(from, i);
            const load = dayLoad(occ, d);
            const cap = s.capacity[new Date(`${d}T12:00:00`).getDay()] ?? 0;
            return { date: d, plannedMinutes: load.planned, fixedMinutes: load.fixed, availableMinutes: cap, overloaded: cap > 0 && load.planned > cap, free: freeSlots(occ, d, s.dayStart, s.dayEnd, minMinutes).map((g) => ({ from: toTimeInput(g.start), to: toTimeInput(g.end) })) };
          });
        },
      },
      {
        name: "calendar_time_summary",
        description: "الوقت المخطط مقابل المسجل فعلياً لفترة، وتوزيع الوقت المسجل حسب المجال ونوع النشاط (كل دقيقة تُحسب مرة واحدة)",
        mutates: false,
        input: z.object({ from: day, to: day }),
        execute: async (input) => {
          const { from, to } = input as { from: string; to: string };
          const [{ occ }, entries] = await Promise.all([service.load(from, to), service.listEntries(from, to)]);
          const days: string[] = [];
          for (let d = from; d <= to && days.length < 92; d = addDays(d, 1)) days.push(d);
          return {
            perDay: plannedVsTracked(occ, entries, days),
            byArea: Object.fromEntries(distribution(entries, (e) => e.areaId ?? "بلا مجال")),
            byCategory: Object.fromEntries(distribution(entries, (e) => e.category)),
            untrackedNote: "الوقت غير المسجل ليس وقتاً ضائعاً؛ هو فقط غير متتبَّع.",
          };
        },
      },
      {
        name: "calendar_blocks_for",
        description: "الأوقات المخصصة في البرنامج لعنصر (مهمة، مشروع، عادة، روتين…) أو لكل عناصر نوع، من تاريخ (اليوم افتراضياً)، بالإشارة إليه",
        mutates: false,
        input: z.object({ type: z.string(), id: z.string().optional(), days: z.number().min(1).max(90).default(30), from: day.optional() }),
        execute: async (input) => {
          const { type, id, days, from = localDate() } = input as { type: string; id?: string; days: number; from?: string };
          const { occ } = await service.load(from, addDays(from, days - 1));
          return occ.filter((o) => o.event.ref?.type === type && (!id || o.event.ref.id === id) && !o.continued).map((o) => ({ id: o.event.ref!.id, eventId: o.event.id, date: o.date, start: o.start === null ? null : toTimeInput(o.start), end: o.end === null ? null : toTimeInput(o.end), title: o.title, status: o.status, repeating: o.event.rule.freq !== "none" }));
        },
      },
      {
        name: "calendar_start_timer",
        description: "بدء مؤقت تتبع الوقت لنشاط (اختيارياً مرتبط بعنصر). يرفض إن كان مؤقت آخر يعمل",
        mutates: true,
        input: z.object({ title: z.string().min(1), refType: z.string().optional(), refId: z.string().optional(), category: z.enum(["work", "focus", "learning", "project", "task", "habit", "routine", "family", "personal", "health", "rest", "free", "other", "appointment"]).optional() }),
        execute: async (input) => {
          const i = input as { title: string; refType?: string; refId?: string; category?: "habit" };
          try {
            return await service.startTimer({ title: i.title, ref: i.refType && i.refId ? { type: i.refType, id: i.refId } : null, category: i.category });
          } catch (e) {
            if (e instanceof TimerConflictError) throw new Error(`مؤقت «${e.running.title}» يعمل الآن؛ أنهِه أولاً من «التقويم ← تتبع الوقت»`);
            throw e;
          }
        },
      },
      {
        name: "calendar_pause_timer",
        description: "إيقاف مؤقت لمؤقت تتبع الوقت (يُستأنف لاحقاً)",
        mutates: true,
        input: z.object({ entryId: z.string() }),
        execute: async (input) => service.pauseTimer((input as { entryId: string }).entryId),
      },
      {
        name: "calendar_resume_timer",
        description: "استئناف مؤقت تتبع الوقت بعد إيقافه مؤقتاً",
        mutates: true,
        input: z.object({ entryId: z.string() }),
        execute: async (input) => service.resumeTimer((input as { entryId: string }).entryId),
      },
      {
        name: "calendar_stop_timer",
        description: "إنهاء مؤقت تتبع الوقت وحفظ الوقت المسجل",
        mutates: true,
        input: z.object({ entryId: z.string() }),
        execute: async (input) => service.stopTimer((input as { entryId: string }).entryId),
      },
      {
        name: "calendar_log_time",
        description: "تسجيل وقت فعلي يدوياً لنشاط سابق (HH:MM)، مرتبطاً بعنصر اختيارياً",
        mutates: true,
        input: z.object({ title: z.string().min(1), date: day, start: z.string(), end: z.string(), refType: z.string().optional(), refId: z.string().optional(), category: z.enum(["work", "focus", "learning", "project", "task", "habit", "routine", "family", "personal", "health", "rest", "free", "other", "appointment"]).optional() }),
        execute: async (input) => {
          const i = input as { title: string; date: string; start: string; end: string; refType?: string; refId?: string; category?: "routine" };
          const start = parseTime(i.start), end = parseTime(i.end);
          if (start === null || end === null) throw new Error("الوقت بصيغة HH:MM");
          return service.addEntry({ title: i.title, date: i.date, start, end, ref: i.refType && i.refId ? { type: i.refType, id: i.refId } : null, category: i.category });
        },
      },
      {
        name: "calendar_add",
        description: "إضافة موعد أو وقت مخصص لنشاط. الوقت بصيغة HH:MM. يمكن ربطه بعنصر (مهمة، مشروع…) دون نسخه",
        mutates: true,
        input: z.object({
          title: z.string().min(1), date: day, start: z.string().optional(), end: z.string().optional(),
          kind: z.enum(["event", "block"]).default("event"), flex: z.enum(["fixed", "flexible", "open"]).optional(),
          linkType: z.string().optional(), linkId: z.string().optional(),
          /** repeat on these weekdays (0 = Sunday), or every day when "daily" */
          repeat: z.union([z.literal("daily"), z.array(z.number().int().min(0).max(6)).min(1)]).optional(),
          until: day.optional(),
          category: z.enum(["work", "focus", "learning", "project", "task", "habit", "routine", "family", "personal", "health", "rest", "free", "other", "appointment"]).optional(),
        }),
        execute: async (input) => {
          const i = input as { title: string; date: string; start?: string; end?: string; kind: "event" | "block"; flex?: "fixed" | "flexible" | "open"; linkType?: string; linkId?: string; repeat?: "daily" | number[]; until?: string; category?: "routine" };
          const start = i.start ? parseTime(i.start) : null;
          const rule = i.repeat === "daily" ? { freq: "daily" as const, until: i.until ?? null } : i.repeat ? { freq: "weekly" as const, days: i.repeat, until: i.until ?? null } : undefined;
          return service.save({ title: i.title, date: i.date, start, end: i.end ? parseTime(i.end) : start === null ? null : start + 60, kind: i.kind, flex: i.flex, ref: i.linkType && i.linkId ? { type: i.linkType, id: i.linkId } : undefined, ...(rule ? { rule: { ...NO_REPEAT, ...rule } } : {}), ...(i.category ? { category: i.category } : {}) });
        },
      },
    ];
  },
});
