import { NO_REPEAT } from "@life-os/kernel";
import type { HabitSchedule, Measure, TimeOfDay } from "./types";

/**
 * Optional starting points. Nothing here is added to the person's habits
 * unless they choose it, and everything can be edited after. Areas are not
 * named here: the person picks one (areas are their own data).
 */
export interface LibraryHabit {
  name: string;
  icon: string;
  measure: Measure;
  target: number;
  unit: string;
  schedule: HabitSchedule;
  timeOfDay: TimeOfDay;
  why?: string;
}

const daily: HabitSchedule = { kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } };
const perWeek = (times: number): HabitSchedule => ({ kind: "quota", times, per: "week" });

export const LIBRARY: { id: string; label: string; icon: string; habits: LibraryHabit[] }[] = [
  {
    id: "spirit", label: "الجانب الروحي", icon: "heart", habits: [
      { name: "أذكار الصباح", icon: "sun", measure: "binary", target: 1, unit: "", schedule: daily, timeOfDay: "morning" },
      { name: "أذكار المساء", icon: "moon", measure: "binary", target: 1, unit: "", schedule: daily, timeOfDay: "evening" },
      { name: "ورد القرآن", icon: "book", measure: "quantity", target: 5, unit: "صفحات", schedule: daily, timeOfDay: "anytime" },
      { name: "صلاة الفجر في وقتها", icon: "sun", measure: "binary", target: 1, unit: "", schedule: daily, timeOfDay: "morning" },
    ],
  },
  {
    id: "learning", label: "التعلم والمعرفة", icon: "learning", habits: [
      { name: "المطالعة", icon: "book", measure: "quantity", target: 10, unit: "صفحات", schedule: daily, timeOfDay: "anytime" },
      { name: "تعلم لغة", icon: "chat", measure: "duration", target: 20, unit: "دقيقة", schedule: daily, timeOfDay: "anytime" },
      { name: "مراجعة ما تعلمته", icon: "brain", measure: "binary", target: 1, unit: "", schedule: perWeek(2), timeOfDay: "evening" },
    ],
  },
  {
    id: "self", label: "التطوير الشخصي", icon: "growth", habits: [
      { name: "كتابة اليوميات", icon: "edit", measure: "binary", target: 1, unit: "", schedule: daily, timeOfDay: "evening" },
      { name: "التخطيط لليوم", icon: "tasks", measure: "binary", target: 1, unit: "", schedule: daily, timeOfDay: "morning" },
    ],
  },
  {
    id: "health", label: "الصحة والنشاط", icon: "heart", habits: [
      { name: "تمارين رياضية", icon: "flame", measure: "duration", target: 30, unit: "دقيقة", schedule: perWeek(3), timeOfDay: "anytime" },
      { name: "شرب الماء", icon: "zap", measure: "quantity", target: 8, unit: "أكواب", schedule: daily, timeOfDay: "anytime" },
      { name: "مشي", icon: "growth", measure: "duration", target: 30, unit: "دقيقة", schedule: daily, timeOfDay: "evening" },
      { name: "النوم قبل الحادية عشرة", icon: "moon", measure: "binary", target: 1, unit: "", schedule: daily, timeOfDay: "evening" },
    ],
  },
  {
    id: "talents", label: "المواهب والهوايات", icon: "palette", habits: [
      { name: "حصة تدريب", icon: "mic", measure: "duration", target: 30, unit: "دقيقة", schedule: perWeek(3), timeOfDay: "anytime" },
    ],
  },
  {
    id: "work", label: "العمل والتنظيم", icon: "work", habits: [
      { name: "مراجعة الأولويات اليومية", icon: "tasks", measure: "binary", target: 1, unit: "", schedule: { kind: "rule", rule: { ...NO_REPEAT, freq: "weekly", days: [0, 1, 2, 3, 4] } }, timeOfDay: "morning" },
      { name: "صندوق الوارد صفر", icon: "inbox", measure: "binary", target: 1, unit: "", schedule: perWeek(2), timeOfDay: "anytime" },
    ],
  },
  {
    id: "family", label: "العائلة والعلاقات", icon: "users", habits: [
      { name: "وقت للعائلة دون هاتف", icon: "users", measure: "duration", target: 30, unit: "دقيقة", schedule: daily, timeOfDay: "evening" },
      { name: "التواصل مع الأقارب", icon: "chat", measure: "binary", target: 1, unit: "", schedule: perWeek(1), timeOfDay: "anytime" },
    ],
  },
];
