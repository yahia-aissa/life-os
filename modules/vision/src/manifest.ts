import { defineModule } from "@life-os/kernel";
import { z } from "zod";
import { MissionWidget } from "./MissionWidget";
import { createVisionService } from "./service";
import { MODULE_ID } from "./types";
import { VisionPage } from "./VisionPage";

export const visionModule = defineModule({
  id: MODULE_ID,
  name: "رؤيتي",
  version: "0.1.0",
  description: "الرسالة والرؤية والقيم ومجالات الحياة — قمة هيكل الحياة",

  storage: { tables: { statements: "id, updatedAt" } },

  nav: [{ label: "رؤيتي", icon: "compass", path: "/vision", order: 38 }],
  routes: [{ path: "/vision", component: VisionPage }],
  widgets: [{ id: "today-mission", title: "رسالتي", slots: ["today"], size: "full", order: 5, component: MissionWidget }],

  reviewQuestions: [{ id: "vision-closer", prompt: "هل اقتربت هذا الشهر من رؤيتك؟ وأي مجال من حياتك يحتاج انتباهاً أكثر؟", periods: ["monthly"] }],

  aiTools: (ctx) => {
    const service = createVisionService(ctx);
    return [
      {
        name: "vision_get",
        description: "رسالة المستخدم في الحياة ورؤيته وقيمه، ومجالات حياته (والفرعية) مع رؤيته في كل مجال. استعملها لربط النصائح والأهداف بما يريده فعلاً.",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const [s, areas] = await Promise.all([service.get(), ctx.areas.list()]);
          return {
            mission: s?.mission ?? "",
            vision: s?.vision ?? "",
            values: (s?.values ?? []).map((v) => ({ name: v.name, meaning: v.meaning })),
            areas: areas.map((a) => ({ id: a.id, name: a.name, parentId: a.parentId, description: a.description, vision: a.vision })),
          };
        },
      },
    ];
  },
});
