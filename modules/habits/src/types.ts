import type { BaseEntity, Recurrence } from "@life-os/kernel";

export const MODULE_ID = "habits";
export const HABIT_ENTITY = "habit";
export const ROUTINE_ENTITY = "routine";

/* ---------------------------------------------------------------------------
 * Schedules (the shared recurrence engine for fixed days; quotas for flexible habits)
 * ------------------------------------------------------------------------- */
/** First-version schedule, still read (see normalizeHabit). */
export type LegacySchedule =
  | { type: "daily" }
  /** 0 = Sunday … 6 = Saturday */
  | { type: "weekdays"; days: number[] }
  | { type: "perWeek"; times: number };

/**
 * rule  = on the days a recurrence gives (daily, chosen weekdays, every N days, monthly…);
 * quota = N times in each week / month, any days (flexible): a day is never "missed"
 *         while the quota can still be met.
 */
export type HabitSchedule = { kind: "rule"; rule: Recurrence } | { kind: "quota"; times: number; per: "week" | "month" };

/** How a practice is measured. */
export type Measure = "binary" | "quantity" | "duration";
export const MEASURE_LABEL: Record<Measure, string> = { binary: "تمّ / لم يتم", quantity: "قيمة وعدد", duration: "مدة زمنية" };

export type HabitStatus = "planned" | "active" | "paused" | "archived" | "stopped";
export const HABIT_STATUS_LABEL: Record<HabitStatus, string> = { planned: "مخطط لها", active: "نشطة", paused: "متوقفة مؤقتاً", archived: "مؤرشفة", stopped: "متوقفة نهائياً" };

export type TimeOfDay = "morning" | "anytime" | "evening";
export const TIME_OF_DAY_LABEL: Record<TimeOfDay, string> = { morning: "الصباح", anytime: "طوال اليوم", evening: "المساء" };
export const TIME_OF_DAY_ICON: Record<TimeOfDay, string> = { morning: "sun", anytime: "clock", evening: "moon" };

/** A practice criterion valid from a day on. Changing the criterion adds a version; the past keeps its own. */
export interface TargetVersion {
  from: string;
  /** binary: 1 · quantity: the amount · duration: minutes */
  value: number;
}

/** A pause (holiday, illness, a changed program): days inside are not required. */
export interface Pause {
  id: string;
  from: string;
  /** null = until resumed */
  to: string | null;
  reason: string;
}

/**
 * Different settings during a planning period of the goals module (a season):
 * another target and/or schedule, applied only between its dates.
 */
export interface SeasonOverride {
  id: string;
  /** goals planning period id (season), for its name and dates */
  periodId: string | null;
  label: string;
  from: string;
  to: string;
  target: number | null;
  schedule: HabitSchedule | null;
  /** higher wins when overrides overlap (the person chooses) */
  rank: number;
}

/** An optional plan to build the habit up in stages. Stages never advance by themselves. */
export interface HabitPlan {
  current: string;
  goal: string;
  /** the smallest version that still counts on a hard day */
  minimum: number | null;
  stages: { id: string; target: number; weeks: number; criterion: string }[];
  /** index of the stage in use, or -1 before the first */
  stage: number;
  stageSince: string | null;
  aids: string;
  reviewOn: string | null;
  paused: boolean;
}

export interface Habit extends BaseEntity {
  name: string;
  description: string;
  icon: string;
  /** a key of AREA_COLORS, or null for the area's color */
  color: string | null;
  areaId: string | null;
  measure: Measure;
  unit: string;
  /** criterion versions (sorted by `from`) */
  targets: TargetVersion[];
  schedule: HabitSchedule;
  startDate: string;
  endDate: string | null;
  status: HabitStatus;
  pauses: Pause[];
  seasons: SeasonOverride[];
  /** a habit that exists only for one planning period */
  periodId: string | null;
  priority: boolean;
  timeOfDay: TimeOfDay;
  /** preferred minute of the day, optional */
  preferredAt: number | null;
  place: string;
  triggers: string[];
  /** habit stacking: practice right after this habit */
  after: string | null;
  why: string;
  benefit: string;
  identity: string;
  obstacles: { id: string; text: string; plan: string }[];
  notes: string;
  plan: HabitPlan | null;
  reminder: { at: number } | null;
  showStreak: boolean;
  order: number;
  archivedAt: string | null;
  /** decisions taken in reviews, kept as history */
  history: { date: string; kind: "review" | "target" | "schedule" | "status" | "stage"; note: string }[];
  /** @deprecated first version */
  kind?: "check" | "count";
  /** @deprecated first version — see `targets` */
  target?: number;
}

/* ---------------------------------------------------------------------------
 * Practice records (one per habit and day — the only record of a practice)
 * ------------------------------------------------------------------------- */
export type LogStatus = "done" | "partial" | "skipped" | "postponed" | "missed" | "rest";
export const LOG_STATUS_LABEL: Record<LogStatus, string> = { done: "مكتملة", partial: "جزئية", skipped: "تخطيتها", postponed: "مؤجلة", missed: "فائتة", rest: "يوم راحة" };

export interface HabitLog extends BaseEntity {
  habitId: string;
  /** local day */
  date: string;
  /** amount (binary: 1, quantity: amount, duration: minutes) */
  value: number;
  /** explicit status; absent on first-version rows (derived from value) */
  status?: LogStatus;
  note?: string;
  /** postponed practice: the day it moves to */
  movedTo?: string | null;
  /** calendar time entries already added (idempotent timer sync) */
  entryIds?: string[];
  /** where it was recorded from when not by hand ("routine", "timer") */
  via?: string;
}

/** A habit definition saved for reuse (never carries practice records). */
export interface HabitTemplate extends BaseEntity {
  name: string;
  category: string;
  definition: Partial<Pick<Habit, "name" | "description" | "icon" | "measure" | "unit" | "schedule" | "timeOfDay" | "why" | "benefit" | "triggers">> & { target: number };
}

/* ---------------------------------------------------------------------------
 * Routines (kept as they are; a step may point to a habit — the routine
 * system of the next phase builds on this)
 * ------------------------------------------------------------------------- */
export interface RoutineStep {
  id: string;
  title: string;
  minutes: number;
  /** checking the step logs this habit (same record, no copy) */
  habitId?: string | null;
}

export interface Routine extends BaseEntity {
  name: string;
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

declare module "@life-os/kernel" {
  interface KernelEvents {
    "habits.habit.completed": { habitId: string; name: string; date: string; areaId: string | null };
    "habits.routine.completed": { routineId: string; name: string; date: string };
    /** published by the calendar's timer (ADR-0011); declared here too so this module can listen to it */
    "calendar.time.tracked": { entryId: string; minutes: number; ref: { type: string; id: string } | null };
  }
}
