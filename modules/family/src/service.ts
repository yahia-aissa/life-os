import { addDays, AREA_ENTITY, AREA_LINK, daysBetween, type AreaItem, type ModuleContext } from "@life-os/kernel";
import { FAMILY_AREA, PERSON_ENTITY, type Activity, type ActivityKind, type ActivityStatus, type FamilySettings, type Group, type Occasion, type OccasionKind, type Person } from "./types";

/** A real calendar day "YYYY-MM-DD". */
export const isDay = (d: unknown): d is string => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
};
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pad = (n: number) => String(n).padStart(2, "0");
export const DEFAULT_SETTINGS: Omit<FamilySettings, "id"> = { areaId: FAMILY_AREA };
const KINDS: OccasionKind[] = ["birthday", "anniversary", "religious", "social", "other"];
const ACT_KINDS: ActivityKind[] = ["visit", "meeting", "outing", "family", "other"];
const ACT_STATUS: ActivityStatus[] = ["idea", "planned", "done", "cancelled"];

/* ------------------------------- occasions ------------------------------- */
/** The occasion's day in a given year (29 Feb → 28 Feb when the year has none). */
export function dayInYear(o: Pick<Occasion, "date">, year: number): string {
  const [, m, d] = o.date.split("-").map(Number) as [number, number, number];
  const day = m === 2 && d === 29 && !isLeap(year) ? 28 : d;
  return `${year}-${pad(m)}-${pad(day)}`;
}

/** Next day it falls on, from `from` (inclusive); null when a one-time occasion has passed. */
export function nextOccurrence(o: Pick<Occasion, "date" | "yearly">, from: string): string | null {
  if (!o.yearly) return o.date >= from ? o.date : null;
  if (o.date >= from) return o.date;
  const y = Number(from.slice(0, 4));
  const thisYear = dayInYear(o, y);
  return thisYear >= from ? thisYear : dayInYear(o, y + 1);
}

/** Every day it falls on between two days (inclusive). */
export function occurrencesBetween(o: Pick<Occasion, "date" | "yearly">, from: string, to: string): string[] {
  if (!o.yearly) return o.date >= from && o.date <= to ? [o.date] : [];
  const out: string[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) {
    const d = dayInYear(o, y);
    if (d >= o.date && d >= from && d <= to) out.push(d);
  }
  return out;
}

/** Which time it is (2nd anniversary, 30th birthday…) on a given occurrence; null for the first or one-time. */
export const yearsOn = (o: Pick<Occasion, "date" | "yearly">, day: string) => (o.yearly ? Number(day.slice(0, 4)) - Number(o.date.slice(0, 4)) : null);

/** Occasions in the next `days` days (today included), soonest first. */
export function upcomingOccasions(list: Occasion[], today: string, days = 30) {
  const end = addDays(today, days);
  return list.map((o) => ({ o, day: nextOccurrence(o, today) }))
    .filter((x): x is { o: Occasion; day: string } => !!x.day && x.day <= end)
    .map((x) => ({ ...x, inDays: daysBetween(today, x.day), years: yearsOn(x.o, x.day) }))
    .sort((a, b) => a.day.localeCompare(b.day) || a.o.title.localeCompare(b.o.title, "ar"));
}

/** Reminders due on `date`: each occasion falling `remindDays` later (0 = on the day). */
export function occasionReminders(list: Occasion[], date: string) {
  const out: { occasion: Occasion; day: string; before: number }[] = [];
  for (const o of list) {
    if (o.remindDays === null || o.remindDays < 0) continue;
    const day = addDays(date, o.remindDays);
    if (occurrencesBetween(o, day, day).length) out.push({ occasion: o, day, before: o.remindDays });
  }
  return out;
}

/* ------------------------------- activities ------------------------------ */
/** Planned activities from today on (soonest first), and ideas not yet scheduled. */
export function activityLists(list: Activity[], today: string) {
  return {
    upcoming: list.filter((a) => a.status === "planned" && a.date && a.date >= today).sort((a, b) => a.date!.localeCompare(b.date!) || (a.start ?? 0) - (b.start ?? 0)),
    overdue: list.filter((a) => a.status === "planned" && a.date && a.date < today).sort((a, b) => b.date!.localeCompare(a.date!)),
    ideas: list.filter((a) => a.status === "idea"),
    past: list.filter((a) => a.status === "done" || a.status === "cancelled").sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "")),
  };
}

/* -------------------------------- service -------------------------------- */
export function createFamilyService(ctx: ModuleContext) {
  const groups = ctx.repository<Group>("groups", "family-group");
  const people = ctx.repository<Person>("people", PERSON_ENTITY);
  const occasions = ctx.repository<Occasion>("occasions", "occasion");
  const activities = ctx.repository<Activity>("activities", "family-activity");
  const settings = ctx.table<FamilySettings>("settings");

  const cleanIds = async (ids: string[] | undefined) => {
    const unique = [...new Set(ids ?? [])];
    const rows = await Promise.all(unique.map((id) => people.get(id)));
    return unique.filter((_, i) => rows[i] && !rows[i]!.deletedAt);
  };

  const service = {
    groups, people, occasions, activities,

    /* -------------------------------- groups ------------------------------- */
    listGroups: async () => (await groups.list()).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ar")),
    async saveGroup(input: { id?: string; name: string }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم المجموعة");
      if ((await groups.list((g) => g.name === name && g.id !== input.id)).length) throw new Error("هذه المجموعة موجودة");
      return input.id ? groups.update(input.id, { name }) : groups.create({ name, order: (await groups.list()).length });
    },
    /** Removes a group; its people stay (only the membership goes). */
    async removeGroup(id: string) {
      for (const p of await people.list((x) => x.groupIds.includes(id))) await people.update(p.id, { groupIds: p.groupIds.filter((g) => g !== id) });
      await groups.remove(id);
    },

    /* -------------------------------- people ------------------------------- */
    listPeople: async () => (await people.list()).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    async savePerson(input: { id?: string; name: string; relation?: string; groupIds?: string[]; phone?: string; email?: string; note?: string }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب الاسم");
      const email = (input.email ?? "").trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("البريد الإلكتروني غير صالح");
      const known = new Set((await groups.list()).map((g) => g.id));
      const data = { name, relation: (input.relation ?? "").trim(), groupIds: [...new Set(input.groupIds ?? [])].filter((g) => known.has(g)), phone: (input.phone ?? "").trim(), email, note: (input.note ?? "").trim() };
      return input.id ? people.update(input.id, data) : people.create(data);
    },
    /** Removes the person; occasions and activities keep their other people. */
    async removePerson(id: string) {
      for (const o of await occasions.list((x) => x.personIds.includes(id))) await occasions.update(o.id, { personIds: o.personIds.filter((p) => p !== id) });
      for (const a of await activities.list((x) => x.personIds.includes(id))) await activities.update(a.id, { personIds: a.personIds.filter((p) => p !== id) });
      await people.remove(id);
    },

    /* ------------------------------- occasions ------------------------------ */
    listOccasions: async () => occasions.list(),
    async saveOccasion(input: { id?: string; title: string; kind: OccasionKind; date: string; yearly?: boolean; personIds?: string[]; remindDays?: number | null; note?: string }) {
      if (!KINDS.includes(input.kind)) throw new Error("نوع مناسبة غير صالح");
      if (!isDay(input.date)) throw new Error("التاريخ غير صالح");
      const personIds = await cleanIds(input.personIds);
      let title = input.title.trim();
      if (!title && input.kind === "birthday" && personIds.length) title = `ميلاد ${(await people.get(personIds[0]!))!.name}`;
      if (!title) throw new Error("اكتب عنوان المناسبة");
      const remindDays = input.remindDays ?? null;
      if (remindDays !== null && (!Number.isInteger(remindDays) || remindDays < 0 || remindDays > 60)) throw new Error("التذكير بين 0 و60 يوماً قبل المناسبة");
      const data = { title, kind: input.kind, date: input.date, yearly: input.yearly ?? (input.kind === "birthday" || input.kind === "anniversary"), personIds, remindDays, note: (input.note ?? "").trim() };
      return input.id ? occasions.update(input.id, data) : occasions.create(data);
    },
    removeOccasion: (id: string) => occasions.remove(id),

    /* ------------------------------- activities ----------------------------- */
    listActivities: async () => activities.list(),
    async saveActivity(input: { id?: string; title: string; kind: ActivityKind; status?: ActivityStatus; date?: string | null; start?: number | null; end?: number | null; place?: string; personIds?: string[]; note?: string }) {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب عنوان النشاط");
      if (!ACT_KINDS.includes(input.kind)) throw new Error("نوع نشاط غير صالح");
      const date = input.date || null;
      if (date && !isDay(date)) throw new Error("التاريخ غير صالح");
      const start = date ? input.start ?? null : null;
      const end = start !== null ? input.end ?? null : null;
      if (start !== null && (start < 0 || start > 1439)) throw new Error("الوقت غير صالح");
      if (end !== null && (end <= start! || end > 1440)) throw new Error("وقت النهاية بعد البداية");
      let status = input.status ?? (date ? "planned" : "idea");
      if (!ACT_STATUS.includes(status)) throw new Error("حالة غير صالحة");
      if (status === "planned" && !date) status = "idea";
      if (status === "idea" && date) status = "planned";
      const data = { title, kind: input.kind, status, date, start, end, place: (input.place ?? "").trim(), personIds: await cleanIds(input.personIds), note: (input.note ?? "").trim() };
      return input.id ? activities.update(input.id, data) : activities.create(data);
    },
    async setActivityStatus(id: string, status: ActivityStatus) {
      const a = await activities.get(id);
      if (!a || a.deletedAt) throw new Error("النشاط غير موجود");
      if (status === "planned" && !a.date) throw new Error("حدد تاريخاً أولاً");
      const row = await activities.update(id, { status });
      if (status === "done") await ctx.events.emit("family.activity.completed", { activityId: id, title: a.title, date: a.date });
      return row;
    },
    removeActivity: (id: string) => activities.remove(id),

    /* ---------------------------- responsibilities --------------------------- */
    /**
     * A family responsibility is a task in «المهام» (the one tasks system),
     * linked to the family's life area and, optionally, to a person.
     */
    async addResponsibility(input: { title: string; dueDate?: string | null; personId?: string | null }) {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب المسؤولية");
      if (input.dueDate && !isDay(input.dueDate)) throw new Error("التاريخ غير صالح");
      const s = await service.getSettings();
      if (!s.areaId) throw new Error("اختر مجال الحياة من الإعدادات أولاً");
      const task = await ctx.runTool<{ id: string }>("planning_create_task", { title, dueDate: input.dueDate || null });
      await ctx.links.link({ type: "task", id: task.id }, { type: AREA_ENTITY, id: s.areaId }, AREA_LINK);
      if (input.personId) await ctx.links.link({ type: "task", id: task.id }, { type: PERSON_ENTITY, id: input.personId }, "about");
      return task;
    },
    /** What belongs to the family area, from every module (goals, projects, tasks…), by reference. */
    async areaItems(): Promise<AreaItem[]> {
      const s = await service.getSettings();
      if (!s.areaId) return [];
      return (await ctx.areaItems()).filter((i) => i.areaId === s.areaId);
    },

    /* ------------------------------- settings ------------------------------- */
    async getSettings(): Promise<FamilySettings> {
      return { id: "settings", ...DEFAULT_SETTINGS, ...((await settings.get("settings")) ?? {}) };
    },
    saveSettings: (patch: Partial<Omit<FamilySettings, "id">>) => service.getSettings().then((s) => settings.put({ ...s, ...patch })),
  };
  return service;
}
