import { addDays, AREA_COLORS, localDate, nowIso, type ModuleContext, type Reminder } from "@life-os/kernel";
import { ALGERIAN_CITIES, PRAYER_LABEL, prayerTimes } from "./prayer";
import {
  DAY,
  entryMinutes,
  expand,
  findConflicts,
  isRunning,
  layoutDay,
  normalizeEvent,
  occurrenceIndex,
  occursOn,
  parseTime,
  planTemplate,
  programDays,
  toTimeInput,
  type Conflict,
} from "./schedule";
import {
  EVENT_ENTITY,
  NO_REPEAT,
  TEMPLATE_ENTITY,
  type BlockStatus,
  type CalendarEvent,
  type CalendarSettings,
  type Category,
  type EventException,
  type Occurrence,
  type Recurrence,
  type Ref,
  type ScheduledTemplateDraft,
  type ScheduleTemplate,
  type SeasonalProgram,
  type PrayerAnchor,
  type TemplateBlock,
  type TimeEntry,
  type WeekPlan,
} from "./types";
import { resolveBlock } from "./weekly";

export { layoutDay, parseTime, toTimeInput };

export const SETTINGS_ID = "settings";
export const DEFAULT_SETTINGS: Omit<CalendarSettings, "id" | "createdAt" | "updatedAt" | "deletedAt"> = {
  cityId: "algiers",
  showPrayers: true,
  dayStart: 6 * 60,
  dayEnd: 23 * 60,
  weekStart: 6,
  sleep: null,
  capacity: [8, 8, 8, 8, 8, 6, 8].map((h) => h * 60),
  bufferMinutes: 0,
  overloadAlerts: true,
  defaultTemplateId: null,
  planningReminder: null,
};

export type EventInput = {
  id?: string;
  title: string;
  date: string;
  start: number | null;
  end: number | null;
} & Partial<Pick<CalendarEvent, "kind" | "notes" | "rule" | "category" | "flex" | "ref" | "areaId" | "buffer" | "allowOverlap" | "source" | "sourceKey" | "programId">> & {
  /** first version shape, still accepted */
  repeat?: CalendarEvent["repeat"];
  until?: string | null;
};

/** How far an edit of a repeating activity reaches. */
export type Scope = "this" | "following" | "all";

const isDay = (d: unknown): d is string => {
  if (typeof d !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, day] = d.split("-").map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1, day));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === day;
};
const cleanRule = (r: Partial<Recurrence> | undefined): Recurrence => {
  const rule = { ...NO_REPEAT, ...(r ?? {}) };
  return {
    freq: rule.freq,
    interval: Math.max(1, Math.min(365, Math.floor(Number(rule.interval) || 1))),
    days: [...new Set((rule.days ?? []).filter((d) => d >= 0 && d <= 6))].sort(),
    until: isDay(rule.until) ? rule.until : null,
    count: rule.count && rule.count > 0 ? Math.floor(rule.count) : null,
  };
};

/** A local day + minutes → ISO instant (handles minutes past midnight). */
export function instant(date: string, minutes: number): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  return new Date(y, m - 1, d, 0, minutes, 0, 0).toISOString();
}

export class TimerConflictError extends Error {
  constructor(public readonly running: TimeEntry) {
    super(`مؤقت آخر يعمل: ${running.title}`);
  }
}

export function createCalendarService(ctx: ModuleContext) {
  const events = ctx.repository<CalendarEvent>("events", EVENT_ENTITY);
  const exceptions = ctx.repository<EventException>("exceptions", "event-exception");
  const templates = ctx.repository<ScheduleTemplate>("templates", TEMPLATE_ENTITY);
  const programs = ctx.repository<SeasonalProgram>("programs", "seasonal-program");
  const weeks = ctx.repository<WeekPlan>("weeks", "week-plan");
  const entries = ctx.repository<TimeEntry>("entries", "time-entry");
  const settings = ctx.table<CalendarSettings>("settings");

  const listEvents = async () => (await events.list()).map((e) => normalizeEvent(e));
  const mustEvent = async (id: string) => {
    const e = await events.get(id);
    if (!e || e.deletedAt) throw new Error("النشاط غير موجود");
    return normalizeEvent(e);
  };
  const exceptionOf = async (eventId: string, date: string) => (await exceptions.list((x) => x.eventId === eventId && x.date === date))[0];

  async function upsertException(eventId: string, date: string, patch: Partial<Omit<EventException, "id" | "eventId" | "date" | "createdAt" | "updatedAt" | "deletedAt">>) {
    const existing = await exceptionOf(eventId, date);
    if (existing) return exceptions.update(existing.id, patch);
    return exceptions.create({ eventId, date, cancelled: false, patch: null, status: null, doneRefs: [], ...patch });
  }

  function validateTimes(start: number | null, end: number | null) {
    if (start === null) return { start: null, end: null };
    if (!Number.isFinite(start) || start < 0 || start >= DAY) throw new Error("وقت البداية غير صالح");
    let e = end ?? start + 60;
    // "23:00 → 01:00" means the next day
    if (e <= start) e += DAY;
    if (e - start < 5) e = start + 5;
    if (e - start > DAY) throw new Error("المدة أطول من يوم كامل");
    return { start, end: e };
  }

  const service = {
    events, exceptions, templates, programs, weeks, entries,
    listEvents,

    /** Everything needed to draw [from, to]. */
    async load(from: string, to: string) {
      const [evs, exs] = await Promise.all([listEvents(), exceptions.list()]);
      return { events: evs, exceptions: exs, occ: expand(evs, exs, from, to) };
    },

    /* ------------------------------- events ------------------------------- */
    async save(input: EventInput) {
      if (!isDay(input.date)) throw new Error("التاريخ غير صالح");
      const kind = input.kind ?? "event";
      const legacy = input.repeat;
      const rule = cleanRule(
        input.rule ?? (legacy?.type === "daily" ? { freq: "daily", until: input.until ?? null } : legacy?.type === "weekly" ? { freq: "weekly", days: legacy.days, until: input.until ?? null } : { until: input.until ?? null }),
      );
      if (rule.until && rule.until < input.date) throw new Error("تاريخ انتهاء التكرار قبل البداية");
      const times = validateTimes(input.start, input.end);
      const existing = input.id ? await mustEvent(input.id) : undefined;
      const data = {
        title: input.title.trim() || "بدون عنوان",
        date: input.date,
        ...times,
        kind,
        notes: input.notes ?? existing?.notes ?? "",
        rule,
        category: input.category ?? existing?.category ?? (kind === "event" ? "appointment" : "focus"),
        flex: input.flex ?? existing?.flex ?? (kind === "event" ? "fixed" : "flexible"),
        ref: input.ref !== undefined ? input.ref : existing?.ref ?? null,
        areaId: input.areaId !== undefined ? input.areaId : existing?.areaId ?? null,
        buffer: Math.max(0, Math.round(input.buffer ?? existing?.buffer ?? 0)),
        allowOverlap: input.allowOverlap ?? existing?.allowOverlap ?? false,
        source: input.source ?? existing?.source ?? { kind: "local" as const },
        sourceKey: input.sourceKey !== undefined ? input.sourceKey : existing?.sourceKey ?? null,
        programId: input.programId !== undefined ? input.programId : existing?.programId ?? null,
      } satisfies Omit<CalendarEvent, "id" | "createdAt" | "updatedAt" | "deletedAt" | "repeat" | "until">;
      const row = existing ? await events.update(existing.id, data) : await events.create(data);
      await ctx.events.emit("calendar.event.saved", { eventId: row.id, title: row.title, date: row.date });
      return normalizeEvent(row);
    },

    /** Deletes a whole series (soft). Time entries and reviews keep their own records. */
    remove: (id: string) => events.remove(id),
    restore: (id: string) => events.restore(id),

    /**
     * Changes one occurrence, it and the following ones, or the whole series.
     * Occurrences already marked done keep the times they had (their exception
     * froze them), so editing the series never rewrites history.
     */
    async editOccurrence(o: Pick<Occurrence, "origin"> & { eventId: string }, patch: Partial<Pick<CalendarEvent, "date" | "start" | "end" | "title" | "notes">> & Partial<Pick<CalendarEvent, "category" | "flex" | "ref" | "areaId" | "buffer" | "allowOverlap" | "rule" | "kind">>, scope: Scope) {
      const e = await mustEvent(o.eventId);
      const times = patch.start !== undefined || patch.end !== undefined ? validateTimes(patch.start ?? e.start, patch.end ?? e.end) : {};
      const repeating = e.rule.freq !== "none";
      if (!repeating || scope === "all" || (scope === "following" && o.origin === e.date)) {
        // a one-off, or the whole series: change the series itself
        const moveDays = patch.date && !repeating ? { date: patch.date } : patch.date && repeating && o.origin === e.date ? { date: patch.date } : {};
        return service.save({ ...e, ...patch, ...times, ...moveDays, id: e.id });
      }
      if (scope === "this") {
        const ex = await exceptionOf(e.id, o.origin);
        const own = { date: patch.date, start: (times as { start?: number | null }).start, end: (times as { end?: number | null }).end, title: patch.title, notes: patch.notes };
        const clean = Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined));
        await upsertException(e.id, o.origin, { patch: { ...(ex?.patch ?? {}), ...clean } });
        return e;
      }
      // "this and following": end the series the day before, start a new one from this occurrence
      const index = occurrenceIndex(e.rule, e.date, o.origin);
      await events.update(e.id, { rule: { ...e.rule, until: addDays(o.origin, -1), count: e.rule.count ? index : null } });
      const next = await service.save({
        ...e,
        ...patch,
        ...times,
        id: undefined,
        date: patch.date ?? o.origin,
        rule: { ...e.rule, ...(patch.rule ?? {}), count: e.rule.count ? e.rule.count - index : null },
        sourceKey: null,
      });
      // exceptions from that day on follow the new series
      for (const x of await exceptions.list((x) => x.eventId === e.id && x.date >= o.origin)) await exceptions.update(x.id, { eventId: next.id });
      return next;
    },

    /** Cancels one occurrence; the series and its rule stay. */
    cancelOccurrence: (o: Pick<Occurrence, "origin"> & { eventId: string }) => upsertException(o.eventId, o.origin, { cancelled: true }),
    restoreOccurrence: (o: Pick<Occurrence, "origin"> & { eventId: string }) => upsertException(o.eventId, o.origin, { cancelled: false }),

    /**
     * Marks how a block went. A done block keeps its times even if the series
     * changes later. Never completes the linked task: `doneRefs` only records
     * what the person says they did.
     */
    async setStatus(o: Pick<Occurrence, "origin" | "date" | "start" | "end"> & { eventId: string }, status: BlockStatus, doneRefs?: Ref[]) {
      const ex = await exceptionOf(o.eventId, o.origin);
      const freeze = status === "planned" ? {} : { patch: { ...(ex?.patch ?? {}), date: o.date, start: o.start, end: o.end } };
      return upsertException(o.eventId, o.origin, { status, ...(doneRefs ? { doneRefs } : {}), ...freeze });
    },

    /**
     * Moves an unfinished occurrence to another day/time and marks the original
     * "moved" (one-offs are simply moved). The task's due date is not touched.
     */
    async reschedule(o: Occurrence, date: string, start: number | null, end: number | null) {
      if (o.event.rule.freq === "none") return service.save({ ...o.event, id: o.event.id, date, start, end });
      await upsertException(o.event.id, o.origin, { status: "moved", cancelled: false });
      return service.save({ ...o.event, id: undefined, date, start, end, rule: NO_REPEAT, sourceKey: null, title: o.title });
    },

    /** Time reserved for an existing item (task, project, habit…): a reference, never a copy. */
    schedule(ref: Ref, title: string, date: string, start: number, end: number, extra: Partial<EventInput> = {}) {
      const category: Category = ({ task: "task", project: "project", goal: "focus", habit: "habit", routine: "routine", "learning-resource": "learning", skill: "learning", area: "personal" } as Record<string, Category>)[ref.type] ?? "focus";
      return service.save({ title, date, start, end, kind: "block", category, flex: "flexible", ref, ...extra });
    },

    /** Blocks scheduled for an item (a task may have several). */
    async blocksFor(ref: Ref) {
      return (await listEvents()).filter((e) => e.ref?.type === ref.type && e.ref.id === ref.id);
    },

    conflictsFor(occ: Occurrence[], c: Parameters<typeof findConflicts>[1], s: CalendarSettings, dueDate?: string | null): Conflict[] {
      const wd = new Date(`${c.date}T12:00:00`).getDay();
      return findConflicts(occ, c, { buffer: s.bufferMinutes, capacity: s.overloadAlerts ? s.capacity[wd] : undefined, dueDate, sleep: s.sleep });
    },

    /* ------------------------------ templates ------------------------------ */
    listTemplates: async (includeArchived = false) => (await templates.list()).filter((t) => includeArchived || !t.archivedAt).sort((a, b) => a.name.localeCompare(b.name, "ar")),

    async saveTemplate(input: { id?: string; name: string; description?: string; blocks: (Omit<TemplateBlock, "id"> & { id?: string })[] }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم القالب");
      const city = cityOf(await service.getSettings());
      const blocks = input.blocks.map((b) => {
        // a colour from the shared palette, and prayer ties (ADR-0024): stored times are today's values
        const color = b.color && AREA_COLORS[b.color] ? b.color : null;
        const anchor = cleanAnchor(b.anchor);
        const r = anchor ? resolveBlock({ ...b, anchor }, localDate(), city) : { start: b.start, end: b.end };
        const t = validateTimes(r.start, r.end);
        if (t.start === null) throw new Error("كل نشاط في القالب يحتاج وقتاً");
        return { ...b, id: b.id ?? crypto.randomUUID(), start: t.start, end: t.end!, title: b.title.trim() || "نشاط", notes: b.notes ?? "", ref: b.ref ?? null, areaId: b.areaId ?? null, color, anchor };
      });
      const data = { name, description: (input.description ?? "").trim(), blocks, archivedAt: null };
      return input.id ? templates.update(input.id, { name: data.name, description: data.description, blocks }) : templates.create(data);
    },
    async copyTemplate(id: string) {
      const t = await templates.get(id);
      if (!t) throw new Error("القالب غير موجود");
      return templates.create({ name: `${t.name} (نسخة)`, description: t.description, blocks: t.blocks.map((b) => ({ ...b, id: crypto.randomUUID() })), archivedAt: null });
    },
    archiveTemplate: (id: string, archived = true) => templates.update(id, { archivedAt: archived ? nowIso() : null }),
    removeTemplate: (id: string) => templates.remove(id),

    /** A template from what is on the calendar in some days (e.g. "save this week as a template"). */
    async templateFromDays(name: string, days: string[]) {
      const { occ } = await service.load(days[0]!, days.at(-1)!);
      const blocks = occ
        .filter((o) => o.start !== null && !o.continued && o.status !== "skipped" && o.status !== "moved" && days.includes(o.date))
        .map((o) => ({ weekday: new Date(`${o.date}T12:00:00`).getDay(), start: o.start!, end: o.end!, title: o.title, kind: o.event.kind, category: o.event.category, flex: o.event.flex, ref: o.event.ref, areaId: o.event.areaId, notes: o.event.notes }));
      return service.saveTemplate({ name, blocks });
    },

    /** Keys of every block ever generated (deleted ones too: re-applying never brings back what the person removed). */
    async generatedKeys() {
      return new Set((await events.table.toArray()).map((e) => (e as CalendarEvent).sourceKey).filter((k): k is string => !!k));
    },

    /** What applying would add, and what it would collide with. Nothing is written. */
    async previewTemplate(templateId: string, days: string[], skip: string[] = []) {
      const t = await templates.get(templateId);
      if (!t || t.deletedAt) throw new Error("القالب غير موجود");
      const s = await service.getSettings();
      // prayer-tied activities take each day's own prayer times (ADR-0024)
      const city = cityOf(s);
      const drafts = planTemplate(t, days, await service.generatedKeys(), new Set(skip)).map((d) => ({ ...d, block: { ...d.block, ...resolveBlock(d.block, d.date, city) } }));
      const { occ } = await service.load(days[0]!, days.at(-1)!);
      const conflicts = new Map<string, Conflict[]>();
      for (const d of drafts) {
        const c = findConflicts(occ, { date: d.date, start: d.block.start, end: d.block.end, flex: d.block.flex }, { buffer: s.bufferMinutes }).filter((x) => x.kind === "fixed" || x.kind === "overlap");
        if (c.length) conflicts.set(d.key, c);
      }
      // what the template would produce on these days without the de-duplication, minus what it will add
      const possible = planTemplate(t, days, new Set(), new Set(skip)).length;
      return { template: t, drafts, conflicts, skippedExisting: possible - drafts.length };
    },

    /**
     * Writes the blocks as ordinary one-off events (the applied week is its own
     * data: editing a week never changes the template, editing the template
     * never changes applied weeks). Drafts listed in `exclude` are left out.
     */
    async applyTemplate(templateId: string, days: string[], opts: { skip?: string[]; exclude?: string[]; programId?: string | null } = {}) {
      const { drafts } = await service.previewTemplate(templateId, days, opts.skip);
      const exclude = new Set(opts.exclude ?? []);
      const created: CalendarEvent[] = [];
      for (const d of drafts as ScheduledTemplateDraft[]) {
        if (exclude.has(d.key)) continue;
        const b = d.block;
        created.push(await service.save({
          title: b.title, date: d.date, start: b.start, end: b.end, kind: b.kind, category: b.category, flex: b.flex, ref: b.ref, areaId: b.areaId, notes: b.notes,
          source: { kind: opts.programId ? "program" : "template" }, sourceKey: d.key, programId: opts.programId ?? null,
        }));
      }
      return created;
    },

    /* ------------------------------- programs ------------------------------ */
    listPrograms: async (includeArchived = false) => (await programs.list()).filter((p) => includeArchived || !p.archivedAt).sort((a, b) => a.start.localeCompare(b.start)),

    async saveProgram(input: Partial<Omit<SeasonalProgram, "id" | "createdAt" | "updatedAt" | "deletedAt">> & { id?: string; name: string; start: string; end: string }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم البرنامج");
      if (!isDay(input.start) || !isDay(input.end) || input.start > input.end) throw new Error("حدد تاريخي بداية ونهاية صحيحين");
      const data = {
        name,
        periodId: input.periodId ?? null,
        start: input.start,
        end: input.end,
        templateId: input.templateId ?? null,
        priorities: (input.priorities ?? []).map((p) => p.trim()).filter(Boolean),
        exceptions: (input.exceptions ?? []).filter((x) => isDay(x.date)),
        rank: input.rank ?? 0,
        returnTemplateId: input.returnTemplateId ?? null,
        notes: input.notes ?? "",
        archivedAt: input.archivedAt ?? null,
      };
      return input.id ? programs.update(input.id, data) : programs.create(data);
    },
    archiveProgram: (id: string, archived = true) => programs.update(id, { archivedAt: archived ? nowIso() : null }),
    removeProgram: (id: string) => programs.remove(id),

    /** The days a program governs (its dates minus exceptions and days of higher-ranked overlapping programs). */
    async programDays(id: string, from?: string, to?: string) {
      const all = await service.listPrograms();
      const p = all.find((x) => x.id === id);
      if (!p) throw new Error("البرنامج غير موجود");
      return programDays(p, all, from, to);
    },
    async previewProgram(id: string, from?: string, to?: string) {
      const p = await programs.get(id);
      if (!p?.templateId) throw new Error("اختر قالباً للبرنامج أولاً");
      const days = await service.programDays(id, from, to);
      if (!days.length) return { program: p, days, drafts: [] as ScheduledTemplateDraft[], conflicts: new Map<string, Conflict[]>(), skippedExisting: 0 };
      return { program: p, days, ...(await service.previewTemplate(p.templateId, days)) };
    },
    async applyProgram(id: string, opts: { from?: string; to?: string; exclude?: string[] } = {}) {
      const p = await programs.get(id);
      if (!p?.templateId) throw new Error("اختر قالباً للبرنامج أولاً");
      const days = await service.programDays(id, opts.from, opts.to);
      return days.length ? service.applyTemplate(p.templateId, days, { programId: id, exclude: opts.exclude }) : [];
    },

    /* -------------------------------- weeks -------------------------------- */
    getWeek: async (week: string) => (await weeks.list((w) => w.week === week))[0],
    async saveWeek(week: string, patch: Partial<Pick<WeekPlan, "priorities" | "notes">>) {
      const existing = await service.getWeek(week);
      const clean = { ...patch, ...(patch.priorities ? { priorities: patch.priorities.map((p) => p.trim()).filter(Boolean) } : {}) };
      return existing ? weeks.update(existing.id, clean) : weeks.create({ week, priorities: [], notes: "", ...clean });
    },

    /* ----------------------------- time tracking ---------------------------- */
    async activeTimer(): Promise<TimeEntry | undefined> {
      return (await entries.list((e) => !e.stopped)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    },

    /** Starts a timer. Another running or paused one is a conflict unless `stopOthers`. */
    async startTimer(input: { title: string; ref?: Ref | null; areaId?: string | null; category?: Category; blockKey?: string | null; notes?: string }, opts: { stopOthers?: boolean; now?: Date } = {}) {
      const active = await service.activeTimer();
      if (active) {
        if (!opts.stopOthers) throw new TimerConflictError(active);
        await service.stopTimer(active.id, opts.now);
      }
      const now = (opts.now ?? new Date()).toISOString();
      const date = localDay(opts.now ?? new Date());
      return entries.create({ title: input.title.trim() || "نشاط", date, segments: [{ start: now, end: null }], ref: input.ref ?? null, areaId: input.areaId ?? null, category: input.category ?? "work", blockKey: input.blockKey ?? null, notes: input.notes ?? "", stopped: false });
    },
    async pauseTimer(id: string, now = new Date()) {
      const e = await entries.get(id);
      if (!e || !isRunning(e)) return e;
      return entries.update(id, { segments: e.segments.map((s, i) => (i === e.segments.length - 1 ? { ...s, end: now.toISOString() } : s)) });
    },
    async resumeTimer(id: string, now = new Date()) {
      const e = await entries.get(id);
      if (!e || e.stopped || isRunning(e)) return e;
      return entries.update(id, { segments: [...e.segments, { start: now.toISOString(), end: null }] });
    },
    async stopTimer(id: string, now = new Date()) {
      const e = await entries.get(id);
      if (!e || e.stopped) return e;
      const segments = e.segments.map((s, i) => (i === e.segments.length - 1 && s.end === null ? { ...s, end: now.toISOString() } : s));
      const row = await entries.update(id, { segments, stopped: true });
      await ctx.events.emit("calendar.time.tracked", { entryId: id, minutes: entryMinutes(row), ref: row.ref });
      return row;
    },
    /** Time entered by hand (a past activity, planned or not). */
    async addEntry(input: { title: string; date: string; start: number; end: number; ref?: Ref | null; areaId?: string | null; category?: Category; blockKey?: string | null; notes?: string }) {
      if (!isDay(input.date)) throw new Error("التاريخ غير صالح");
      const t = validateTimes(input.start, input.end);
      const row = await entries.create({
        title: input.title.trim() || "نشاط", date: input.date, segments: [{ start: instant(input.date, t.start!), end: instant(input.date, t.end!) }],
        ref: input.ref ?? null, areaId: input.areaId ?? null, category: input.category ?? "work", blockKey: input.blockKey ?? null, notes: input.notes ?? "", stopped: true,
      });
      await ctx.events.emit("calendar.time.tracked", { entryId: row.id, minutes: entryMinutes(row), ref: row.ref });
      return row;
    },
    updateEntry: (id: string, patch: Partial<Pick<TimeEntry, "title" | "notes" | "ref" | "areaId" | "category">>) => entries.update(id, patch),
    removeEntry: (id: string) => entries.remove(id),
    listEntries: async (from: string, to: string) => (await entries.list((e) => e.date >= from && e.date <= to)).sort((a, b) => a.segments[0]!.start.localeCompare(b.segments[0]!.start)),

    /* ------------------------------- settings ------------------------------ */
    async getSettings(): Promise<CalendarSettings> {
      const s = await settings.get(SETTINGS_ID);
      return { id: SETTINGS_ID, createdAt: "", updatedAt: "", deletedAt: null, ...DEFAULT_SETTINGS, ...(s ?? {}) } as CalendarSettings;
    },
    async saveSettings(patch: Partial<typeof DEFAULT_SETTINGS>) {
      const now = nowIso();
      const current = await settings.get(SETTINGS_ID);
      await settings.put({ ...(current ?? { id: SETTINGS_ID, createdAt: now, deletedAt: null, ...DEFAULT_SETTINGS }), ...patch, updatedAt: now } as CalendarSettings);
    },
  };
  return service;
}

export type CalendarService = ReturnType<typeof createCalendarService>;

/** Local day of an instant. */
export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const PRAYERS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const;
/** Keeps a well-formed prayer tie (known prayer, offset within ±6 h), else none. */
export function cleanAnchor(a: TemplateBlock["anchor"]): TemplateBlock["anchor"] {
  const one = (x: PrayerAnchor | null | undefined) => (x && (PRAYERS as readonly string[]).includes(x.prayer) && Number.isFinite(x.offset) && Math.abs(x.offset) <= 360 ? { prayer: x.prayer, offset: Math.round(x.offset) } : null);
  const start = one(a?.start), end = one(a?.end);
  return start || end ? { start, end } : null;
}

export function cityOf(settings: Pick<CalendarSettings, "cityId">) {
  return ALGERIAN_CITIES.find((c) => c.id === settings.cityId) ?? ALGERIAN_CITIES[0]!;
}

/** First-version helper kept for callers: occurrences of rows in [from, to]. */
export function occurrences(rows: CalendarEvent[], from: string, to: string, exs: EventException[] = []): Occurrence[] {
  return expand(rows.map((r) => normalizeEvent(r)), exs, from, to);
}

export { occursOn };

/** Prayer, appointment and block-start reminders for one day (pure, for the kernel's reminders). */
export function calendarReminders(date: string, rows: CalendarEvent[], s: Pick<CalendarSettings, "cityId" | "showPrayers" | "planningReminder" | "weekStart">, exs: EventException[] = []): Reminder[] {
  const out: Reminder[] = [];
  if (s.showPrayers) {
    const times = prayerTimes(date, cityOf(s));
    for (const name of ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const) {
      const label = `صلاة ${PRAYER_LABEL[name]}`;
      out.push({ key: `prayer:${name}:${date}`, date, at: times[name], group: "prayer", text: `حان وقت ${label} (${toTimeInput(times[name])})`, label, path: "/calendar" });
    }
  }
  for (const o of occurrences(rows, date, date, exs)) {
    if (o.start === null || o.continued || o.status === "moved" || o.status === "skipped") continue;
    const block = o.event.kind === "block";
    if (block && o.event.flex === "open") continue;
    out.push({
      key: `${block ? "block" : "event"}:${o.event.id}:${o.origin}:${date}`, date, at: o.start, group: block ? "blocks" : "events",
      text: `${block ? "بداية وقت" : "يبدأ الآن"}: ${o.title} (${toTimeInput(o.start)})`, label: o.title, path: "/calendar?tab=planner",
    });
  }
  const pr = s.planningReminder;
  if (pr && new Date(`${date}T12:00:00`).getDay() === pr.weekday) {
    out.push({ key: `plan-week:${date}`, date, at: pr.at, group: "planning", text: "حان وقت التخطيط للأسبوع القادم", label: "تخطيط الأسبوع", path: "/calendar?tab=planner" });
  }
  return out;
}
