import type { Reminder } from "./module";

/** The person's reminder settings (kept per device by the app). */
export interface ReminderPrefs {
  enabled: boolean;
  /** by group key ("calendar:prayer"); a group missing here uses its defaults */
  groups: Record<string, { on: boolean; lead: number } | undefined>;
  /** do-not-disturb window in minutes after local midnight (may cross midnight), or none */
  quiet?: { from: number; to: number } | null;
}

/** Is a fire time inside the person's quiet hours? */
export function inQuietHours(prefs: Pick<ReminderPrefs, "quiet">, at: Date): boolean {
  const q = prefs.quiet;
  if (!q || q.from === q.to) return false;
  const m = at.getHours() * 60 + at.getMinutes();
  return q.from < q.to ? m >= q.from && m < q.to : m >= q.from || m < q.to;
}

export interface GroupDefaults {
  key: string;
  defaultLead: number;
  defaultOn?: boolean;
}

export type ScheduledReminder = Reminder & { groupKey: string };

/** The local moment a reminder fires: its day + time − lead minutes. */
export function fireTime(r: Pick<Reminder, "date" | "at">, lead: number): Date {
  const [y, m, d] = r.date.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 0, r.at - lead, 0, 0);
}

export function groupSetting(prefs: ReminderPrefs, group: GroupDefaults): { on: boolean; lead: number } {
  return prefs.groups[group.key] ?? { on: group.defaultOn ?? true, lead: group.defaultLead };
}

/**
 * Reminders whose fire time falls in (from, to], that are switched on and
 * were not delivered yet. `from` is the previous check, so a short sleep or a
 * slow timer never skips one, and each fires once.
 */
export function dueReminders(
  items: ScheduledReminder[],
  prefs: ReminderPrefs,
  groups: GroupDefaults[],
  from: Date,
  to: Date,
  delivered: ReadonlySet<string>,
): { reminder: ScheduledReminder; lead: number }[] {
  if (!prefs.enabled) return [];
  const byKey = new Map(groups.map((g) => [g.key, g]));
  const out: { reminder: ScheduledReminder; lead: number }[] = [];
  for (const r of items) {
    const g = byKey.get(r.groupKey);
    if (!g || delivered.has(r.key)) continue;
    const { on, lead } = groupSetting(prefs, g);
    if (!on) continue;
    const at = fireTime(r, lead);
    const t = at.getTime();
    if (t > from.getTime() && t <= to.getTime() && !inQuietHours(prefs, at)) out.push({ reminder: r, lead });
  }
  return out.sort((a, b) => fireTime(a.reminder, a.lead).getTime() - fireTime(b.reminder, b.lead).getTime());
}

/** Notification text: the reminder's own words on time, "<label> بعد N دقائق" when early. */
export function reminderMessage(r: Pick<Reminder, "text" | "label" | "at">, lead: number): string {
  if (lead <= 0) return r.text;
  const hh = String(Math.floor(r.at / 60)).padStart(2, "0");
  const mm = String(r.at % 60).padStart(2, "0");
  return `${r.label} بعد ${minutesAr(lead)} (${hh}:${mm})`;
}

/** "دقيقة واحدة" · "دقيقتين" · "5 دقائق" · "15 دقيقة" */
export function minutesAr(n: number): string {
  if (n === 1) return "دقيقة واحدة";
  if (n === 2) return "دقيقتين";
  if (n >= 3 && n <= 10) return `${n} دقائق`;
  return `${n} دقيقة`;
}

/** Arabic count of a noun: 1 → singular, 2 → dual, 3–10 → plural, 11+ → singular. */
export function countAr(n: number, one: string, two: string, few: string): string {
  if (n === 1) return one;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${one}`;
}
