import { describe, expect, it } from "vitest";
import { countAr, dueReminders, fireTime, minutesAr, reminderMessage, type ReminderPrefs, type ScheduledReminder } from "./reminders";
import { createKernel } from "./kernel";
import { defineModule } from "./module";

const asr: ScheduledReminder = { key: "prayer:asr:2026-12-10", date: "2026-12-10", at: 15 * 60 + 14, group: "prayer", groupKey: "calendar:prayer", text: "حان وقت صلاة العصر", label: "صلاة العصر" };
const meeting: ScheduledReminder = { key: "event:1:2026-12-10", date: "2026-12-10", at: 11 * 60, group: "events", groupKey: "calendar:events", text: "يبدأ الآن: موعد الطبيب", label: "موعد الطبيب" };
const groups = [{ key: "calendar:prayer", defaultLead: 0 }, { key: "calendar:events", defaultLead: 10 }];
const on: ReminderPrefs = { enabled: true, groups: {} };
const at = (h: number, m: number, s = 0) => new Date(2026, 11, 10, h, m, s);

describe("reminders", () => {
  it("fires inside the window once, using each group's lead", () => {
    expect(dueReminders([asr, meeting], on, groups, at(15, 13), at(15, 14), new Set())).toEqual([{ reminder: asr, lead: 0 }]);
    expect(dueReminders([asr, meeting], on, groups, at(10, 49), at(10, 51), new Set()).map((d) => d.reminder.key)).toEqual([meeting.key]);
    expect(dueReminders([asr], on, groups, at(15, 13), at(15, 15), new Set([asr.key]))).toEqual([]);
  });

  it("respects the switch, per-group settings and the window edges", () => {
    expect(dueReminders([asr], { enabled: false, groups: {} }, groups, at(15, 0), at(15, 30), new Set())).toEqual([]);
    expect(dueReminders([asr], { enabled: true, groups: { "calendar:prayer": { on: false, lead: 0 } } }, groups, at(15, 0), at(15, 30), new Set())).toEqual([]);
    const early: ReminderPrefs = { enabled: true, groups: { "calendar:prayer": { on: true, lead: 10 } } };
    expect(dueReminders([asr], early, groups, at(15, 3), at(15, 4), new Set())).toEqual([{ reminder: asr, lead: 10 }]);
    // (from, to]: the exact start is excluded, the exact end included
    expect(dueReminders([asr], on, groups, at(15, 14), at(15, 20), new Set())).toEqual([]);
  });

  it("handles leads that cross midnight", () => {
    const fajr = { ...asr, key: "f", date: "2026-12-11", at: 5 }; // 00:05
    expect(fireTime(fajr, 10)).toEqual(new Date(2026, 11, 10, 23, 55));
  });

  it("writes natural Arabic messages", () => {
    expect(reminderMessage(asr, 0)).toBe("حان وقت صلاة العصر");
    expect(reminderMessage(asr, 10)).toBe("صلاة العصر بعد 10 دقائق (15:14)");
    expect(reminderMessage(asr, 15)).toBe("صلاة العصر بعد 15 دقيقة (15:14)");
    expect(minutesAr(1)).toBe("دقيقة واحدة");
    expect(countAr(2, "مهمة", "مهمتان", "مهام")).toBe("مهمتان");
    expect(countAr(4, "مهمة", "مهمتان", "مهام")).toBe("4 مهام");
    expect(countAr(12, "مهمة", "مهمتان", "مهام")).toBe("12 مهمة");
  });

  it("collects reminders from modules, keyed by module and group", async () => {
    const mod = defineModule({
      id: "clock", name: "ساعة", version: "1",
      reminders: () => ({
        groups: [{ id: "tick", label: "تكة", icon: "clock", defaultLead: 0 }],
        items: async (date) => [{ key: `t:${date}`, date, at: 60, group: "tick", text: "تك", label: "تك" }],
      }),
    });
    const broken = defineModule({ id: "broken", name: "معطوب", version: "1", reminders: () => ({ groups: [], items: async () => { throw new Error("x"); } }) });
    const kernel = await createKernel({ modules: [mod, broken], dbName: "reminders-test" });
    expect(kernel.reminderGroups().map((g) => g.key)).toEqual(["clock:tick"]);
    const items = await kernel.reminders("2026-12-10");
    expect(items).toHaveLength(1);
    expect(items[0]!.groupKey).toBe("clock:tick");
    kernel.close();
  });
});

describe("quiet hours", () => {
  it("holds reminders inside the do-not-disturb window, across midnight too", async () => {
    const { inQuietHours } = await import("./reminders");
    const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m);
    expect(inQuietHours({ quiet: { from: 22 * 60, to: 6 * 60 } }, at(23))).toBe(true);
    expect(inQuietHours({ quiet: { from: 22 * 60, to: 6 * 60 } }, at(5, 59))).toBe(true);
    expect(inQuietHours({ quiet: { from: 22 * 60, to: 6 * 60 } }, at(6))).toBe(false);
    expect(inQuietHours({ quiet: { from: 13 * 60, to: 15 * 60 } }, at(14))).toBe(true);
    expect(inQuietHours({ quiet: null }, at(23))).toBe(false);
  });
});
