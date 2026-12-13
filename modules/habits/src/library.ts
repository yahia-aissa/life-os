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

/* ---------------------------------------------------------------------------
 * Routine examples. Nothing is added until the person picks one and saves it
 * in the builder; habit and task steps are matched there with existing items
 * (or created, with consent) — never duplicated automatically.
 * ------------------------------------------------------------------------- */
export interface LibraryRoutine {
  id: string;
  name: string;
  description: string;
  kind: string;
  timeOfDay: "morning" | "anytime" | "evening";
  flow: "sequential" | "flexible" | "mixed";
  steps: { title: string; minutes: number; kind: "activity" | "guide" | "focus" | "break" | "habit" | "task"; optional?: boolean; notes?: string; criterion?: string; group?: string }[];
}

export const ROUTINE_LIBRARY: LibraryRoutine[] = [
  {
    id: "morning", name: "روتين صباحي متوازن", description: "بداية هادئة: عبادة، حركة، ثم أولويات اليوم", kind: "روتين الصباح", timeOfDay: "morning", flow: "sequential",
    steps: [
      { title: "صلاة الفجر", minutes: 10, kind: "activity" },
      { title: "أذكار الصباح", minutes: 7, kind: "habit", group: "الورد الصباحي" },
      { title: "ورد القرآن", minutes: 10, kind: "habit", group: "الورد الصباحي" },
      { title: "كوب ماء وتمدد خفيف", minutes: 10, kind: "activity" },
      { title: "مراجعة أولويات اليوم", minutes: 5, kind: "guide", notes: "اختر ثلاث أولويات فقط" },
    ],
  },
  {
    id: "work-start", name: "روتين بداية العمل", description: "دخول منظم في يوم العمل", kind: "روتين بداية العمل", timeOfDay: "morning", flow: "sequential",
    steps: [
      { title: "مراجعة البريد والرسائل", minutes: 15, kind: "activity" },
      { title: "تحديد مهمة اليوم الأهم", minutes: 5, kind: "task" },
      { title: "فترة تركيز عميق", minutes: 50, kind: "focus" },
      { title: "استراحة قصيرة", minutes: 10, kind: "break" },
    ],
  },
  {
    id: "learning", name: "روتين التعلم", description: "جلسة تعلم مركزة مع مراجعة", kind: "روتين التعلم والمطالعة", timeOfDay: "anytime", flow: "sequential",
    steps: [
      { title: "مراجعة ما تعلمته سابقاً", minutes: 10, kind: "activity" },
      { title: "تعلم جديد", minutes: 40, kind: "focus" },
      { title: "استراحة", minutes: 5, kind: "break" },
      { title: "تلخيص بكلماتي", minutes: 10, kind: "activity", criterion: "خمس نقاط على الأقل" },
    ],
  },
  {
    id: "evening", name: "روتين المساء", description: "إغلاق اليوم بهدوء", kind: "روتين المساء", timeOfDay: "evening", flow: "flexible",
    steps: [
      { title: "أذكار المساء", minutes: 7, kind: "habit" },
      { title: "تحضير الغد", minutes: 10, kind: "activity" },
      { title: "مطالعة", minutes: 20, kind: "habit", optional: true },
      { title: "يومياتي", minutes: 5, kind: "activity", optional: true },
    ],
  },
  {
    id: "ramadan", name: "روتين رمضان", description: "برنامج موسمي لأيام رمضان", kind: "الروتين الموسمي", timeOfDay: "anytime", flow: "mixed",
    steps: [
      { title: "السحور", minutes: 20, kind: "activity" },
      { title: "ورد القرآن", minutes: 30, kind: "habit" },
      { title: "أذكار وأدعية", minutes: 10, kind: "habit" },
      { title: "قيلولة قصيرة", minutes: 20, kind: "break", optional: true },
    ],
  },
  {
    id: "weekend", name: "روتين يوم العطلة", description: "أبطأ وأخف، مع وقت للعائلة", kind: "روتين العطلة", timeOfDay: "morning", flow: "flexible",
    steps: [
      { title: "فطور مع العائلة", minutes: 40, kind: "activity" },
      { title: "نشاط بدني", minutes: 30, kind: "habit" },
      { title: "ترتيب المنزل", minutes: 30, kind: "activity", optional: true },
    ],
  },
  {
    id: "weekly-review", name: "روتين المراجعة الأسبوعية", description: "نظرة على الأسبوع وتخطيط القادم", kind: "روتين المراجعة والتخطيط", timeOfDay: "evening", flow: "sequential",
    steps: [
      { title: "تفريغ الأفكار المعلقة", minutes: 10, kind: "activity" },
      { title: "مراجعة الأهداف والمهام", minutes: 20, kind: "guide", notes: "من صفحة «المراجعات» أو «الأهداف»" },
      { title: "تخطيط الأسبوع القادم", minutes: 20, kind: "activity", notes: "من «التقويم ← البرنامج الأسبوعي»" },
    ],
  },
];
