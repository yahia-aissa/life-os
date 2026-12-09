import type { BaseEntity, Metric } from "@life-os/kernel";

export const MODULE_ID = "reviews";

export type Period = "weekly" | "monthly";

export interface Review extends BaseEntity {
  period: Period;
  /** first day of the period (Saturday for weeks, the 1st for months) */
  start: string;
  end: string;
  status: "draft" | "done";
  step: number;
  /** questionId → answer */
  answers: Record<string, string>;
  /** snapshot of the numbers when the review was completed */
  metrics: Metric[];
  highlights: string[];
  /** up to three priorities for the next period */
  priorities: string[];
  aiSummary: string | null;
}

export const PERIOD_LABEL: Record<Period, string> = { weekly: "المراجعة الأسبوعية", monthly: "المراجعة الشهرية" };

/** Questions owned by the reviews module itself; other modules add theirs via `reviewQuestions`. */
export const CORE_QUESTIONS = [
  { id: "core-wins", prompt: "ما الذي سار بشكل جيد؟ وما الإنجاز الذي تفخر به؟", periods: ["weekly", "monthly"] as Period[] },
  { id: "core-lessons", prompt: "ما الذي لم يسر كما أردت؟ وماذا تعلمت منه؟", periods: ["weekly", "monthly"] as Period[] },
  { id: "core-gratitude", prompt: "على ماذا أنت ممتن في هذه الفترة؟", periods: ["monthly"] as Period[] },
];

declare module "@life-os/kernel" {
  interface KernelEvents {
    "reviews.review.completed": { reviewId: string; period: Period; start: string };
  }
}
