/**
 * Calendar-day helpers. Habit logs, journal entries and "today" views are keyed
 * by the user's *local* date (YYYY-MM-DD), never by UTC.
 *
 * Day strings are manipulated with UTC arithmetic internally so DST and
 * time-zone offsets can never shift a date.
 */
// building an Intl formatter is costly; it is made once per time zone and reused
const dayFormats = new Map<string, Intl.DateTimeFormat>();
export function localDate(date: Date = new Date(), timeZone?: string): string {
  const key = timeZone ?? "";
  let f = dayFormats.get(key);
  // en-CA formats as YYYY-MM-DD
  if (!f) dayFormats.set(key, (f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" })));
  return f.format(date);
}

/** Week starts on Saturday (Algeria / most of the Arab world). */
export const WEEK_START = 6;

const toUtc = (day: string) => new Date(`${day}T00:00:00Z`);
const fromUtc = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(day: string, n: number): string {
  const d = toUtc(day);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUtc(d);
}

/** 0 = Sunday … 6 = Saturday */
export function weekdayOf(day: string): number {
  return toUtc(day).getUTCDay();
}

export function startOfWeek(day: string): string {
  return addDays(day, -((weekdayOf(day) - WEEK_START + 7) % 7));
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / 86_400_000);
}

/** Inclusive range of day strings. */
export function dayRange(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

export function weekDays(day: string): string[] {
  const start = startOfWeek(day);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

/** A Date at local noon for a day string — safe for Intl formatting. */
export function dayToDate(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y!, m! - 1, d!, 12);
}

export const WEEKDAY_NAMES = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
export const WEEKDAY_SHORT = ["ح", "ن", "ث", "ر", "خ", "ج", "س"];

export function formatArabicDate(
  date: Date,
  options: { hijri?: boolean; timeZone?: string; weekday?: boolean; year?: boolean } = {},
): string {
  const locale = options.hijri ? "ar-SA-u-ca-islamic-umalqura-nu-latn" : "ar-DZ-u-nu-latn";
  return new Intl.DateTimeFormat(locale, {
    timeZone: options.timeZone,
    weekday: options.weekday === false ? undefined : "long",
    day: "numeric",
    month: "long",
    year: options.year === false ? undefined : "numeric",
  }).format(date);
}

export function formatDay(day: string, opts: { weekday?: boolean; year?: boolean } = {}): string {
  return formatArabicDate(dayToDate(day), { weekday: opts.weekday ?? false, year: opts.year ?? false });
}

/** "HH:MM" from minutes since midnight */
export function formatTime(minutes: number): string {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}
