import { addDays, defineModule, formatDay, localDate, matchesSearch } from "@life-os/kernel";
import { z } from "zod";
import { FAMILY_TABS, FamilyPage } from "./FamilyPage";
import { activityLists, createFamilyService, occasionReminders, occurrencesBetween, upcomingOccasions, yearsOn } from "./service";
import { ACTIVITY_ENTITY, ACTIVITY_KIND_LABEL, ACTIVITY_STATUS_LABEL, MODULE_ID, OCCASION_ENTITY, OCCASION_KIND_LABEL, PERSON_ENTITY, type Activity, type Occasion, type Person } from "./types";

const occasionTitle = (o: Occasion, day: string) => { const y = yearsOn(o, day); return y && y > 0 && (o.kind === "birthday" || o.kind === "anniversary") ? `${o.title} (${y})` : o.title; };

/**
 * Family & relationships (ADR-0020) — a specialized module (no sidebar heading),
 * personal organisation only. It owns the circle (people, groups), important
 * dates and shared activities. Responsibilities are tasks; goals and projects
 * are read from the family life area; dates show in the calendar via `agenda`.
 */
export const familyModule = defineModule({
  id: MODULE_ID,
  name: "العائلة والعلاقات",
  version: "0.1.0",
  description: "دليل العلاقات والمناسبات والأنشطة المشتركة والمسؤوليات العائلية",

  storage: {
    tables: {
      groups: "id",
      people: "id",
      occasions: "id",
      activities: "id, date, status",
      settings: "id",
    },
  },

  nav: [{
    label: "العائلة والعلاقات", icon: "users", path: "/family", order: 16, sidebar: false,
    keywords: ["عائلة", "أسرة", "أهل", "أصدقاء", "علاقات", "صلة الرحم", "زيارة", "مناسبة", "عيد ميلاد", "ذكرى"],
    children: FAMILY_TABS.map((t) => ({ id: t.value, label: t.label, path: t.value === "overview" ? "/family" : `/family?tab=${t.value}` })),
  }],
  routes: [{ path: "/family", component: FamilyPage }],

  /* dates live here; the calendar and Today show them by reference */
  agenda: (ctx) => {
    const service = createFamilyService(ctx);
    return {
      items: async (from, to) => {
        const [occ, acts] = await Promise.all([service.listOccasions(), service.listActivities()]);
        return [
          ...occ.flatMap((o) => occurrencesBetween(o, from, to).map((day) => ({ key: `occasion:${o.id}:${day}`, date: day, title: occasionTitle(o, day), icon: o.kind === "birthday" ? "cake" : "occasion", path: "/family?tab=occasions", ref: { type: OCCASION_ENTITY, id: o.id } }))),
          ...acts.filter((a) => a.date && a.date >= from && a.date <= to && a.status !== "cancelled" && a.status !== "idea").map((a) => ({
            key: `family-activity:${a.id}`, date: a.date!, ...(a.start !== null ? { start: a.start, end: a.end ?? a.start + 60 } : {}), title: a.title, icon: "users", path: "/family?tab=activities", done: a.status === "done", ref: { type: ACTIVITY_ENTITY, id: a.id },
          })),
        ];
      },
    };
  },

  reminders: (ctx) => {
    const service = createFamilyService(ctx);
    return {
      groups: [{ id: "occasions", label: "المناسبات", description: "قبل المناسبة بالأيام التي تحددها لكل مناسبة (صباحاً)", icon: "occasion", defaultLead: 0 }],
      items: async (date) => occasionReminders(await service.listOccasions(), date).map(({ occasion: o, day, before }) => ({
        key: `occasion:${o.id}:${day}:${before}`, date, at: 9 * 60, group: "occasions",
        text: before === 0 ? `اليوم: ${occasionTitle(o, day)}` : `بعد ${before === 1 ? "يوم" : before === 2 ? "يومين" : `${before} أيام`}: ${occasionTitle(o, day)} (${formatDay(day)})`,
        label: o.title, path: "/family?tab=occasions",
      })),
    };
  },

  areaItems: (ctx) => {
    const service = createFamilyService(ctx);
    return {
      items: async () => {
        const s = await service.getSettings();
        if (!s.areaId) return [];
        const today = localDate();
        const [occ, acts] = await Promise.all([service.listOccasions(), service.listActivities()]);
        const next = upcomingOccasions(occ, today, 30);
        const planned = activityLists(acts, today).upcoming;
        return [
          { areaId: s.areaId, type: "page", id: "family", title: "العائلة والعلاقات", icon: "users", path: "/family", subtitle: `${next.length} مناسبة خلال 30 يوماً · ${planned.length} نشاط مخطط`, status: "active" },
          ...planned.slice(0, 5).map((a) => ({ areaId: s.areaId!, type: ACTIVITY_ENTITY, id: a.id, title: a.title, icon: "users", path: "/family?tab=activities", subtitle: ACTIVITY_KIND_LABEL[a.kind], status: "active", date: a.date! })),
        ];
      },
    };
  },

  entities: (ctx) => {
    const service = createFamilyService(ctx);
    // privacy: the subtitle shows the relation only, never contact details or notes
    const personInfo = (p: Person) => ({ type: PERSON_ENTITY, id: p.id, title: p.name, icon: "user", path: `/family?tab=people&person=${p.id}`, subtitle: p.relation || "شخص" });
    const activityInfo = (a: Activity) => ({ type: ACTIVITY_ENTITY, id: a.id, title: a.title, icon: "users", path: "/family?tab=activities", subtitle: `${ACTIVITY_KIND_LABEL[a.kind]} · ${ACTIVITY_STATUS_LABEL[a.status]}`, done: a.status === "done" });
    const occasionInfo = (o: Occasion) => ({ type: OCCASION_ENTITY, id: o.id, title: o.title, icon: o.kind === "birthday" ? "cake" : "occasion", path: "/family?tab=occasions", subtitle: OCCASION_KIND_LABEL[o.kind] });
    return [
      { type: PERSON_ENTITY, label: "شخص", plural: "العائلة والمعارف", icon: "user",
        get: async (id) => { const p = await service.people.get(id); return p && !p.deletedAt ? personInfo(p) : undefined; },
        search: async (q, limit) => (await service.listPeople()).filter((p) => matchesSearch(`${p.name} ${p.relation}`, q)).slice(0, limit).map(personInfo) },
      { type: ACTIVITY_ENTITY, label: "نشاط مشترك", plural: "الأنشطة المشتركة", icon: "users",
        get: async (id) => { const a = await service.activities.get(id); return a && !a.deletedAt ? activityInfo(a) : undefined; },
        search: async (q, limit) => (await service.listActivities()).filter((a) => matchesSearch(`${a.title} ${a.place}`, q)).slice(0, limit).map(activityInfo) },
      { type: OCCASION_ENTITY, label: "مناسبة", plural: "المناسبات", icon: "occasion",
        get: async (id) => { const o = await service.occasions.get(id); return o && !o.deletedAt ? occasionInfo(o) : undefined; },
        search: async (q, limit) => (await service.listOccasions()).filter((o) => matchesSearch(o.title, q)).slice(0, limit).map(occasionInfo) },
    ];
  },

  aiTools: (ctx) => {
    const service = createFamilyService(ctx);
    return [
      {
        name: "family_overview",
        // privacy: titles, dates and first names of what is planned — no phone, email or personal notes
        description: "العائلة والعلاقات: المناسبات القادمة (30 يوماً) والأنشطة المخططة. لا يتضمن أرقام الهواتف ولا البريد ولا الملاحظات الشخصية",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const today = localDate();
          const [occ, acts, people] = await Promise.all([service.listOccasions(), service.listActivities(), service.listPeople()]);
          const name = (id: string) => people.find((p) => p.id === id)?.name;
          const l = activityLists(acts, today);
          return {
            occasions: upcomingOccasions(occ, today, 30).map(({ o, day, inDays }) => ({ title: occasionTitle(o, day), kind: OCCASION_KIND_LABEL[o.kind], date: day, inDays })),
            activities: l.upcoming.map((a) => ({ title: a.title, kind: ACTIVITY_KIND_LABEL[a.kind], date: a.date, with: a.personIds.map(name).filter(Boolean) })),
            ideas: l.ideas.map((a) => a.title),
            until: addDays(today, 30),
          };
        },
      },
    ];
  },
});
