import { localDate, normalizeArabic } from "@life-os/kernel";
import type { Priority } from "./types";

/**
 * Deterministic quick-add parser for Arabic input, e.g.
 *   "اتصل بأحمد غداً !1 #عمل"  →  { title: "اتصل بأحمد", dueDate: <tomorrow>, priority: 1, tags: ["عمل"] }
 *
 * Runs offline and instantly. The AI assistant (Haiku) handles anything this
 * parser can't understand — this covers the 80% case for free.
 */
export interface ParsedTask {
  title: string;
  dueDate: string | null;
  priority: Priority;
  tags: string[];
}

const WEEKDAYS: Record<string, number> = {
  الاحد: 0,
  الاثنين: 1,
  الثلاثاء: 2,
  الاربعاء: 3,
  الخميس: 4,
  الجمعه: 5,
  السبت: 6,
};

const PRIORITY_WORDS: Record<string, Priority> = {
  عاجل: 1,
  مهم: 2,
};

function addDays(base: Date, days: number): Date {
  const d = new Date(base);
  d.setDate(d.getDate() + days);
  return d;
}

export function parseQuickAdd(input: string, now: Date = new Date()): ParsedTask {
  let text = ` ${input.trim()} `;
  let dueDate: string | null = null;
  let priority: Priority = 4;
  const tags: string[] = [];

  // #tags
  text = text.replace(/\s#([\p{L}\p{N}_-]+)/gu, (_, tag: string) => {
    tags.push(tag);
    return " ";
  });

  // !1 !2 !3 or !عاجل !مهم
  text = text.replace(/\s!(\d|[\p{L}]+)/gu, (match, value: string) => {
    if (/^[1-3]$/.test(value)) {
      priority = Number(value) as Priority;
      return " ";
    }
    const p = PRIORITY_WORDS[normalizeArabic(value)];
    if (p) {
      priority = p;
      return " ";
    }
    return match;
  });

  // Dates — check longer phrases first
  const tokens = text.split(/\s+/).filter(Boolean);
  const kept: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    const norm = normalizeArabic(token);
    const next = normalizeArabic(tokens[i + 1] ?? "");

    if (dueDate === null) {
      if (norm === "بعد" && (next === "غد" || next === "غدا" || next === "بكره")) {
        dueDate = localDate(addDays(now, 2));
        i++;
        continue;
      }
      if (norm === "اليوم") {
        dueDate = localDate(now);
        continue;
      }
      if (norm === "غدا" || norm === "بكره") {
        dueDate = localDate(addDays(now, 1));
        continue;
      }
      const dayToken = norm === "يوم" && WEEKDAYS[next] !== undefined ? next : norm;
      const weekday = WEEKDAYS[dayToken];
      if (weekday !== undefined) {
        const delta = ((weekday - now.getDay() + 7) % 7) || 7; // next occurrence, never today
        dueDate = localDate(addDays(now, delta));
        if (dayToken === next) i++;
        continue;
      }
    }
    kept.push(token);
  }

  return { title: kept.join(" ").trim(), dueDate, priority, tags };
}
