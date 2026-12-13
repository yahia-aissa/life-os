import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { completionRate, dayProgress, history, indexLogs, isDue, scheduleLabel, streak, weakestWeekday } from "./logic";
import { habitsModule } from "./manifest";
import { createHabitsService } from "./service";
import type { Habit, HabitLog } from "./types";

const base = { createdAt: "2026-11-01T08:00:00.000Z", updatedAt: "", deletedAt: null, icon: "x", areaId: null, order: 0, archivedAt: null, timeOfDay: "anytime" } as const;
const daily: Habit = { ...base, id: "d", name: "يومية", kind: "check", target: 1, schedule: { type: "daily" } };
const water: Habit = { ...base, id: "w", name: "ماء", kind: "count", target: 8, schedule: { type: "daily" } };
const gym: Habit = { ...base, id: "g", name: "رياضة", kind: "check", target: 1, schedule: { type: "perWeek", times: 2 } };
// Sun, Tue, Thu
const weekdays: Habit = { ...base, id: "k", name: "درس", kind: "check", target: 1, schedule: { type: "weekdays", days: [0, 2, 4] } };

const log = (habitId: string, date: string, value = 1): HabitLog => ({ id: `${habitId}${date}`, habitId, date, value, createdAt: "", updatedAt: "", deletedAt: null });

// Wednesday 9 Dec 2026; week started Saturday 5 Dec
const TODAY = "2026-12-09";

describe("streaks", () => {
  it("counts consecutive days and ignores an unfinished today", () => {
    const idx = indexLogs(["2026-12-06", "2026-12-07", "2026-12-08"].map((d) => log("d", d)));
    expect(streak(daily, idx, TODAY)).toBe(3);
    expect(streak(daily, indexLogs([...["2026-12-07", "2026-12-08", TODAY].map((d) => log("d", d))]), TODAY)).toBe(3);
  });

  it("breaks on a missed day", () => {
    const idx = indexLogs(["2026-12-05", "2026-12-06", "2026-12-08"].map((d) => log("d", d)));
    expect(streak(daily, idx, TODAY)).toBe(1);
  });

  it("only counts scheduled weekdays", () => {
    // Thu 3, Sun 6, Tue 8 → skips the unscheduled days in between
    const idx = indexLogs(["2026-12-03", "2026-12-06", "2026-12-08"].map((d) => log("k", d)));
    expect(streak(weekdays, idx, TODAY)).toBe(3);
  });

  it("needs the count target to be reached", () => {
    const idx = indexLogs([log("w", "2026-12-07", 8), log("w", "2026-12-08", 5)]);
    expect(streak(water, idx, TODAY)).toBe(0);
  });

  it("counts weeks for per-week habits", () => {
    // week of 28 Nov: 2 sessions; week of 21 Nov: 2 sessions; current week: 1 (in progress)
    const idx = indexLogs(["2026-11-22", "2026-11-25", "2026-11-29", "2026-12-01", "2026-12-07"].map((d) => log("g", d)));
    expect(streak(gym, idx, TODAY)).toBe(2);
  });
});

describe("progress", () => {
  it("drops a per-week habit from 'due' once the weekly target is met", () => {
    const idx = indexLogs([log("g", "2026-12-06"), log("g", "2026-12-07")]);
    expect(isDue(gym, idx, TODAY)).toBe(false);
    expect(isDue(gym, idx, "2026-12-07")).toBe(true); // done that day → still counted
  });

  it("computes the day's completion", () => {
    const idx = indexLogs([log("d", TODAY), log("w", TODAY, 3)]);
    expect(dayProgress([daily, water, weekdays], idx, TODAY)).toMatchObject({ due: 2, done: 1 }); // weekdays not scheduled on Wed
  });

  it("computes completion rate and heatmap levels", () => {
    const idx = indexLogs([log("w", "2026-12-07", 8), log("w", "2026-12-08", 4)]);
    expect(completionRate([water], idx, "2026-12-07", "2026-12-08")).toBe(50);
    expect(history(water, idx, "2026-12-08", 2).map((h) => h.level)).toEqual([3, 2]);
  });

  it("labels schedules in Arabic", () => {
    expect(scheduleLabel(water)).toBe("8 · يومياً");
    expect(scheduleLabel(gym)).toBe("2 مرات أسبوعياً");
    expect(scheduleLabel(weekdays)).toBe("الأحد، الثلاثاء، الخميس");
  });

  it("finds the weakest weekday", () => {
    // done every day except Mondays
    const logs: HabitLog[] = [];
    for (let i = 1; i <= 42; i++) {
      const d = new Date(Date.UTC(2026, 9, 27 + i)).toISOString().slice(0, 10);
      if (new Date(`${d}T00:00:00Z`).getUTCDay() !== 1) logs.push(log("d", d));
    }
    const old = { ...daily, createdAt: "2026-10-01T00:00:00.000Z" };
    expect(weakestWeekday([old], indexLogs(logs), TODAY)?.weekday).toBe(1);
  });
});

describe("habits service", () => {
  const boot = () => createKernel({ modules: [habitsModule], dbName: `habits-${Math.random()}` });

  it("toggles, counts and emits completion once", async () => {
    const kernel = await boot();
    const service = createHabitsService(kernel.context("habits"));
    const events: string[] = [];
    kernel.events.on("habits.habit.completed", ({ name }) => { events.push(name); });

    const h = await service.createHabit({ name: "ماء", icon: "zap", kind: "count", target: 3, schedule: { type: "daily" }, timeOfDay: "anytime", areaId: "health" });
    await service.increment(h, TODAY, 1);
    await service.increment(h, TODAY, 2);
    await service.increment(h, TODAY, 1); // already done → no second event
    expect(events).toEqual(["ماء"]);
    expect(await service.logs.list()).toHaveLength(1);

    const c = await service.createHabit({ name: "فجر", icon: "sun", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "morning", areaId: null });
    expect(await service.toggle(c, TODAY)).toBe(1);
    expect(await service.toggle(c, TODAY)).toBe(0);
    kernel.close();
  });

  it("runs routines step by step", async () => {
    const kernel = await boot();
    const service = createHabitsService(kernel.context("habits"));
    const done: string[] = [];
    kernel.events.on("habits.routine.completed", ({ name }) => { done.push(name); });
    const r = await service.saveRoutine({ name: "الصباح", timeOfDay: "morning", steps: [{ title: "أ", minutes: 5 }, { title: "ب", minutes: 5 }, { title: "  ", minutes: 1 }] });
    expect(r.steps).toHaveLength(2);
    await service.toggleStep(r, TODAY, r.steps[0]!.id);
    expect(done).toEqual([]);
    await service.toggleStep(r, TODAY, r.steps[1]!.id);
    expect(done).toEqual(["الصباح"]);
    kernel.close();
  });
});

describe("evening nudge", () => {
  it("lists habits still open today, and says nothing once all are done", async () => {
    const { eveningNudge } = await import("./logic");
    const r = eveningNudge([daily, water, weekdays], indexLogs([log("w", TODAY, 3)]), TODAY);
    expect(r).toMatchObject({ key: `evening:${TODAY}`, at: 21 * 60, group: "evening", text: "بقيت عادتان لليوم: يومية، ماء" });
    expect(eveningNudge([daily], indexLogs([log("d", TODAY)]), TODAY)).toBeNull();
  });
});

describe("habits and routines as life-area items", () => {
  it("contributes active habits and routines that have an area", async () => {
    const kernel = await createKernel({ modules: [habitsModule], dbName: `habits-areas-${Math.random()}` });
    const service = createHabitsService(kernel.context("habits"));
    await service.createHabit({ name: "ورد القرآن", icon: "book", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "anytime", areaId: "faith" });
    await service.createHabit({ name: "بلا مجال", icon: "x", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "anytime", areaId: null });
    const r = await service.saveRoutine({ name: "روتين الصباح", timeOfDay: "morning", areaId: "faith", steps: [{ title: "أذكار", minutes: 5 }] });
    expect(r.areaId).toBe("faith");
    await service.saveRoutine({ name: "بلا مجال", timeOfDay: "evening", steps: [] });
    const items = await kernel.areaItems();
    expect(items.map((i) => [i.areaId, i.type, i.title])).toEqual([["faith", "habit", "ورد القرآن"], ["faith", "routine", "روتين الصباح"]]);
    kernel.close();
  });
});
