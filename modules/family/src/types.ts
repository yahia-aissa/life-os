import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "family";
export const PERSON_ENTITY = "person";
export const ACTIVITY_ENTITY = "family-activity";
export const OCCASION_ENTITY = "occasion";
/** The built-in life area «العائلة والعلاقات الاجتماعية» (by id, never by name). */
export const FAMILY_AREA = "family";

/** A group of people the person names (العائلة، الأصدقاء، الزملاء…). */
export interface Group extends BaseEntity {
  name: string;
  order: number;
}

/**
 * Someone in the person's circle. Personal organisation only (no sharing, no
 * contact sync). Contact fields are optional and never sent to the assistant.
 */
export interface Person extends BaseEntity {
  name: string;
  /** free text: أب، أخت، صديق، جار… */
  relation: string;
  groupIds: string[];
  phone: string;
  email: string;
  note: string;
}

export type OccasionKind = "birthday" | "anniversary" | "religious" | "social" | "other";
export const OCCASION_KIND_LABEL: Record<OccasionKind, string> = { birthday: "ميلاد", anniversary: "ذكرى", religious: "مناسبة دينية", social: "مناسبة اجتماعية", other: "أخرى" };

/** An important date: once, or every year on the same day. */
export interface Occasion extends BaseEntity {
  title: string;
  kind: OccasionKind;
  /** the (first) day, YYYY-MM-DD */
  date: string;
  yearly: boolean;
  personIds: string[];
  /** days before to be reminded (null = no reminder; 0 = on the day) */
  remindDays: number | null;
  note: string;
}

export type ActivityKind = "visit" | "meeting" | "outing" | "family" | "other";
export const ACTIVITY_KIND_LABEL: Record<ActivityKind, string> = { visit: "زيارة", meeting: "لقاء", outing: "نزهة", family: "نشاط عائلي", other: "أخرى" };
export type ActivityStatus = "idea" | "planned" | "done" | "cancelled";
export const ACTIVITY_STATUS_LABEL: Record<ActivityStatus, string> = { idea: "فكرة", planned: "مخطط", done: "تم", cancelled: "أُلغي" };

/** A shared activity. Its day and time show in the calendar and Today through `agenda` (not copied there). */
export interface Activity extends BaseEntity {
  title: string;
  kind: ActivityKind;
  status: ActivityStatus;
  /** null = not scheduled yet (an idea) */
  date: string | null;
  /** minutes since midnight, optional */
  start: number | null;
  end: number | null;
  place: string;
  personIds: string[];
  note: string;
}

export interface FamilySettings {
  id: "settings";
  areaId: string | null;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "family.activity.completed": { activityId: string; title: string; date: string | null };
  }
}
