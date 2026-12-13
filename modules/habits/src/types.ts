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
 * Routines (ADR-0013). The routine owns its definition, step order and
 * sessions. Habits, tasks and other items are referenced, never copied; habit
 * practices stay in the habit log, task state in the tasks module, actual time
 * in the calendar's time entries.
 * ------------------------------------------------------------------------- */
/** What a step is. "item" points to any entity (project, skill, a future specialized module…). */
export type StepKind = "activity" | "guide" | "focus" | "break" | "habit" | "task" | "item";
export const STEP_KIND_LABEL: Record<StepKind, string> = {
  activity: "نشاط", guide: "تعليمات وإرشاد", focus: "فترة تركيز", break: "استراحة", habit: "عادة", task: "مهمة", item: "عنصر مرتبط",
};
export const STEP_KIND_ICON: Record<StepKind, string> = {
  activity: "zap", guide: "book", focus: "target", break: "moon", habit: "habits", task: "tasks", item: "link",
};

export interface RoutineStep {
  id: string;
  title: string;
  /** instructions shown while doing it */
  notes?: string;
  kind?: StepKind;
  /** the original item (habit, task, project…) — a reference only */
  ref?: { type: string; id: string } | null;
  /** planned minutes (0 = untimed) */
  minutes: number;
  icon?: string;
  /** optional steps can be skipped without making the session incomplete */
  optional?: boolean;
  /** false = no "skip" button (the session can still be ended) */
  skippable?: boolean;
  /** when the step counts as done ("10 صفحات", "حتى أنهي الورد") */
  criterion?: string;
  /** mixed flow: this step keeps its place (everything before it first) */
  fixed?: boolean;
  /** label of a group of consecutive steps (one level, no nesting) */
  group?: string | null;
  /** @deprecated first version — read as ref {type:"habit"} */
  habitId?: string | null;
}

export type RoutineStatus = "active" | "planned" | "paused" | "archived";
export const ROUTINE_STATUS_LABEL: Record<RoutineStatus, string> = { active: "نشط", planned: "مخطط له", paused: "متوقف مؤقتاً", archived: "مؤرشف" };

/** sequential = in order · flexible = any order · mixed = "fixed" steps keep their place */
export type RoutineFlow = "sequential" | "flexible" | "mixed";
export const FLOW_LABEL: Record<RoutineFlow, string> = { sequential: "بالترتيب", flexible: "بأي ترتيب", mixed: "مختلط" };

/** When the routine is due: the shared recurrence engine, a weekly/monthly quota, or on demand. */
export type RoutineSchedule = HabitSchedule | { kind: "manual" };

/**
 * Another version of the same routine (short, weekend, Ramadan…): a choice
 * and order of the routine's own steps — nothing duplicated.
 */
export interface RoutineVariant {
  id: string;
  name: string;
  /** step ids of the routine, in this version's order */
  stepIds: string[];
  /** planned minutes changed in this version */
  minutes: Record<string, number>;
  /** applies on these days only (empty = any day) */
  weekdays: number[];
  from: string | null;
  to: string | null;
  /** goals planning period (a season), for its name */
  periodId: string | null;
}

export interface Routine extends BaseEntity {
  name: string;
  description?: string;
  /** what the routine is for */
  purpose?: string;
  icon?: string;
  color?: string | null;
  /** free label (روتين الصباح، بداية العمل…) — examples, not a fixed list */
  kind?: string;
  areaId?: string | null;
  timeOfDay: TimeOfDay;
  /** preferred start, minutes after midnight */
  preferredAt?: number | null;
  schedule?: RoutineSchedule;
  startDate?: string | null;
  endDate?: string | null;
  /** goals planning period (seasonal routine) */
  periodId?: string | null;
  status?: RoutineStatus;
  flow?: RoutineFlow;
  steps: RoutineStep[];
  variants?: RoutineVariant[];
  /** what has to be true to start ("بعد صلاة الفجر") */
  conditions?: string;
  notes?: string;
  reminder?: { at: number } | null;
  favorite?: boolean;
  order: number;
  archivedAt?: string | null;
  history?: { date: string; kind: "created" | "steps" | "status" | "schedule" | "review"; note: string }[];
}

export type SessionStatus = "running" | "paused" | "completed" | "partial" | "ended" | "skipped";
export const SESSION_STATUS_LABEL: Record<SessionStatus | "scheduled", string> = {
  scheduled: "مجدولة", running: "قيد التنفيذ", paused: "متوقفة مؤقتاً", completed: "مكتملة", partial: "مكتملة جزئياً", ended: "منتهية مبكراً", skipped: "متخطاة",
};
export type StepStatus = "pending" | "active" | "done" | "partial" | "skipped";
export const STEP_STATUS_LABEL: Record<StepStatus, string> = { pending: "لم تبدأ", active: "قيد التنفيذ", done: "مكتملة", partial: "مكتملة جزئياً", skipped: "متخطاة" };

/** A step as it was when the session started (later edits never rewrite history). */
export type StepSnapshot = Required<Pick<RoutineStep, "id" | "title" | "minutes">> & Pick<RoutineStep, "notes" | "kind" | "ref" | "icon" | "optional" | "skippable" | "criterion" | "fixed" | "group">;

/** What happened to one step in a session. */
export interface StepExecution {
  stepId: string;
  status: StepStatus;
  /** time spent on it while it was the current step (pauses excluded) */
  activeMs: number;
  /** when it last became current (null = not current) */
  since: string | null;
  doneAt: string | null;
  value?: number | null;
  note?: string;
  /** the habit practice this step recorded or used (same record as the habit page) */
  habit?: { habitId: string; date: string; added: number | null; created: boolean } | null;
  /** the original task this step completed */
  task?: { taskId: string; changed: boolean } | null;
}

/** One session of a routine (the actual execution). First-version rows only have `done`. */
export interface RoutineRun extends BaseEntity {
  routineId: string;
  /** local day the session belongs to (its start day, also after midnight) */
  date: string;
  /** @deprecated first version: ids of checked steps */
  done: string[];
  status?: SessionStatus;
  variantId?: string | null;
  /** name, flow and steps as they were at the start */
  snapshot?: { name: string; flow: RoutineFlow; variant: string | null; steps: StepSnapshot[] };
  steps?: StepExecution[];
  current?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  pausedAt?: string | null;
  pausedMs?: number;
  /** the calendar time entry of this session (the only time record) */
  entryId?: string | null;
  note?: string;
}

/** A routine saved for reuse: steps without personal links or records. */
export interface RoutineTemplate extends BaseEntity {
  name: string;
  description: string;
  kind: string;
  timeOfDay: TimeOfDay;
  flow: RoutineFlow;
  steps: Omit<StepSnapshot, "ref">[];
  archivedAt: string | null;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "habits.habit.completed": { habitId: string; name: string; date: string; areaId: string | null };
    "habits.routine.completed": { routineId: string; name: string; date: string };
    "habits.session.finished": { routineId: string; sessionId: string; date: string; status: SessionStatus };
    /** published by the calendar's timer (ADR-0011); declared here too so this module can listen to it */
    "calendar.time.tracked": { entryId: string; minutes: number; ref: { type: string; id: string } | null };
  }
}
