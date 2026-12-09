import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "journal";

export interface JournalEntry extends BaseEntity {
  /** local day YYYY-MM-DD — one entry per day */
  date: string;
  /** 1 (very bad) … 5 (great) */
  mood: number | null;
  /** 1 (exhausted) … 5 (full of energy) */
  energy: number | null;
  tags: string[];
  /** promptId → answer */
  answers: Record<string, string>;
  text: string;
}

export const MOODS = [
  { value: 1, emoji: "😞", label: "سيئ جداً" },
  { value: 2, emoji: "😕", label: "سيئ" },
  { value: 3, emoji: "😐", label: "عادي" },
  { value: 4, emoji: "🙂", label: "جيد" },
  { value: 5, emoji: "😄", label: "ممتاز" },
] as const;

export const PROMPTS = [
  { id: "gratitude", text: "ما الذي أنت ممتن له اليوم؟" },
  { id: "learned", text: "ما أهم ما تعلمته؟" },
  { id: "tomorrow", text: "ماذا ستفعل بشكل مختلف غداً؟" },
] as const;

export const SUGGESTED_TAGS = ["نوم جيد", "رياضة", "عمل مكثف", "وقت مع العائلة", "صلاة في وقتها", "توتر", "سفر", "مرض"];

declare module "@life-os/kernel" {
  interface KernelEvents {
    "journal.entry.saved": { date: string; mood: number | null; energy: number | null };
  }
}
