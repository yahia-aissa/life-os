import { addDays, defineModule, localDate, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { JournalPage } from "./JournalPage";
import { averageMood, createJournalService, hasContent } from "./service";
import { TodayJournalWidget } from "./TodayJournalWidget";
import { MODULE_ID, PROMPTS } from "./types";

export const journalModule = defineModule({
  id: MODULE_ID,
  name: "اليوميات",
  version: "0.1.0",
  description: "المزاج والطاقة والتأمل اليومي",

  storage: { tables: { entries: "id, date, updatedAt" } },

  nav: [{ label: "اليوميات", icon: "edit", path: "/journal", order: 30, group: "knowledge", keywords: ["تأمل", "مذكرات"] }],
  routes: [{ path: "/journal", component: JournalPage }],
  widgets: [{ id: "today-journal", title: "يومياتك", slots: ["today"], size: "md", order: 40, component: TodayJournalWidget }],

  reviewQuestions: [{ id: "journal-feel", prompt: "ما الذي أثّر في مزاجك وطاقتك أكثر هذا الأسبوع؟", periods: ["weekly", "monthly"] }],

  metrics: (ctx) => {
    const service = createJournalService(ctx);
    const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
    return metricsProvider(
      async () => (await service.entries.list()).filter(hasContent),
      (all, from, to) => {
        const entries = all.filter((e) => e.date >= from && e.date <= to);
        return {
          metrics: [
            { id: "journal-days", label: "أيام اليوميات", icon: "edit", value: entries.length, format: "count" },
            { id: "journal-mood", label: "متوسط المزاج", icon: "heart", value: avg(entries.filter((e) => e.mood !== null).map((e) => e.mood!)), format: "score", suffix: "/ 5" },
            { id: "journal-energy", label: "متوسط الطاقة", icon: "zap", value: avg(entries.filter((e) => e.energy !== null).map((e) => e.energy!)), format: "score", suffix: "/ 5" },
          ],
        };
      },
    );
  },

  aiTools: (ctx) => {
    const service = createJournalService(ctx);
    return [
      {
        name: "journal_recent",
        description: "ملخص يوميات المستخدم لآخر N يوماً (المزاج، الطاقة، الوسوم، الإجابات)",
        mutates: false,
        input: z.object({ days: z.number().min(1).max(90).default(7) }),
        execute: async (input) => {
          const { days } = input as { days: number };
          const today = localDate();
          const from = addDays(today, -days + 1);
          const entries = (await service.entries.list((e) => e.date >= from)).filter(hasContent).sort((a, b) => a.date.localeCompare(b.date));
          return {
            averageMood: averageMood(entries, from, today),
            entries: entries.map((e) => ({ date: e.date, mood: e.mood, energy: e.energy, tags: e.tags, answers: Object.fromEntries(PROMPTS.map((p) => [p.text, e.answers[p.id] ?? ""])), text: e.text })),
          };
        },
      },
    ];
  },
});
