import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "habits";

export type HabitSchedule =
  | { type: "daily" }
  /** 0 = Sunday … 6 = Saturday */
  | { type: "weekdays"; days: number[] }
  | { type: "perWeek"; times: number };

export type TimeOfDay = "morning" | "anytime" | "evening";

export interface Habit extends BaseEntity {
  name: string;
  icon: string;
  /** check = done/not done; count = reach a numeric target (8 glasses) */
  kind: "check" | "count";
  target: number;
  unit?: string;
  schedule: HabitSchedule;
  timeOfDay: TimeOfDay;
  areaId: string | null;
  order: number;
  archivedAt: string | null;
}

export interface HabitLog extends BaseEntity {
  habitId: string;
  /** local day YYYY-MM-DD */
  date: string;
  value: number;
}

export interface RoutineStep {
  id: string;
  title: string;
  minutes: number;
}

export interface Routine extends BaseEntity {
  name: string;
  /** life area (ADR-0007); missing on routines made before areas */
  areaId?: string | null;
  timeOfDay: TimeOfDay;
  steps: RoutineStep[];
  order: number;
}

export interface RoutineRun extends BaseEntity {
  routineId: string;
  date: string;
  done: string[];
}

export const TIME_OF_DAY_LABEL: Record<TimeOfDay, string> = {
  morning: "الصباح",
  anytime: "طوال اليوم",
  evening: "المساء",
};

export const TIME_OF_DAY_ICON: Record<TimeOfDay, string> = {
  morning: "sun",
  anytime: "clock",
  evening: "moon",
};

declare module "@life-os/kernel" {
  interface KernelEvents {
    "habits.habit.completed": { habitId: string; name: string; date: string; areaId: string | null };
    "habits.routine.completed": { routineId: string; name: string; date: string };
  }
}
