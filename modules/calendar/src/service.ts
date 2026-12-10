import { addDays, weekdayOf, type ModuleContext, type NewEntity, type Reminder } from "@life-os/kernel";
import { ALGERIAN_CITIES, PRAYER_LABEL, prayerTimes } from "./prayer";
import type { CalendarEvent, CalendarSettings, Occurrence } from "./types";

export const SETTINGS_ID = "settings";
export const DEFAULT_SETTINGS = { cityId: "algiers", showPrayers: true, dayStart: 6 * 60, dayEnd: 23 * 60 };

export type EventInput = Omit<NewEntity<CalendarEvent>, "notes" | "repeat" | "until" | "kind"> &
  Partial<Pick<CalendarEvent, "notes" | "repeat" | "until" | "kind">>;

export function createCalendarService(ctx: ModuleContext) {
  const events = ctx.repository<CalendarEvent>("events", "event");
  const settings = ctx.table<CalendarSettings>("settings");

  return {
    events,

    async save(input: EventInput & { id?: string }) {
      const data = {
        title: input.title.trim() || "بدون عنوان",
        date: input.date,
        start: input.start,
        end: input.start === null ? null : Math.max(input.end ?? input.start + 60, input.start + 15),
        kind: input.kind ?? "event",
        notes: input.notes ?? "",
        repeat: input.repeat ?? { type: "none" as const },
        until: input.until ?? null,
      };
      const event = input.id ? await events.update(input.id, data) : await events.create(data);
      await ctx.events.emit("calendar.event.saved", { eventId: event.id, title: event.title, date: event.date });
      return event;
    },

    remove: (id: string) => events.remove(id),

    async getSettings(): Promise<CalendarSettings> {
      const s = await settings.get(SETTINGS_ID);
      return s ?? { id: SETTINGS_ID, createdAt: "", updatedAt: "", deletedAt: null, ...DEFAULT_SETTINGS };
    },

    async saveSettings(patch: Partial<typeof DEFAULT_SETTINGS>) {
      const now = new Date().toISOString();
      const current = await settings.get(SETTINGS_ID);
      await settings.put({ ...(current ?? { id: SETTINGS_ID, createdAt: now, deletedAt: null, ...DEFAULT_SETTINGS }), ...patch, updatedAt: now });
    },
  };
}

export type CalendarService = ReturnType<typeof createCalendarService>;

export function cityOf(settings: Pick<CalendarSettings, "cityId">) {
  return ALGERIAN_CITIES.find((c) => c.id === settings.cityId) ?? ALGERIAN_CITIES[0]!;
}

function occursOn(e: CalendarEvent, day: string): boolean {
  if (e.deletedAt || day < e.date || (e.until && day > e.until)) return false;
  switch (e.repeat.type) {
    case "none":
      return day === e.date;
    case "daily":
      return true;
    case "weekly":
      return e.repeat.days.includes(weekdayOf(day));
  }
}

/** Expand (repeating) events into occurrences within [from, to]. */
export function occurrences(events: CalendarEvent[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const e of events) if (occursOn(e, d)) out.push({ event: e, date: d });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.event.start ?? -1) - (b.event.start ?? -1));
}

/**
 * Side-by-side layout for overlapping timed events in one day.
 * Returns lane index and lane count per occurrence.
 */
export function layoutDay(items: Occurrence[]): Map<Occurrence, { lane: number; lanes: number }> {
  const timed = items.filter((o) => o.event.start !== null).sort((a, b) => a.event.start! - b.event.start! || b.event.end! - a.event.end!);
  const result = new Map<Occurrence, { lane: number; lanes: number }>();
  let cluster: Occurrence[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;
  const close = () => {
    for (const o of cluster) result.get(o)!.lanes = laneEnds.length;
    cluster = [];
    laneEnds = [];
  };
  for (const o of timed) {
    if (o.event.start! >= clusterEnd) close();
    let lane = laneEnds.findIndex((end) => end <= o.event.start!);
    if (lane === -1) lane = laneEnds.push(0) - 1;
    laneEnds[lane] = o.event.end!;
    clusterEnd = Math.max(clusterEnd, o.event.end!);
    cluster.push(o);
    result.set(o, { lane, lanes: 1 });
  }
  close();
  return result;
}

export const parseTime = (v: string): number | null => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
export const toTimeInput = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** Prayer and appointment reminders for one day (pure, for the kernel's reminders). */
export function calendarReminders(date: string, events: CalendarEvent[], settings: Pick<CalendarSettings, "cityId" | "showPrayers">): Reminder[] {
  const out: Reminder[] = [];
  if (settings.showPrayers) {
    const times = prayerTimes(date, cityOf(settings));
    for (const name of ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const) {
      const label = `صلاة ${PRAYER_LABEL[name]}`;
      out.push({ key: `prayer:${name}:${date}`, date, at: times[name], group: "prayer", text: `حان وقت ${label} (${toTimeInput(times[name])})`, label, path: "/calendar" });
    }
  }
  for (const o of occurrences(events, date, date)) {
    if (o.event.start === null) continue;
    out.push({ key: `event:${o.event.id}:${date}`, date, at: o.event.start, group: "events", text: `يبدأ الآن: ${o.event.title} (${toTimeInput(o.event.start)})`, label: o.event.title, path: "/calendar" });
  }
  return out;
}
