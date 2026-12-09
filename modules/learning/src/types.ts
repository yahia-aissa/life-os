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
}

export interface Highlight extends BaseEntity {
  resourceId: string;
  text: string;
  page: number | null;
}

export interface LearningSettings {
  id: "settings";
  yearlyBooks: number;
}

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
  }
}
