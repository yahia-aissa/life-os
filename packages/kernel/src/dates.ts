/**
 * Calendar-day helpers. Habit logs, journal entries and "today" views are keyed
 * by the user's *local* date (YYYY-MM-DD), never by UTC.
 */
export function localDate(date: Date = new Date(), timeZone?: string): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatArabicDate(
  date: Date,
  options: { hijri?: boolean; timeZone?: string } = {},
): string {
  const locale = options.hijri ? "ar-SA-u-ca-islamic-umalqura-nu-latn" : "ar-DZ-u-nu-latn";
  return new Intl.DateTimeFormat(locale, {
    timeZone: options.timeZone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}
