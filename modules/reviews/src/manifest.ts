import { defineModule } from "@life-os/kernel";
import { z } from "zod";
import { ReviewDueWidget, UpcomingReviewsWidget } from "./ReviewDueWidget";
import { ReviewsPage } from "./ReviewsPage";
import { createReviewsService } from "./service";
import { CORE_QUESTIONS, MODULE_ID } from "./types";

export const reviewsModule = defineModule({
  id: MODULE_ID,
  name: "المراجعات",
  version: "0.1.0",
  description: "المراجعات الأسبوعية والشهرية",

  storage: { tables: { reviews: "id, [period+start], start, status" } },

  nav: [{ label: "المراجعات", icon: "history", path: "/reviews", order: 10, group: "insights", keywords: ["مراجعة", "أسبوعية", "شهرية"] }],
  routes: [{ path: "/reviews", component: ReviewsPage }],
  widgets: [
    { id: "review-due", title: "المراجعة", slots: ["today"], size: "full", order: 5, component: ReviewDueWidget },
    { id: "upcoming-reviews", title: "المراجعات القادمة", slots: ["overview"], size: "md", order: 42, component: UpcomingReviewsWidget },
  ],

  aiTools: (ctx) => {
    const service = createReviewsService(ctx);
    return [
      {
        name: "reviews_recent",
        description: "آخر مراجعات المستخدم (الإجابات والأولويات والأرقام)",
        mutates: false,
        input: z.object({ limit: z.number().min(1).max(12).default(3) }),
        execute: async (input) => {
          const { limit } = input as { limit: number };
          const all = (await service.reviews.list()).sort((a, b) => b.start.localeCompare(a.start)).slice(0, limit);
          const prompts = new Map(CORE_QUESTIONS.map((q) => [q.id, q.prompt]));
          return all.map((r) => ({
            id: r.id, period: r.period, start: r.start, end: r.end, status: r.status, priorities: r.priorities,
            metrics: r.metrics.map((m) => ({ label: m.label, value: m.value })),
            answers: Object.entries(r.answers).map(([id, a]) => ({ question: prompts.get(id) ?? id, answer: a })),
          }));
        },
      },
    ];
  },
});
