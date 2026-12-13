import { defineModule, matchesSearch, type EntityInfo } from "@life-os/kernel";
import { z } from "zod";
import { MissionWidget } from "./MissionWidget";
import { createVisionService, FUTURE_SELF_SHEET, horizonLabel, LEGACY_SHEET, MISSION_SHEET } from "./service";
import { MODULE_ID, ROLE_ENTITY, VISION_TABS, VALUE_ENTITY, VISION_ENTITY, type CoreValue, type LifeRole, type Vision } from "./types";
import { VisionPage } from "./VisionPage";

const visionInfo = (v: Vision): EntityInfo => ({ type: VISION_ENTITY, id: v.id, title: v.title, icon: "telescope", path: `/vision?tab=visions&id=${v.id}`, subtitle: `رؤية · ${horizonLabel(v)}` });
const valueInfo = (v: CoreValue): EntityInfo => ({ type: VALUE_ENTITY, id: v.id, title: v.name, icon: v.icon, path: `/vision?tab=values&id=${v.id}`, subtitle: "قيمة" });
const roleInfo = (r: LifeRole): EntityInfo => ({ type: ROLE_ENTITY, id: r.id, title: r.name, icon: r.icon, path: `/vision?tab=roles&id=${r.id}`, subtitle: "دور" });

const SOURCE_TYPES = ["goal", "project", "habit", "routine", "task", "note"] as const;
const TARGETS = { vision: VISION_ENTITY, value: VALUE_ENTITY, role: ROLE_ENTITY } as const;

export const visionModule = defineModule({
  id: MODULE_ID,
  name: "رؤيتي",
  version: "0.2.0",
  description: "الرسالة الشخصية والرؤى المستقبلية والقيم والأدوار والهوية المنشودة والإرث — المرجع الأعلى للأهداف والقرارات",

  storage: {
    tables: {
      statements: "id, updatedAt",
      visions: "id, updatedAt",
      values: "id, updatedAt",
      roles: "id, updatedAt",
      board: "id, updatedAt",
      images: "id, updatedAt",
      reviews: "id, date, updatedAt",
      history: "id, docKey, updatedAt",
    },
  },

  nav: [{
    label: "رؤيتي",
    icon: "compass",
    path: "/vision",
    order: 10,
    group: "strategy",
    keywords: ["الرسالة", "القيم", "الأدوار", "الرؤية"],
    children: VISION_TABS.map((t) => ({ id: t.value, label: t.label, icon: t.icon, path: t.value === "home" ? "/vision" : `/vision?tab=${t.value}` })),
  }],
  routes: [{ path: "/vision", component: VisionPage }],
  widgets: [{ id: "today-mission", title: "رسالتي", slots: ["today"], size: "full", order: 5, component: MissionWidget }],

  reviewQuestions: [{ id: "vision-closer", prompt: "هل اقتربت هذا الشهر من رؤيتك؟ وأي قيمة أو دور يحتاج انتباهاً أكثر؟", periods: ["monthly"] }],

  entities: (ctx) => {
    const service = createVisionService(ctx);
    return [
      {
        type: VISION_ENTITY, label: "رؤية", plural: "الرؤى", icon: "telescope",
        get: async (id) => { const v = await service.visions.get(id); return v && !v.deletedAt ? visionInfo(v) : undefined; },
        search: async (q, limit) => (await service.listVisions()).filter((v) => matchesSearch(`${v.title} ${v.description}`, q)).slice(0, limit).map(visionInfo),
      },
      {
        type: VALUE_ENTITY, label: "قيمة", plural: "القيم", icon: "star",
        get: async (id) => { const v = await service.values.get(id); return v && !v.deletedAt ? valueInfo(v) : undefined; },
        search: async (q, limit) => (await service.listValues()).filter((v) => matchesSearch(`${v.name} ${v.definition}`, q)).slice(0, limit).map(valueInfo),
      },
      {
        type: ROLE_ENTITY, label: "دور", plural: "الأدوار", icon: "users",
        get: async (id) => { const r = await service.roles.get(id); return r && !r.deletedAt ? roleInfo(r) : undefined; },
        search: async (q, limit) => (await service.listRoles()).filter((r) => matchesSearch(`${r.name} ${r.description}`, q)).slice(0, limit).map(roleInfo),
      },
    ];
  },

  /** Visions, values and roles appear in the dashboard of the life areas they are tied to. */
  areaItems: (ctx) => {
    const service = createVisionService(ctx);
    return {
      items: async () => {
        const [visions, values, roles] = await Promise.all([service.listVisions(), service.listValues(), service.listRoles()]);
        return [
          ...visions.flatMap((v) => v.areaIds.map((areaId) => ({ ...visionInfo(v), areaId }))),
          ...values.flatMap((v) => v.areaIds.map((areaId) => ({ ...valueInfo(v), areaId }))),
          ...roles.filter((r) => r.areaId).map((r) => ({ ...roleInfo(r), areaId: r.areaId! })),
        ];
      },
    };
  },

  aiTools: (ctx) => {
    const service = createVisionService(ctx);
    return [
      {
        name: "vision_get",
        description: "المرجع الأعلى للمستخدم: رسالته وغايته ومبادئه، رؤاه المستقبلية (الشاملة و5 و10 و20 سنة…)، قيمه، أدواره، الهوية التي يطمح إليها، الإرث الذي يريد تركه، ورؤيته في كل مجال من مجالات حياته. استعملها لربط النصائح والأهداف والقرارات بما يريده فعلاً.",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          await service.migrate();
          const [mission, futureSelf, legacy, visions, values, roles, areas, reviews] = await Promise.all([
            service.sheet(MISSION_SHEET), service.sheet(FUTURE_SELF_SHEET), service.sheet(LEGACY_SHEET),
            service.listVisions(), service.listValues(), service.listRoles(), ctx.areas.list(), service.listReviews(),
          ]);
          return {
            mission,
            visions: visions.map((v) => ({ id: v.id, horizon: horizonLabel(v), title: v.title, description: v.description, targetDate: v.targetDate, ambitions: v.ambitions, areas: v.areaIds })),
            values: values.map((v) => ({ id: v.id, name: v.name, definition: v.definition, behaviors: v.behaviors })),
            roles: roles.map((r) => ({ id: r.id, name: r.name, description: r.description, responsibilities: r.responsibilities, ambitions: r.ambitions, area: r.areaId })),
            futureSelf,
            legacy,
            areas: areas.map((a) => ({ id: a.id, name: a.name, parentId: a.parentId, description: a.description, vision: a.vision })),
            lastReview: reviews[0] ? { date: reviews[0].date, decisions: reviews[0].decisions } : null,
          };
        },
      },
      {
        name: "vision_serving",
        description: "ما الرؤى والقيم والأدوار التي يخدمها عنصر (هدف، مشروع، عادة، مهمة…)، أو العكس: ما الذي يخدم رؤية أو قيمة أو دوراً.",
        mutates: false,
        input: z.object({ type: z.string().describe("goal | project | habit | task | vision | core-value | life-role"), id: z.string() }),
        execute: async ({ type, id }) => {
          const ref = { type, id };
          const isVisionSide = [VISION_ENTITY, VALUE_ENTITY, ROLE_ENTITY].includes(type);
          const items = isVisionSide ? await service.servedBy(ref) : await service.serves(ref);
          return { direction: isVisionSide ? "served-by" : "serves", items: items.map((x) => ({ type: x.info.type, id: x.info.id, title: x.info.title })) };
        },
      },
      {
        name: "vision_link",
        description: "يربط عنصراً (هدفاً أو مشروعاً أو عادة…) برؤية أو قيمة أو دور يخدمه.",
        mutates: true,
        input: z.object({
          sourceType: z.enum(SOURCE_TYPES),
          sourceId: z.string(),
          target: z.enum(["vision", "value", "role"]),
          targetId: z.string(),
        }),
        execute: async ({ sourceType, sourceId, target, targetId }) => {
          const targetRef = { type: TARGETS[target as keyof typeof TARGETS], id: targetId as string };
          const [source, dest] = await Promise.all([ctx.resolve({ type: sourceType, id: sourceId }), ctx.resolve(targetRef)]);
          if (!source) throw new Error("العنصر غير موجود");
          if (!dest) throw new Error("الرؤية أو القيمة أو الدور غير موجود");
          await service.link({ type: sourceType, id: sourceId }, targetRef);
          return { linked: `${source.title} ← يخدم → ${dest.title}` };
        },
      },
    ];
  },
});
