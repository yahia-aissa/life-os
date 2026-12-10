import { createKernel } from "@life-os/kernel";
import { calendarModule } from "@life-os/module-calendar";
import { describe, expect, it } from "vitest";
import { buildSchedule } from "./push";

describe("server schedule", () => {
  it("lists the coming reminders with each group's lead, skipping what has passed", async () => {
    const kernel = await createKernel({ modules: [calendarModule], dbName: "schedule-test" });
    const now = new Date(2026, 11, 10, 15, 0); // 15:00, before Asr (15:14)
    const items = await buildSchedule(kernel, { enabled: true, groups: { "calendar:prayer": { on: true, lead: 10 } } }, now);
    const first = items[0]!;
    expect(first.key).toBe("prayer:asr:2026-12-10");
    expect(new Date(first.fire_at)).toEqual(new Date(2026, 11, 10, 15, 4)); // 10 minutes early
    expect(first.body).toBe("صلاة العصر بعد 10 دقائق (15:14)");
    expect(items.some((i) => i.key === "prayer:fajr:2026-12-12")).toBe(true); // three days ahead
    expect(items.some((i) => i.key === "prayer:dhuhr:2026-12-10")).toBe(false); // already passed
    expect(await buildSchedule(kernel, { enabled: false, groups: {} }, now)).toEqual([]);
    kernel.close();
  });
});
