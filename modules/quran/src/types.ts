import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "quran";
/** The three Quran activities (memorization, review, recitation) as linkable items: routine steps, calendar blocks, goal links. */
export const ACTIVITY_ENTITY = "quran-activity";

/** An ayah by surah (1–114) and its number in the Warsh (last Madani) counting. */
export interface Ref {
  s: number;
  a: number;
}

export type Mastery = "strong" | "good" | "weak";
export const MASTERY_LABEL: Record<Mastery, string> = { strong: "متقن", good: "جيد", weak: "يحتاج تثبيتاً" };

export type ActivityKind = "memorize" | "review" | "recite";
export const KIND_LABEL: Record<ActivityKind, string> = { memorize: "حفظ", review: "مراجعة", recite: "تلاوة" };
export const KIND_ICON: Record<ActivityKind, string> = { memorize: "brain", review: "history", recite: "book" };

/** A memorized portion: a range inside one surah. Overlaps are allowed; counts use their union. */
export interface Segment extends BaseEntity {
  surah: number;
  from: number;
  to: number;
  /** memorized before using the app, or recorded as new memorization */
  origin: "prior" | "new";
  memorizedAt: string | null;
  mastery: Mastery | null;
  lastReviewedAt: string | null;
  /** on the review list */
  review: boolean;
  note: string;
}

/** One recorded activity: what, when, how much. The range may cross surahs (recitation). */
export interface Session extends BaseEntity {
  date: string;
  kind: ActivityKind;
  from: Ref;
  to: Ref;
  mastery: Mastery | null;
  khatmaId: string | null;
  minutes: number | null;
  note: string;
}

export interface Khatma extends BaseEntity {
  name: string;
  startedAt: string;
  /** the next ayah to read (null = from the start) */
  position: Ref | null;
  completedAt: string | null;
}

export type WirdUnit = "ayah" | "hizb" | "juz";
export const WIRD_UNIT_LABEL: Record<WirdUnit, string> = { ayah: "آية", hizb: "حزب", juz: "جزء" };

export interface QuranSettings extends BaseEntity {
  wird: { unit: WirdUnit; amount: number } | null;
  /** life area the module belongs to (chosen by the person, by id) */
  areaId: string | null;
  /** optional habit marked practiced when a recitation is recorded (its record stays in the habits module) */
  habitId: string | null;
  /** daily wird reminder, minutes after midnight */
  reminderAt: number | null;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "quran.session.logged": { sessionId: string; kind: ActivityKind; date: string; verses: number };
  }
}
