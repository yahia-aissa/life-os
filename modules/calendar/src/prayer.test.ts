import { describe, expect, it } from "vitest";
import { ALGERIAN_CITIES, ALGERIA_PARAMS, nextPrayer, prayerTimes } from "./prayer";

/**
 * Independent check: NOAA solar-position formulas (different from the
 * implementation under test). For each computed time we measure the sun's real
 * altitude and compare it with the angle that defines the prayer.
 */
const r = (d: number) => (d * Math.PI) / 180;
const dg = (x: number) => (x * 180) / Math.PI;

function sunAltitude(day: string, localMinutes: number, lat: number, lng: number, tz: number): number {
  const utc = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + (localMinutes - tz * 60) * 60_000;
  const jd = utc / 86_400_000 + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = (280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360;
  const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
  const C = Math.sin(r(M)) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(r(2 * M)) * (0.019993 - 0.000101 * T) + Math.sin(r(3 * M)) * 0.000289;
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(r(omega));
  const eps = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60 + 0.00256 * Math.cos(r(omega));
  const decl = Math.asin(Math.sin(r(eps)) * Math.sin(r(lambda)));
  const y = Math.tan(r(eps / 2)) ** 2;
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const eot = 4 * dg(y * Math.sin(2 * r(L0)) - 2 * e * Math.sin(r(M)) + 4 * e * y * Math.sin(r(M)) * Math.cos(2 * r(L0)) - 0.5 * y * y * Math.sin(4 * r(L0)) - 1.25 * e * e * Math.sin(2 * r(M)));
  const utcMinutes = (utc / 60_000) % 1440;
  const ha = ((utcMinutes + eot + 4 * lng) / 4 - 180);
  const alt = Math.asin(Math.sin(r(lat)) * Math.sin(decl) + Math.cos(r(lat)) * Math.cos(decl) * Math.cos(r(ha)));
  return dg(alt);
}

function declinationAt(day: string, localMinutes: number, tz: number): number {
  // altitude at the pole-less trick: use lat=90 → altitude equals declination
  return sunAltitude(day, localMinutes, 90, 0, tz);
}

const DAYS = ["2026-12-10", "2026-03-20", "2026-06-21", "2026-09-23"];

describe("prayer times (checked against NOAA solar altitude)", () => {
  for (const city of [ALGERIAN_CITIES[0]!, ALGERIAN_CITIES[1]!, ALGERIAN_CITIES.at(-1)!]) {
    for (const day of DAYS) {
      it(`${city.name} ${day}`, () => {
        const t = prayerTimes(day, city);
        const alt = (m: number) => sunAltitude(day, m, city.lat, city.lng, city.tz);
        // 1 minute of time ≈ 0.25° of altitude near the horizon → 0.35° ≈ ±1.5 min
        expect(alt(t.fajr)).toBeCloseTo(-ALGERIA_PARAMS.fajrAngle, 0);
        expect(Math.abs(alt(t.fajr) + ALGERIA_PARAMS.fajrAngle)).toBeLessThan(0.35);
        expect(Math.abs(alt(t.sunrise) + 0.833)).toBeLessThan(0.35);
        expect(Math.abs(alt(t.maghrib - ALGERIA_PARAMS.maghribOffset) + 0.833)).toBeLessThan(0.35);
        expect(Math.abs(alt(t.isha) + ALGERIA_PARAMS.ishaAngle)).toBeLessThan(0.35);
        // Dhuhr = solar noon: altitude is at its maximum
        expect(alt(t.dhuhr)).toBeGreaterThanOrEqual(alt(t.dhuhr - 3) - 0.01);
        expect(alt(t.dhuhr)).toBeGreaterThanOrEqual(alt(t.dhuhr + 3) - 0.01);
        // Asr (shadow = object length + noon shadow)
        const decl = declinationAt(day, t.asr, city.tz);
        const asrAlt = dg(Math.atan(1 / (1 + Math.tan(r(Math.abs(city.lat - decl))))));
        expect(Math.abs(alt(t.asr) - asrAlt)).toBeLessThan(0.35);
      });
    }
  }

  it("keeps prayers in order in every Algerian city", () => {
    for (const city of ALGERIAN_CITIES) {
      const t = prayerTimes("2026-03-15", city);
      expect(t.fajr < t.sunrise && t.sunrise < t.dhuhr && t.dhuhr < t.asr && t.asr < t.maghrib && t.maghrib < t.isha, city.name).toBe(true);
    }
  });

  it("finds the next prayer", () => {
    const t = prayerTimes("2026-12-10", ALGERIAN_CITIES[0]!);
    expect(nextPrayer(t, 13 * 60).name).toBe("asr");
    expect(nextPrayer(t, 23 * 60).name).toBe("fajr");
  });
});
