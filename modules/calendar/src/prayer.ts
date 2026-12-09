/**
 * Offline prayer-time calculation (standard astronomical method, after
 * PrayTimes.org). Default parameters follow the Algerian Ministry of Religious
 * Affairs: Fajr 18°, Isha 17°, Asr by shadow factor 1 (Shafi'i/Maliki).
 */

export interface City {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** UTC offset in hours */
  tz: number;
}

export const ALGERIAN_CITIES: City[] = [
  { id: "algiers", name: "الجزائر العاصمة", lat: 36.7538, lng: 3.0588, tz: 1 },
  { id: "oran", name: "وهران", lat: 35.6971, lng: -0.6308, tz: 1 },
  { id: "constantine", name: "قسنطينة", lat: 36.365, lng: 6.6147, tz: 1 },
  { id: "annaba", name: "عنابة", lat: 36.9, lng: 7.7667, tz: 1 },
  { id: "blida", name: "البليدة", lat: 36.47, lng: 2.8277, tz: 1 },
  { id: "setif", name: "سطيف", lat: 36.1911, lng: 5.4137, tz: 1 },
  { id: "batna", name: "باتنة", lat: 35.555, lng: 6.1741, tz: 1 },
  { id: "bejaia", name: "بجاية", lat: 36.7509, lng: 5.0567, tz: 1 },
  { id: "tizi-ouzou", name: "تيزي وزو", lat: 36.7169, lng: 4.0497, tz: 1 },
  { id: "tlemcen", name: "تلمسان", lat: 34.8828, lng: -1.3167, tz: 1 },
  { id: "chlef", name: "الشلف", lat: 36.165, lng: 1.3345, tz: 1 },
  { id: "djelfa", name: "الجلفة", lat: 34.6704, lng: 3.263, tz: 1 },
  { id: "biskra", name: "بسكرة", lat: 34.8504, lng: 5.728, tz: 1 },
  { id: "ghardaia", name: "غرداية", lat: 32.4909, lng: 3.6735, tz: 1 },
  { id: "ouargla", name: "ورقلة", lat: 31.9493, lng: 5.325, tz: 1 },
  { id: "tamanrasset", name: "تمنراست", lat: 22.785, lng: 5.5228, tz: 1 },
];

export interface PrayerParams {
  fajrAngle: number;
  ishaAngle: number;
  asrFactor: 1 | 2;
  /** minutes added to sunset for Maghrib */
  maghribOffset: number;
}

export const ALGERIA_PARAMS: PrayerParams = { fajrAngle: 18, ishaAngle: 17, asrFactor: 1, maghribOffset: 3 };

export type PrayerName = "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha";

export const PRAYER_LABEL: Record<PrayerName, string> = {
  fajr: "الفجر",
  sunrise: "الشروق",
  dhuhr: "الظهر",
  asr: "العصر",
  maghrib: "المغرب",
  isha: "العشاء",
};

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;
const sin = (d: number) => Math.sin(rad(d));
const cos = (d: number) => Math.cos(rad(d));
const tan = (d: number) => Math.tan(rad(d));
const arcsin = (x: number) => deg(Math.asin(x));
const arccos = (x: number) => deg(Math.acos(Math.max(-1, Math.min(1, x))));
const arctan2 = (y: number, x: number) => deg(Math.atan2(y, x));
const arccot = (x: number) => deg(Math.atan(1 / x));
const fix = (a: number, b: number) => ((a % b) + b) % b;

function julian(year: number, month: number, day: number): number {
  if (month <= 2) {
    year -= 1;
    month += 12;
  }
  const A = Math.floor(year / 100);
  const B = 2 - A + Math.floor(A / 4);
  return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + B - 1524.5;
}

function sunPosition(jd: number) {
  const D = jd - 2451545.0;
  const g = fix(357.529 + 0.98560028 * D, 360);
  const q = fix(280.459 + 0.98564736 * D, 360);
  const L = fix(q + 1.915 * sin(g) + 0.02 * sin(2 * g), 360);
  const e = 23.439 - 0.00000036 * D;
  const RA = fix(arctan2(cos(e) * sin(L), cos(L)) / 15, 24);
  return { declination: arcsin(sin(e) * sin(L)), equation: q / 15 - RA };
}

/** Prayer times for a local day as minutes since midnight (city time). */
export function prayerTimes(day: string, city: Pick<City, "lat" | "lng" | "tz">, params: PrayerParams = ALGERIA_PARAMS): Record<PrayerName, number> {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const jd = julian(y, m, d) - city.lng / (15 * 24);
  const lat = city.lat;

  const midDay = (t: number) => fix(12 - sunPosition(jd + t).equation, 24);
  const sunAngleTime = (angle: number, t: number, ccw: boolean) => {
    const decl = sunPosition(jd + t).declination;
    const noon = midDay(t);
    const T = arccos((-sin(angle) - sin(decl) * sin(lat)) / (cos(decl) * cos(lat))) / 15;
    return noon + (ccw ? -T : T);
  };
  const asrTime = (factor: number, t: number) => {
    const decl = sunPosition(jd + t).declination;
    return sunAngleTime(-arccot(factor + tan(Math.abs(lat - decl))), t, false);
  };

  // first pass with default guesses (portions of a day), second pass refines
  let guess = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
  for (let i = 0; i < 2; i++) {
    const p = (h: number) => h / 24;
    guess = {
      fajr: sunAngleTime(params.fajrAngle, p(guess.fajr), true),
      sunrise: sunAngleTime(0.833, p(guess.sunrise), true),
      dhuhr: midDay(p(guess.dhuhr)),
      asr: asrTime(params.asrFactor, p(guess.asr)),
      sunset: sunAngleTime(0.833, p(guess.sunset), false),
      isha: sunAngleTime(params.ishaAngle, p(guess.isha), false),
    };
  }
  const adjust = city.tz - city.lng / 15;
  const toMin = (h: number) => Math.round((h + adjust) * 60);
  return {
    fajr: toMin(guess.fajr),
    sunrise: toMin(guess.sunrise),
    dhuhr: toMin(guess.dhuhr),
    asr: toMin(guess.asr),
    maghrib: toMin(guess.sunset) + params.maghribOffset,
    isha: toMin(guess.isha),
  };
}

/** The next prayer after `minutes` (wraps to tomorrow's Fajr). */
export function nextPrayer(times: Record<PrayerName, number>, minutes: number): { name: PrayerName; at: number } {
  const order: PrayerName[] = ["fajr", "dhuhr", "asr", "maghrib", "isha"];
  for (const name of order) if (times[name] > minutes) return { name, at: times[name] };
  return { name: "fajr", at: times.fajr + 1440 };
}
