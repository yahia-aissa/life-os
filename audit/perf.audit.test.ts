/** Phase-A audit: cost of the habits engine with ~2 years of records (no UI). */
import { addDays, localDate } from "../packages/kernel/src";
import { it } from "vitest";
import { bestStreak, dayInfo, heat, indexLogs, normalizeHabit, quotaState, stats, streak, weekdayPattern } from "../modules/habits/src/engine";

it("habits engine timing", () => {
  const today = localDate();
  const habits = Array.from({ length: 30 }, (_, i) => normalizeHabit({ id: `h${i}`, name: `h${i}`, createdAt: `${addDays(today, -720)}T08:00:00`, updatedAt: "", deletedAt: null, startDate: addDays(today, -720), measure: i % 3 ? "binary" : "quantity", targets: [{ from: addDays(today, -720), value: i % 3 ? 1 : 10 }] } as never));
  const logs = habits.flatMap((h, i) => Array.from({ length: 721 }, (_, d) => d).filter((d) => (d + i) % 4).map((d) => ({ id: `${h.id}-${d}`, habitId: h.id, date: addDays(today, -d), value: 1, status: "done" as const, createdAt: "", updatedAt: "", deletedAt: null })));
  const time = (label: string, fn: () => unknown) => { const t = performance.now(); fn(); console.log(`[perf] ${label}: ${Math.round(performance.now() - t)} ms`); };
  let idx = indexLogs(logs);
  time(`indexLogs(${logs.length})`, () => { idx = indexLogs(logs); });
  time("dayInfo today ×30", () => habits.forEach((h) => dayInfo(h, idx, today, today)));
  time("stats 4 weeks ×30", () => habits.forEach((h) => stats(h, idx, addDays(today, -28), today, today)));
  time("stats since start ×30", () => habits.forEach((h) => stats(h, idx, h.startDate, today, today)));
  time("streak ×30", () => habits.forEach((h) => streak(h, idx, today)));
  time("bestStreak ×30", () => habits.forEach((h) => bestStreak(h, idx, today)));
  time("heat 182d ×30", () => habits.forEach((h) => heat(h, idx, addDays(today, -182), today, today)));
  time("weekdayPattern 84d ×30", () => habits.forEach((h) => weekdayPattern(h, idx, addDays(today, -84), today, today)));
  time("quotaState ×30", () => habits.forEach((h) => quotaState(h, idx, today, today)));
});
