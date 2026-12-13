import { addDays, defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { CalendarPage } from "./CalendarPage";
import { calendarReminders, cityOf, createCalendarService, occurrences, parseTime } from "./service";
import { PRAYER_LABEL, prayerTimes } from "./prayer";
import { TodayScheduleWidget } from "./TodayScheduleWidget";
import { EVENT_ENTITY, MODULE_ID } from "./types";

export const calendarModule = defineModule({
  id: MODULE_ID,
  name: "التقويم",
  version: "0.1.0",
  description: "المواعيد وحجز الوقت وأوقات الصلاة",

  storage: { tables: { events: "id, date, updatedAt", settings: "id" } },

  nav: [{ label: "التقويم والبرنامج", icon: "calendar", path: "/calendar", order: 30, group: "execution", keywords: ["تقويم", "موعد", "حدث", "برنامج", "صلاة"] }],
  routes: [{ path: "/calendar", component: CalendarPage }],
  widgets: [{ id: "today-schedule", title: "جدول اليوم", slots: ["today"], size: "md", order: 15, component: TodayScheduleWidget }],

  metrics: (ctx) => {
    const service = createCalendarService(ctx);
    return metricsProvider(
      () => service.events.list(),
      (events, from, to) => {
        const occ = occurrences(events, from, to).filter((o) => o.event.kind === "block" && o.event.start !== null);
        const hours = occ.reduce((s, o) => s + (o.event.end! - o.event.start!), 0) / 60;
        return { metrics: [{ id: "focus-hours", label: "ساعات العمل العميق", icon: "clock", value: Math.round(hours * 10) / 10, format: "hours" }] };
      },
    );
  },

  agenda: (ctx) => {
    const service = createCalendarService(ctx);
    return {
      items: async (from, to) =>
        occurrences(await service.events.list(), from, to).map((o) => ({
          key: `event:${o.event.id}:${o.date}`, date: o.date, start: o.event.start ?? undefined, end: o.event.end ?? undefined,
          title: o.event.title, icon: "calendar", path: "/calendar", ref: { type: EVENT_ENTITY, id: o.event.id },
        })),
    };
  },

  reminders: (ctx) => {
    const service = createCalendarService(ctx);
    return {
      groups: [
        { id: "prayer", label: "أوقات الصلاة", description: "تنبيه عند كل أذان، أو قبله بدقائق", icon: "moon", defaultLead: 0, leads: [0, 5, 10, 15] },
        { id: "events", label: "المواعيد", description: "قبل بداية كل موعد أو وقت محجوز", icon: "calendar", defaultLead: 10, leads: [0, 5, 10, 15, 30] },
      ],
      items: async (date) => {
        const [events, settings] = await Promise.all([service.events.list(), service.getSettings()]);
        return calendarReminders(date, events, settings);
      },
    };
  },

  entities: (ctx) => {
    const service = createCalendarService(ctx);
    const info = (e: { id: string; title: string; date: string }) => ({ type: EVENT_ENTITY, id: e.id, title: e.title, icon: "calendar", path: "/calendar", subtitle: `حدث · ${e.date}` });
    return [{
      type: EVENT_ENTITY, label: "حدث", plural: "المواعيد والأحداث", icon: "calendar",
      get: async (id) => { const e = await service.events.get(id); return e && !e.deletedAt ? info(e) : undefined; },
      search: async (q, limit) => (await service.events.list((e) => matchesSearch(e.title, q))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, limit).map(info),
    }];
  },

  aiTools: (ctx) => {
    const service = createCalendarService(ctx);
    return [
      {
        name: "calendar_schedule",
        description: "جدول المستخدم (الأحداث وأوقات الصلاة) لعدد من الأيام بدءاً من تاريخ",
        mutates: false,
        input: z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), days: z.number().min(1).max(14).default(1) }),
        execute: async (input) => {
          const { from = localDate(), days } = input as { from?: string; days: number };
          const to = addDays(from, days - 1);
          const settings = await service.getSettings();
          const occ = occurrences(await service.events.list(), from, to);
          return Array.from({ length: days }, (_, i) => {
            const d = addDays(from, i);
            const pt = settings.showPrayers ? prayerTimes(d, cityOf(settings)) : null;
            return {
              date: d,
              events: occ.filter((o) => o.date === d).map((o) => ({ id: o.event.id, title: o.event.title, start: o.event.start, end: o.event.end, kind: o.event.kind })),
              prayers: pt && Object.fromEntries(Object.entries(pt).map(([k, v]) => [PRAYER_LABEL[k as keyof typeof PRAYER_LABEL], v])),
            };
          });
        },
      },
      {
        name: "calendar_add",
        description: "إضافة حدث أو حجز وقت. الوقت بصيغة HH:MM",
        mutates: true,
        input: z.object({ title: z.string().min(1), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), start: z.string().optional(), end: z.string().optional(), kind: z.enum(["event", "block"]).default("event") }),
        execute: async (input) => {
          const i = input as { title: string; date: string; start?: string; end?: string; kind: "event" | "block" };
          const start = i.start ? parseTime(i.start) : null;
          return service.save({ title: i.title, date: i.date, start, end: i.end ? parseTime(i.end) : start === null ? null : start + 60, kind: i.kind });
        },
      },
    ];
  },
});
