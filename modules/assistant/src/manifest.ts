import { defineModule } from "@life-os/kernel";
import { z } from "zod";
import { AskWidget } from "./AskWidget";
import { AssistantPage } from "./AssistantPage";
import { createAssistantService } from "./service";
import { MODULE_ID } from "./types";

export const assistantModule = defineModule({
  id: MODULE_ID,
  name: "المساعد",
  version: "0.1.0",
  description: "مساعد ذكي يخطط ويحلل ويقترح — بموافقتك",

  storage: {
    tables: {
      conversations: "id, updatedAt",
      messages: "id, conversationId, createdAt",
      actions: "id, conversationId, status",
      memory: "id",
      usage: "id, date",
      settings: "id",
    },
    // the Claude key typed on this device never goes into a backup file (AUD-01)
    secretFields: { settings: ["apiKey"] },
  },

  nav: [{ label: "المساعد الذكي", icon: "sparkles", path: "/assistant", order: 10, group: "system", keywords: ["ذكاء", "مساعد"] }],
  routes: [{ path: "/assistant", component: AssistantPage }],
  widgets: [{ id: "ask", title: "اسأل المساعد", slots: ["today"], size: "full", order: 1, component: AskWidget }],

  aiTools: (ctx) => {
    const service = createAssistantService(ctx);
    return [
      {
        name: "assistant_remember",
        description: "حفظ معلومة عن المستخدم ليتذكرها المساعد (تفضيل، عادة، ظرف ثابت)",
        mutates: true,
        input: z.object({ text: z.string().min(3).max(200) }),
        execute: async (input) => service.remember((input as { text: string }).text),
      },
      {
        // internal: used by the reviews module, hidden from the chat model
        name: "assistant_review_insight",
        description: "قراءة ذكية لمراجعة مكتملة",
        mutates: false,
        input: z.object({ reviewId: z.string() }),
        execute: async (input) => service.reviewInsight((input as { reviewId: string }).reviewId),
      },
    ];
  },
});
