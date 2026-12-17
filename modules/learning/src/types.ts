import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "learning";
export const RESOURCE_ENTITY = "resource";
export const SKILL_ENTITY = "skill";

export type ResourceKind = "book" | "course" | "article" | "video" | "podcast" | "link";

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
  /** skills this resource serves (ADR-0017) */
  skillIds?: string[];
  /** web address (courses, videos, articles, links) */
  url?: string;
  /* news & general knowledge (ADR-0021) — articles are resources of kind "article" */
  /** the news source it came from (learning_sources) */
  sourceId?: string | null;
  /** publication day, YYYY-MM-DD (when known) */
  publishedAt?: string | null;
  /** interests it belongs to (learning_interests) */
  interestIds?: string[];
  favorite?: boolean;
}

/** A field of knowledge the person follows (التكنولوجيا، الاقتصاد…). */
export interface Interest extends BaseEntity {
  name: string;
  order: number;
}

/** A favourite news site; `feedUrl` (RSS/Atom) is read from the browser when the site allows it. */
export interface NewsSource extends BaseEntity {
  name: string;
  url: string;
  feedUrl: string;
  interestIds: string[];
  note: string;
}

/** Reading-list states of an article, on the resource's own status field. */
export const ARTICLE_STATUS_LABEL = { want: "للقراءة لاحقاً", done: "مقروءة" } as const;
export const SUGGESTED_INTERESTS = ["التكنولوجيا", "الذكاء الاصطناعي", "الاقتصاد", "العلوم", "الثقافة"];

export interface Skill extends BaseEntity {
  name: string;
  /** @deprecated 1–5 of the first version — read as `current` (normalizeSkill) */
  level: number;
  fromLabel: string;
  toLabel: string;
  nextStep: string;
  /* skills management (ADR-0017) — optional, absent on older rows */
  category?: string;
  current?: Mastery;
  target?: Mastery | null;
  status?: SkillStatus;
  /** a current learning priority */
  priority?: boolean;
  description?: string;
  /** self-assessments, oldest first */
  assessments?: { date: string; level: Mastery; note: string }[];
  /** the learning roadmap: stages of topics */
  roadmap?: RoadmapStage[];
}

export type Mastery = "beginner" | "intermediate" | "advanced" | "expert";
export const MASTERY: Mastery[] = ["beginner", "intermediate", "advanced", "expert"];
export const MASTERY_LABEL: Record<Mastery, string> = { beginner: "مبتدئ", intermediate: "متوسط", advanced: "متقدم", expert: "محترف" };
export type SkillStatus = "active" | "planned" | "paused";
export const SKILL_STATUS_LABEL: Record<SkillStatus, string> = { active: "قيد التعلم", planned: "مخطط لها", paused: "متوقفة" };

export interface RoadmapStage {
  id: string;
  title: string;
  topics: { id: string; title: string; done: boolean; doneAt: string | null }[];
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
  /** what was learned (skill sessions) */
  learned?: string;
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
  link: { label: "رابط", unit: "جزء", icon: "link" },
};

declare module "@life-os/kernel" {
  interface KernelEvents {
    "learning.resource.finished": { resourceId: string; title: string; kind: ResourceKind };
    "learning.session.logged": { minutes: number; resourceId: string | null; skillId: string | null };
  }
}
