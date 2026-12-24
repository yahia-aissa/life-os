import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "calendar";
export const EVENT_ENTITY = "event";
export const TEMPLATE_ENTITY = "schedule-template";

/* ---------------------------------------------------------------------------
 * Recurrence (one engine for events, blocks and template blocks)
 * ------------------------------------------------------------------------- */
/** Kept for rows written by the first version; read through `normalizeEvent`. */
export type Repeat = { type: "none" } | { type: "daily" } | { type: "weekly"; days: number[] };

export type { Freq, Recurrence } from "@life-os/kernel";
export { NO_REPEAT } from "@life-os/kernel";
import type { Recurrence } from "@life-os/kernel";

/* ---------------------------------------------------------------------------
 * Events and time blocks
 * ------------------------------------------------------------------------- */
/**
 * What the time is for. Colors come from life areas when the item has one;
 * otherwise from this category, through design tokens only.
 */
export type Category = "appointment" | "work" | "focus" | "learning" | "project" | "task" | "habit" | "routine" | "family" | "personal" | "health" | "rest" | "free" | "other";
export const CATEGORIES: { value: Category; label: string; icon: string }[] = [
  { value: "appointment", label: "موعد", icon: "calendar" },
  { value: "work", label: "عمل", icon: "work" },
  { value: "focus", label: "تركيز عميق", icon: "zap" },
  { value: "project", label: "مشروع", icon: "layers" },
  { value: "task", label: "مهمة", icon: "tasks" },
  { value: "learning", label: "تعلم", icon: "learning" },
  { value: "habit", label: "عادة", icon: "habits" },
  { value: "routine", label: "روتين", icon: "clock" },
  { value: "family", label: "العائلة", icon: "users" },
  { value: "personal", label: "شخصي", icon: "user" },
  { value: "health", label: "صحة ورياضة", icon: "heart" },
  { value: "rest", label: "راحة", icon: "moon" },
  { value: "free", label: "وقت حر", icon: "sun" },
  { value: "other", label: "أخرى", icon: "more" },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.value, c.label])) as Record<Category, string>;

/** fixed = keeps its time; flexible = can move; open = available time, nothing assigned */
export type Flex = "fixed" | "flexible" | "open";
export const FLEX_LABEL: Record<Flex, string> = { fixed: "ثابت", flexible: "مرن", open: "وقت مفتوح" };

/** Status of one occurrence of a block (an event has none). Ending a block never completes a task. */
export type BlockStatus = "planned" | "done" | "partial" | "skipped" | "moved";
export const BLOCK_STATUS_LABEL: Record<BlockStatus, string> = { planned: "مخطط", done: "نُفذ", partial: "نُفذ جزئياً", skipped: "لم يُنفذ", moved: "أُعيدت جدولته" };

/** A linked item: the original task/project/goal/habit… is never copied. */
export interface Ref {
  type: string;
  id: string;
}

/** Where an event comes from (future external calendars). Local by default. */
export interface Source {
  kind: "local" | "template" | "program" | "ics" | "google" | "outlook" | "apple";
  /** id in the external calendar, for de-duplication */
  externalId?: string;
  calendar?: string;
}

/**
 * An event (appointment, own data) or a time block (time reserved for
 * something). Times are minutes after local midnight; `end` may pass 1440 for
 * activities that run into the next day.
 */
export interface CalendarEvent extends BaseEntity {
  title: string;
  /** local day of the (first) occurrence */
  date: string;
  /** null = all-day */
  start: number | null;
  end: number | null;
  kind: "event" | "block";
  notes: string;
  /** @deprecated first version — use `rule` (normalizeEvent fills it) */
  repeat?: Repeat;
  /** @deprecated first version — use `rule.until` */
  until?: string | null;
  rule: Recurrence;
  category: Category;
  flex: Flex;
  ref: Ref | null;
  areaId: string | null;
  /** minutes kept free after it (transition time) */
  buffer: number;
  /** the person accepts overlaps with it (no conflict shown) */
  allowOverlap: boolean;
  source: Source;
  /** de-duplication key for generated blocks: "tpl:<template>:<block>:<date>" */
  sourceKey: string | null;
  /** program (seasonal) that produced it */
  programId: string | null;
}

/**
 * One occurrence changed or cancelled without touching the series. Also keeps
 * the status (and the times it had) of a done occurrence, so later edits of the
 * series never rewrite history.
 */
export interface EventException extends BaseEntity {
  eventId: string;
  /** the occurrence's original day */
  date: string;
  cancelled: boolean;
  /** moved to another day/time, retitled… */
  patch: Partial<Pick<CalendarEvent, "date" | "start" | "end" | "title" | "notes">> | null;
  status: BlockStatus | null;
  /** tasks the person says they did in this block (references) */
  doneRefs: Ref[];
}

/** A resolved occurrence on one day. */
export interface Occurrence {
  /** "<eventId>:<original date>" (+ ":next" for the part after midnight) */
  key: string;
  event: CalendarEvent;
  /** the occurrence's original day (exceptions are keyed by it) */
  origin: string;
  /** the day shown */
  date: string;
  start: number | null;
  end: number | null;
  title: string;
  status: BlockStatus | null;
  exception: EventException | null;
  /** part of an occurrence that started the day before */
  continued: boolean;
}

/* ---------------------------------------------------------------------------
 * Templates and seasonal programs
 * ------------------------------------------------------------------------- */
/** A time tied to a prayer of the day: `offset` minutes after (negative = before) — ADR-0024. */
export interface PrayerAnchor {
  prayer: "fajr" | "sunrise" | "dhuhr" | "asr" | "maghrib" | "isha";
  offset: number;
}

export interface TemplateBlock {
  id: string;
  /** 0 = Sunday … 6 = Saturday */
  weekday: number;
  start: number;
  end: number;
  title: string;
  kind: "event" | "block";
  category: Category;
  flex: Flex;
  ref: Ref | null;
  areaId: string | null;
  notes: string;
  /* fixed weekly program (ADR-0024) — optional, absent on older blocks */
  /** colour key of AREA_COLORS; null/absent = the life area's colour */
  color?: string | null;
  /** start and/or end tied to a prayer; `start`/`end` keep the last computed values */
  anchor?: { start?: PrayerAnchor | null; end?: PrayerAnchor | null } | null;
}

export interface ScheduleTemplate extends BaseEntity {
  name: string;
  description: string;
  blocks: TemplateBlock[];
  archivedAt: string | null;
}

/** A program for a planning period of the goals module (Ramadan, a term…). */
export interface SeasonalProgram extends BaseEntity {
  name: string;
  /** goals planning period id (season row or calendar period); null = custom dates only */
  periodId: string | null;
  start: string;
  end: string;
  templateId: string | null;
  priorities: string[];
  /** days the template is not applied (travel, Eid…) */
  exceptions: { date: string; note: string }[];
  /** higher wins when programs overlap */
  rank: number;
  /** template to apply after the season (the usual week), optional */
  returnTemplateId: string | null;
  notes: string;
  archivedAt: string | null;
}

/** Per-week planning notes: priorities and a short reflection. Key: week start day. */
export interface WeekPlan extends BaseEntity {
  /** first day of the week */
  week: string;
  priorities: string[];
  notes: string;
}

/** One block a template would create on a day (before it is saved). */
export interface ScheduledTemplateDraft {
  key: string;
  date: string;
  block: TemplateBlock;
}

/* ---------------------------------------------------------------------------
 * Time tracking (actual time, separate from the plan)
 * ------------------------------------------------------------------------- */
export interface TimeEntry extends BaseEntity {
  title: string;
  /** local day the entry belongs to (day of its start) */
  date: string;
  /** ISO instants; `end` null = running */
  segments: { start: string; end: string | null }[];
  ref: Ref | null;
  areaId: string | null;
  category: Category;
  /** the planned block it carried out, if any */
  blockKey: string | null;
  /** false while a timer runs or is paused; true once finished (or entered by hand) */
  stopped: boolean;
  notes: string;
}

export interface CalendarSettings extends BaseEntity {
  cityId: string;
  showPrayers: boolean;
  dayStart: number;
  dayEnd: number;
  /** 0 = Sunday … 6 = Saturday */
  weekStart: number;
  sleep: { from: number; to: number } | null;
  /** minutes the person wants available for planned activity per weekday (index 0 = Sunday) */
  capacity: number[];
  bufferMinutes: number;
  overloadAlerts: boolean;
  /** template used when no program applies (the usual week) */
  defaultTemplateId: string | null;
  /** weekly planning reminder: weekday and minute, or null */
  planningReminder: { weekday: number; at: number } | null;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "calendar.event.saved": { eventId: string; title: string; date: string };
  }
}
