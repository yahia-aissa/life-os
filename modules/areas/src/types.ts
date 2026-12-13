import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "areas";
export const ASSESSMENT_ENTITY = "area-assessment";

export type AssessmentPeriod = "weekly" | "monthly" | "custom";

export const PERIOD_LABEL: Record<AssessmentPeriod, string> = { weekly: "أسبوعي", monthly: "شهري", custom: "مخصص" };

/**
 * One rating of the wheel of life: how satisfied the person feels with each
 * area (1–10) on a given day. This is a personal feeling, kept apart from goal
 * progress on purpose.
 */
export interface Assessment extends BaseEntity {
  /** local day YYYY-MM-DD */
  date: string;
  period: AssessmentPeriod;
  /** areaId → 1…10 (areas left unrated are absent) */
  scores: Record<string, number>;
  /** areaId → short note about that area */
  notes: Record<string, string>;
  /** general reflection */
  note: string;
}

/** The tabs of an area's page, in order. */
export const AREA_TABS = [
  { value: "overview", label: "نظرة عامة" },
  { value: "vision", label: "الرؤية والطموحات" },
  { value: "subareas", label: "المجالات الفرعية" },
  { value: "goals", label: "الأهداف" },
  { value: "projects", label: "المشاريع" },
  { value: "tasks", label: "المهام" },
  { value: "habits", label: "العادات والروتين" },
  { value: "events", label: "الأنشطة والمواعيد" },
  { value: "notes", label: "الملاحظات والأفكار" },
  { value: "stats", label: "الإحصائيات" },
  { value: "reviews", label: "سجل التقييمات" },
] as const;
export type AreaTab = (typeof AREA_TABS)[number]["value"];

/** Which entity types each item tab shows (and offers for linking). */
export const TAB_TYPES: Partial<Record<AreaTab, string[]>> = {
  goals: ["goal"],
  projects: ["project"],
  tasks: ["task"],
  habits: ["habit", "routine"],
  events: ["event"],
  notes: ["note"],
};

declare module "@life-os/kernel" {
  interface KernelEvents {
    "areas.assessment.saved": { id: string; date: string; period: AssessmentPeriod };
  }
}
