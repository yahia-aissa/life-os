import { uuidv7, type ModuleContext, type NewEntity } from "@life-os/kernel";
import type { Habit, HabitLog, Routine, RoutineRun, RoutineStep } from "./types";

export type HabitInput = Omit<NewEntity<Habit>, "order" | "archivedAt"> & { order?: number };

/** Ready-made habits offered on first use. */
export const STARTER_HABITS: HabitInput[] = [
  { name: "صلاة الفجر في وقتها", icon: "sun", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "morning", areaId: "faith" },
  { name: "أذكار الصباح", icon: "heart", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "morning", areaId: "faith" },
  { name: "ورد القرآن", icon: "book", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "anytime", areaId: "faith" },
  { name: "شرب الماء", icon: "zap", kind: "count", target: 8, unit: "أكواب", schedule: { type: "daily" }, timeOfDay: "anytime", areaId: "health" },
  { name: "قراءة 20 صفحة", icon: "book", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "anytime", areaId: "learning" },
  { name: "تمارين رياضية", icon: "flame", kind: "check", target: 1, schedule: { type: "perWeek", times: 4 }, timeOfDay: "morning", areaId: "health" },
  { name: "مشي 30 دقيقة", icon: "growth", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "evening", areaId: "health" },
  { name: "بدون هاتف بعد 11 ليلاً", icon: "moon", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "evening", areaId: "health" },
];

export const STARTER_ROUTINE: { name: string; timeOfDay: Routine["timeOfDay"]; steps: Omit<RoutineStep, "id">[] } = {
  name: "روتين الصباح",
  timeOfDay: "morning",
  steps: [
    { title: "صلاة الفجر", minutes: 10 },
    { title: "أذكار الصباح", minutes: 5 },
    { title: "كوب ماء + تمارين خفيفة", minutes: 15 },
    { title: "مراجعة أولويات اليوم", minutes: 5 },
  ],
};

export function createHabitsService(ctx: ModuleContext) {
  const habits = ctx.repository<Habit>("habits", "habit");
  const logs = ctx.repository<HabitLog>("logs", "habit-log");
  const routines = ctx.repository<Routine>("routines", "routine");
  const runs = ctx.repository<RoutineRun>("runs", "routine-run");

  const findLog = (habitId: string, date: string) =>
    logs.table.where("[habitId+date]").equals([habitId, date]).filter((l) => l.deletedAt === null).first();

  const service = {
    habits,
    logs,
    routines,
    runs,

    async createHabit(input: HabitInput) {
      const count = await habits.table.count();
      return habits.create({ ...input, order: input.order ?? count, archivedAt: null });
    },

    updateHabit: (id: string, patch: Partial<HabitInput>) => habits.update(id, patch),

    /** Archived habits keep their history but stop appearing. */
    archiveHabit: (id: string) => habits.update(id, { archivedAt: new Date().toISOString() }),

    async setValue(habit: Habit, date: string, value: number) {
      const v = Math.max(0, Math.min(value, habit.target * 10));
      const existing = await findLog(habit.id, date);
      const wasDone = (existing?.value ?? 0) >= habit.target;
      if (existing) await logs.update(existing.id, { value: v });
      else await logs.create({ habitId: habit.id, date, value: v });
      if (!wasDone && v >= habit.target) {
        await ctx.events.emit("habits.habit.completed", { habitId: habit.id, name: habit.name, date, areaId: habit.areaId });
      }
      return v;
    },

    async toggle(habit: Habit, date: string) {
      const current = (await findLog(habit.id, date))?.value ?? 0;
      return service.setValue(habit, date, current >= habit.target ? 0 : habit.target);
    },

    async increment(habit: Habit, date: string, delta: number) {
      const current = (await findLog(habit.id, date))?.value ?? 0;
      return service.setValue(habit, date, current + delta);
    },

    async addStarterHabits(names: string[]) {
      for (const h of STARTER_HABITS.filter((s) => names.includes(s.name))) await service.createHabit(h);
    },

    async saveRoutine(input: { id?: string; name: string; timeOfDay: Routine["timeOfDay"]; areaId?: string | null; steps: Array<Omit<RoutineStep, "id"> & { id?: string }> }) {
      const steps = input.steps.filter((s) => s.title.trim()).map((s) => ({ id: s.id ?? uuidv7(), title: s.title.trim(), minutes: Math.max(0, s.minutes) }));
      const areaId = input.areaId ?? null;
      if (input.id) return routines.update(input.id, { name: input.name, timeOfDay: input.timeOfDay, areaId, steps });
      return routines.create({ name: input.name, timeOfDay: input.timeOfDay, areaId, steps, order: await routines.table.count() });
    },

    async toggleStep(routine: Routine, date: string, stepId: string) {
      const run = await runs.table.where("[routineId+date]").equals([routine.id, date]).filter((r) => r.deletedAt === null).first();
      const done = new Set(run?.done ?? []);
      if (done.has(stepId)) done.delete(stepId);
      else done.add(stepId);
      const next = routine.steps.map((s) => s.id).filter((id) => done.has(id));
      if (run) await runs.update(run.id, { done: next });
      else await runs.create({ routineId: routine.id, date, done: next });
      const complete = routine.steps.length > 0 && next.length === routine.steps.length;
      if (complete && (run?.done.length ?? 0) < routine.steps.length) {
        await ctx.events.emit("habits.routine.completed", { routineId: routine.id, name: routine.name, date });
      }
      return next;
    },
  };
  return service;
}

export type HabitsService = ReturnType<typeof createHabitsService>;
