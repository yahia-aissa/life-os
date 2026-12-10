import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { calendarModule } from "./manifest";
import { createCalendarService, layoutDay, occurrences, parseTime, toTimeInput } from "./service";
import type { CalendarEvent } from "./types";

const ev = (id: string, date: string, start: number | null, end: number | null, repeat: CalendarEvent["repeat"] = { type: "none" }, until: string | null = null): CalendarEvent => ({
  id, title: id, date, start, end, kind: "event", notes: "", repeat, until, createdAt: "", updatedAt: "", deletedAt: null,
});

describe("occurrences", () => {
  it("expands repeating events within the range", () => {
    const es = [
      ev("once", "2026-12-08", 600, 660),
      ev("daily", "2026-12-07", 480, 510, { type: "daily" }, "2026-12-09"),
      // Sun + Thu
      ev("weekly", "2026-12-01", 1110, 1170, { type: "weekly", days: [0, 4] }),
    ];
    const got = occurrences(es, "2026-12-05", "2026-12-11").map((o) => `${o.date}:${o.event.id}`);
    expect(got).toEqual([
      "2026-12-06:weekly",
      "2026-12-07:daily",
      "2026-12-08:daily",
      "2026-12-08:once",
      "2026-12-09:daily",
      "2026-12-10:weekly",
    ]);
  });
});

describe("layoutDay", () => {
  it("puts overlapping events side by side", () => {
    const a = { event: ev("a", "d", 600, 720), date: "d" };
    const b = { event: ev("b", "d", 660, 690), date: "d" };
    const c = { event: ev("c", "d", 700, 760), date: "d" };
    const d = { event: ev("d", "d", 800, 830), date: "d" };
    const l = layoutDay([a, b, c, d]);
    expect(l.get(a)).toEqual({ lane: 0, lanes: 2 });
    expect(l.get(b)).toEqual({ lane: 1, lanes: 2 });
    expect(l.get(c)).toEqual({ lane: 1, lanes: 2 }); // reuses b's lane after it ends
    expect(l.get(d)).toEqual({ lane: 0, lanes: 1 });
  });
});

describe("calendar service", () => {
  it("saves events with sane end times and persists settings", async () => {
    const kernel = await createKernel({ modules: [calendarModule], dbName: `cal-${Math.random()}` });
    const s = createCalendarService(kernel.context("calendar"));
    const e = await s.save({ title: "  ", date: "2026-12-10", start: 600, end: 590 });
    expect(e).toMatchObject({ title: "بدون عنوان", end: 615, kind: "event" });
    expect((await s.getSettings()).cityId).toBe("algiers");
    await s.saveSettings({ cityId: "oran" });
    expect((await s.getSettings()).cityId).toBe("oran");
    kernel.close();
  });

  it("parses times", () => {
    expect(parseTime("08:30")).toBe(510);
    expect(parseTime("x")).toBeNull();
    expect(toTimeInput(510)).toBe("08:30");
  });
});

describe("calendar reminders", () => {
  it("adds the five prayers (no sunrise) and timed events, skipping all-day ones", async () => {
    const { calendarReminders } = await import("./service");
    const got = calendarReminders("2026-12-10", [ev("طبيب", "2026-12-10", 660, 720), ev("عطلة", "2026-12-10", null, null)], { cityId: "algiers", showPrayers: true });
    expect(got.filter((r) => r.group === "prayer").map((r) => r.label)).toEqual(["صلاة الفجر", "صلاة الظهر", "صلاة العصر", "صلاة المغرب", "صلاة العشاء"]);
    const asr = got.find((r) => r.key === "prayer:asr:2026-12-10")!;
    expect(asr.text).toMatch(/^حان وقت صلاة العصر \(\d\d:\d\d\)$/);
    expect(got.filter((r) => r.group === "events")).toEqual([
      expect.objectContaining({ key: "event:طبيب:2026-12-10", at: 660, text: "يبدأ الآن: طبيب (11:00)", label: "طبيب" }),
    ]);
  });

  it("has no prayer reminders when prayer times are hidden", async () => {
    const { calendarReminders } = await import("./service");
    expect(calendarReminders("2026-12-10", [], { cityId: "algiers", showPrayers: false })).toEqual([]);
  });

  it("is wired into the kernel", async () => {
    const kernel = await createKernel({ modules: [calendarModule], dbName: "cal-reminders" });
    expect(kernel.reminderGroups().map((g) => g.key)).toEqual(["calendar:prayer", "calendar:events"]);
    expect((await kernel.reminders("2026-12-10")).length).toBe(5);
    kernel.close();
  });
});
