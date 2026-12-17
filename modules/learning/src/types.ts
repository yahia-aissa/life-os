import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "learning";
export const RESOURCE_ENTITY = "resource";
export const SKILL_ENTITY = "skill";

export type ResourceKind = "book" | "course" | "article" | "video" | "podcast";

export interface Resource extends BaseEntity {
  kind: ResourceKind;
  title: string;
  author: string;
  /** total pages / lessons / episodes */
  total: number;
  /** how far along (same unit as total) */
  progress: number;
  status: "want" | "active" | "done" | "dropped";
  startedAt: string | null;
  finishedAt: string | null;
  rating: number | null;
  /* personal library (ADR-0016) — optional, absent on older rows (read through normalizeResource) */
  /** small cover image (data URL, compressed on the device) */
  cover?: string | null;
  category?: string;
  language?: string;
  summary?: string;
  /** key takeaways, one per line */
  benefits?: string[];
}

export interface Skill extends BaseEntity {
  name: string;
  /** 1–5 */
  level: number;
  fromLabel: string;
  toLabel: string;
  nextStep: string;
}

export interface Session extends BaseEntity {
  resourceId: string | null;
  skillId: string | null;
  date: string;
  minutes: number;
  /** units completed in this session (pages, lessons…) */
  units: number;
  /** where the session ended (page reached) — absent on older rows */
  toUnit?: number | null;
  note?: string;
  /** the calendar time entry this session's minutes come from (the one time record) */
  entryId?: string | null;
}

export interface Highlight extends BaseEntity {
  resourceId: string;
  text: string;
  page: number | null;
}

export interface LearningSettings {
  id: "settings";
  yearlyBooks: number;
  /** life area the reading library belongs to (chosen by id) */
  areaId?: string | null;
  /** optional reading habit, recorded from reading sessions (its one record per day) */
  habitId?: string | null;
}

export type ReadingStatus = Resource["status"];
export const STATUS_LABEL: Record<ReadingStatus, string> = { want: "أرغب في قراءته", active: "أقرأ حالياً", done: "مكتمل", dropped: "متوقف" };

export const KIND_LABEL: Record<ResourceKind, { label: string; unit: string; icon: string }> = {
  book: { label: "كتاب", unit: "صفحة", icon: "book" },
  course: { label: "دورة", unit: "درس", icon: "learning" },
  article: { label: "مقال", unit: "جزء", icon: "notebook" },
  video: { label: "فيديو", unit: "دقيقة", icon: "arrow-out" },
  podcast: { label: "بودكاست", unit: "حلقة", icon: "chat" },
};

declare module "@life-os/kernel" {
  interface KernelEvents {
    "learning.resource.finished": { resourceId: string; title: string; kind: ResourceKind };
    "learning.session.logged": { minutes: number; resourceId: string | null; skillId: string | null };
    /** published by the calendar's timer (ADR-0011); declared here too so this module can listen to it */
    "calendar.time.tracked": { entryId: string; minutes: number; ref: { type: string; id: string } | null };
  }
}
