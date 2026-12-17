import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "goals";
export const GOAL_ENTITY = "goal";
export const PROJECT_ENTITY = "project";

/* ---------------------------------------------------------------------------
 * Levels (the time horizon of a goal) — independent of its place in the tree
 * ------------------------------------------------------------------------- */
export type GoalLevel = "lifetime" | "long" | "annual" | "quarterly" | "seasonal" | "monthly" | "weekly" | "custom";
export const LEVELS: { value: GoalLevel; label: string; short: string; icon: string }[] = [
  { value: "lifetime", label: "أهداف الحياة الكبرى", short: "الحياة", icon: "telescope" },
  { value: "long", label: "أهداف بعيدة المدى", short: "بعيدة المدى", icon: "mountain" },
  { value: "annual", label: "أهداف سنوية", short: "سنوية", icon: "flag" },
  { value: "quarterly", label: "أهداف فصلية", short: "فصلية", icon: "layers" },
  { value: "seasonal", label: "أهداف موسمية", short: "موسمية", icon: "sun" },
  { value: "monthly", label: "أهداف شهرية", short: "شهرية", icon: "calendar" },
  { value: "weekly", label: "أهداف أسبوعية", short: "أسبوعية", icon: "clock" },
  { value: "custom", label: "فترة مخصصة", short: "مخصصة", icon: "hourglass" },
];
export const LEVEL_LABEL = Object.fromEntries(LEVELS.map((l) => [l.value, l.short])) as Record<GoalLevel, string>;

/* ---------------------------------------------------------------------------
 * Lifecycle: status ≠ progress ≠ schedule (see engine.ts)
 * ------------------------------------------------------------------------- */
/** "active" = in progress (the value is kept for goals written before this version). */
export type GoalStatus = "idea" | "planned" | "active" | "paused" | "done" | "cancelled";
export const STATUSES: { value: GoalStatus; label: string; tone: "neutral" | "accent" | "warn" | "danger" }[] = [
  { value: "idea", label: "فكرة", tone: "neutral" },
  { value: "planned", label: "مخطط له", tone: "neutral" },
  { value: "active", label: "قيد التنفيذ", tone: "accent" },
  { value: "paused", label: "متوقف مؤقتاً", tone: "warn" },
  { value: "done", label: "مكتمل", tone: "accent" },
  { value: "cancelled", label: "ملغى", tone: "danger" },
];
export const GOAL_STATUS_LABEL = Object.fromEntries(STATUSES.map((s) => [s.value, s.label])) as Record<GoalStatus, string>;
/** Goals that still count as "open work". */
export const OPEN_STATUSES: GoalStatus[] = ["idea", "planned", "active", "paused"];

export type Priority = "high" | "medium" | "low";
export const PRIORITY_LABEL: Record<Priority, string> = { high: "عالية", medium: "متوسطة", low: "منخفضة" };

export type GoalKind = "outcome" | "skill" | "maintain" | "project" | "practice";
export const KINDS: { value: GoalKind; label: string; hint: string }[] = [
  { value: "outcome", label: "تحقيق نتيجة", hint: "نتيجة محددة تصل إليها" },
  { value: "skill", label: "اكتساب مهارة", hint: "تعلّم مهارة أو تطويرها" },
  { value: "maintain", label: "محافظة على مستوى", hint: "إبقاء شيء ضمن نطاق" },
  { value: "project", label: "إنجاز مشروع", hint: "عمل له بداية ونهاية" },
  { value: "practice", label: "استمرارية وممارسة", hint: "عمل منتظم متكرر" },
];

export type Method = "simple" | "smart" | "okr" | "milestones";
export const METHODS: { value: Method; label: string }[] = [
  { value: "simple", label: "بسيط" },
  { value: "smart", label: "SMART" },
  { value: "okr", label: "OKR" },
  { value: "milestones", label: "مراحل" },
];

/* ---------------------------------------------------------------------------
 * Measuring progress
 * ------------------------------------------------------------------------- */
export type Measure = "manual" | "binary" | "numeric" | "duration" | "count" | "milestones" | "keyResults" | "children" | "linked";
export const MEASURES: { value: Measure; label: string; hint: string; auto: boolean }[] = [
  { value: "manual", label: "نسبة يدوية", hint: "تقدّر النسبة بنفسك", auto: false },
  { value: "binary", label: "مكتمل / غير مكتمل", hint: "0% حتى يكتمل", auto: false },
  { value: "numeric", label: "قيمة عددية", hint: "من قيمة ابتدائية إلى مستهدفة", auto: false },
  { value: "duration", label: "مدة زمنية", hint: "ساعات أو دقائق", auto: false },
  { value: "count", label: "عدد مرات", hint: "تكرار فعل معيّن", auto: false },
  { value: "milestones", label: "مراحل الإنجاز", hint: "مراحل موزونة", auto: true },
  { value: "keyResults", label: "النتائج الرئيسية", hint: "OKR موزونة", auto: true },
  { value: "children", label: "الأهداف الفرعية", hint: "من تقدم الفروع (موزون)", auto: true },
  { value: "linked", label: "المشاريع والمهام المرتبطة", hint: "من التنفيذ المرتبط", auto: true },
];
export const MEASURE_LABEL = Object.fromEntries(MEASURES.map((m) => [m.value, m.label])) as Record<Measure, string>;

export type Direction = "increase" | "decrease" | "range";
export interface Metric {
  start: number;
  current: number;
  target: number;
  unit: string;
  direction: Direction;
  /** for "range": keep the value between min and max */
  min?: number;
  max?: number;
  /**
   * Where the current value comes from: null = typed by the person; a habit =
   * computed from that habit's records over the goal's dates (ADR-0012). Only
   * the source the person chose counts — linking a habit alone adds nothing.
   * A savings pot (finance, ADR-0019) = the amount saved in it now.
   */
  source?: { type: "habit"; id: string; count: "completed" | "total" } | { type: "savings"; id: string } | null;
}

export interface KeyResult {
  id: string;
  title: string;
  start: number;
  current: number;
  target: number;
  unit?: string;
  /** weight in the goal's progress (default 1; 0 = not counted) */
  weight?: number;
}

export interface Milestone {
  id: string;
  title: string;
  done: boolean;
  doneAt: string | null;
  dueDate: string | null;
  weight: number;
}

export interface Obstacle {
  id: string;
  text: string;
  solution: string;
  resolved: boolean;
}

export interface Smart {
  specific: string;
  measurable: string;
  achievable: string;
  relevant: string;
  timeBound: string;
}

export interface Completion {
  at: string;
  result: string;
  notes: string;
}

export interface Goal extends BaseEntity {
  title: string;
  description: string;
  areaId: string | null;
  /** why I want it — shown to keep motivation */
  why: string;
  level: GoalLevel;
  /** planning period id (periods.ts); null = none */
  periodId: string | null;
  startDate: string | null;
  dueDate: string | null;
  priority: Priority;
  status: GoalStatus;
  kind: GoalKind;
  method: Method;
  measure: Measure;
  metric: Metric | null;
  /** only for measure "manual" */
  manualProgress: number | null;
  keyResults: KeyResult[];
  milestones: Milestone[];
  /** place in the tree; null = top-level */
  parentId: string | null;
  /** weight among its siblings when the parent measures by sub-goals */
  weight: number;
  order: number;
  /** pinned to the dashboard (and to Today) */
  focus: boolean;
  outcome: string;
  successCriteria: string;
  smart: Smart | null;
  resources: string[];
  obstacles: Obstacle[];
  tags: string[];
  notes: string;
  /** a link or a file reference, kept as text */
  attachments: { id: string; title: string; url: string }[];
  needsReview: boolean;
  completion: Completion | null;
  lastProgressAt: string | null;
  archivedAt: string | null;
}

/** Projects stay where they were (the goals module owns them). */
export interface Project extends BaseEntity {
  goalId: string | null;
  title: string;
  status: "next" | "active" | "done";
  dueDate: string | null;
  order: number;
}

export const PROJECT_STATUS_LABEL: Record<Project["status"], string> = {
  next: "التالي",
  active: "قيد العمل",
  done: "منجز",
};

/* ---------------------------------------------------------------------------
 * Planning periods, focus, logs, reviews
 * ------------------------------------------------------------------------- */
export type PeriodKind = "year" | "quarter" | "month" | "week" | "season";

/**
 * Calendar periods exist without a row (their id says what they are, e.g.
 * "y-2026", "m-2026-12"); a row is written only when the person adds a focus,
 * priorities or notes. Seasons always have a row (UUID).
 */
export interface PeriodRow extends BaseEntity {
  kind: PeriodKind;
  name: string;
  start: string;
  end: string;
  focusText: string;
  priorities: string[];
  notes: string;
  color: string;
  archivedAt: string | null;
}

/** A goal in the focus list of a period (its order is its rank). */
export interface FocusEntry extends BaseEntity {
  periodId: string;
  goalId: string;
  order: number;
}

export type ProgressSource = "manual" | "metric" | "keyResult" | "milestone" | "status" | "review";
export interface ProgressEntry extends BaseEntity {
  goalId: string;
  at: string;
  /** overall progress after the update (null when it cannot be computed) */
  value: number | null;
  source: ProgressSource;
  detail: string;
}

/** Changes that must stay visible later: status, period, parent, dates, measure. */
export interface ChangeEntry extends BaseEntity {
  goalId: string;
  at: string;
  field: "status" | "period" | "parent" | "dueDate" | "measure" | "reopened" | "copied";
  from: string;
  to: string;
  note: string;
}

export type GoalDecision = "continue" | "move" | "rescope" | "pause" | "cancel";
export const DECISIONS: { value: GoalDecision; label: string }[] = [
  { value: "continue", label: "الاستمرار" },
  { value: "move", label: "نقل إلى فترة جديدة" },
  { value: "rescope", label: "تعديل النطاق" },
  { value: "pause", label: "إيقاف مؤقت" },
  { value: "cancel", label: "إلغاء" },
];

export interface ReviewSnapshot {
  goalId: string;
  title: string;
  status: GoalStatus;
  progress: number | null;
}

export interface PeriodReview extends BaseEntity {
  periodId: string;
  /** label at the time of the review (the period may be renamed later) */
  periodLabel: string;
  date: string;
  /** the goals of the period as they were, never changed afterwards */
  snapshot: ReviewSnapshot[];
  obstacles: string;
  delays: string;
  lessons: string;
  decisionsText: string;
  nextPriorities: string[];
  decisions: { goalId: string; decision: GoalDecision; toPeriodId: string | null; note: string }[];
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "goals.goal.progressed": { goalId: string; title: string; progress: number };
    "goals.goal.completed": { goalId: string; title: string };
    "goals.review.saved": { id: string; periodId: string };
  }
}
