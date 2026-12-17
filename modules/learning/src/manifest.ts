import { defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { LearningPage } from "./LearningPage";
import { booksFinishedIn, createLearningService, minutesIn, normalizeSkill, roadmapProgress } from "./service";
import { KIND_LABEL, MASTERY_LABEL, MODULE_ID, RESOURCE_ENTITY, SKILL_ENTITY, type Mastery, type Resource, type Skill } from "./types";

const skillInfo = (k: Skill) => { const n = normalizeSkill(k); return { type: SKILL_ENTITY, id: k.id, title: k.name, icon: "growth", path: `/learning?tab=skills&skill=${k.id}`, subtitle: `مهارة · ${MASTERY_LABEL[n.current]}${n.target ? ` ← ${MASTERY_LABEL[n.target]}` : ""}` }; };

const resourceInfo = (r: Resource) => ({
  type: RESOURCE_ENTITY, id: r.id, title: r.title, icon: KIND_LABEL[r.kind].icon, path: r.kind === "book" ? `/learning?tab=books&book=${r.id}` : r.kind === "article" ? `/learning?tab=news&article=${r.id}` : "/learning?tab=courses",
  subtitle: `${KIND_LABEL[r.kind].label}${r.author ? ` · ${r.author}` : ""}`, done: r.status === "done",
});

export const learningModule = defineModule({
  id: MODULE_ID,
  name: "التعلم",
  version: "0.1.0",
  description: "الكتب والدورات والمهارات",

  storage: {
    tables: {
      resources: "id, status, kind",
      skills: "id",
      sessions: "id, date, resourceId, skillId",
      highlights: "id, resourceId",
      interests: "id",
      sources: "id",
      settings: "id",
    },
  },

  nav: [{
    label: "التعلم",
    icon: "learning",
    path: "/learning",
    order: 10,
    group: "knowledge",
    keywords: ["كتاب", "دورة", "مهارة"],
    children: [
      { id: "all", label: "كل مصادر التعلم", path: "/learning" },
      { id: "books", label: "المطالعة والمكتبة", path: "/learning?tab=books", icon: "book", keywords: ["كتب", "قراءة", "مكتبة", "مطالعة"] },
      { id: "courses", label: "الدورات والمصادر", path: "/learning?tab=courses" },
      { id: "skills", label: "المهارات", path: "/learning?tab=skills", icon: "growth" },
      { id: "news", label: "الأخبار والمعرفة", path: "/learning?tab=news", icon: "news", keywords: ["أخبار", "مقال", "مقالات", "RSS", "قائمة القراءة", "معرفة عامة"] },
    ],
  }],
  routes: [{ path: "/learning", component: LearningPage }],

  /* time from the calendar's one timer, linked to a book, becomes a reading session that points to the entry */
  subscriptions: (ctx) => ({
    "calendar.time.tracked": async ({ entryId, minutes, ref }) => {
      await createLearningService(ctx).onTimeTracked(entryId, minutes, ref);
    },
  }),

  areaItems: (ctx) => {
    const service = createLearningService(ctx);
    return {
      items: async () => {
        const s = await service.getSettings();
        if (!s.areaId) return [];
        const books = await service.listBooks();
        const reading = books.filter((b) => b.status === "active");
        return [
          { areaId: s.areaId, type: "page", id: "learning/books", title: "المطالعة والمكتبة", icon: "book", path: "/learning?tab=books", subtitle: `${books.length} كتاباً · ${reading.length} قيد القراءة`, status: "active" },
          ...(await service.listSkills()).filter((k) => k.status === "active").map((k) => ({ areaId: s.areaId!, type: SKILL_ENTITY, id: k.id, title: k.name, icon: "growth", path: `/learning?tab=skills&skill=${k.id}`, subtitle: `مهارة · ${MASTERY_LABEL[k.current]}`, status: "active", progress: roadmapProgress(k).percent })),
          ...reading.map((b) => ({ areaId: s.areaId!, type: RESOURCE_ENTITY, id: b.id, title: b.title, icon: "book", path: `/learning?tab=books&book=${b.id}`, subtitle: b.author || "كتاب", status: "active", progress: Math.round((b.progress / b.total) * 100) })),
        ];
      },
    };
  },

  reviewQuestions: [{ id: "learning-insight", prompt: "ما الفكرة الأهم التي تعلمتها، وكيف ستطبقها؟", periods: ["weekly", "monthly"] }],

  metrics: (ctx) => {
    const service = createLearningService(ctx);
    return metricsProvider(
      async () => {
        const [sessions, resources] = await Promise.all([service.sessions.list(), service.resources.list()]);
        return { sessions, resources: resources.map((r) => ({ ...r, finishedDay: r.finishedAt ? localDate(new Date(r.finishedAt)) : null })) };
      },
      ({ sessions, resources }, from, to) => {
        if (!sessions.length && !resources.length) return { metrics: [] };
        const minutes = minutesIn(sessions, from, to);
        const pages = sessions.filter((s) => s.date >= from && s.date <= to && s.resourceId).reduce((n, s) => n + s.units, 0);
        const finished = resources.filter((r) => r.status === "done" && r.finishedDay && r.finishedDay >= from && r.finishedDay <= to);
        return {
          metrics: [
            { id: "learning-hours", label: "ساعات التعلم", icon: "learning", value: Math.round(minutes / 6) / 10, format: "hours", byArea: minutes ? { learning: Math.round(minutes / 30) } : undefined },
            { id: "learning-units", label: "صفحات ودروس", icon: "book", value: pages, format: "count" },
          ],
          highlights: finished.map((r) => `أنهيت ${KIND_LABEL[r.kind].label} «${r.title}»`),
        };
      },
    );
  },

  entities: (ctx) => {
    const service = createLearningService(ctx);
    return [
      {
        type: RESOURCE_ENTITY, label: "كتاب / دورة", plural: "مصادر التعلم", icon: "book",
        get: async (id) => { const r = await service.resources.get(id); return r && !r.deletedAt ? resourceInfo(r) : undefined; },
        search: async (q, limit) => (await service.resources.list((r) => matchesSearch(`${r.title} ${r.author}`, q))).slice(0, limit).map(resourceInfo),
      },
      {
        type: SKILL_ENTITY, label: "مهارة", plural: "المهارات", icon: "growth",
        get: async (id) => { const s = await service.skills.get(id); return s && !s.deletedAt ? skillInfo(s) : undefined; },
        search: async (q, limit) => (await service.skills.list((s) => matchesSearch(`${s.name} ${s.category ?? ""}`, q))).slice(0, limit).map(skillInfo),
      },
    ];
  },

  aiTools: (ctx) => {
    const service = createLearningService(ctx);
    return [
      {
        name: "learning_overview",
        description: "ما يقرؤه ويتعلمه المستخدم الآن، قائمة القراءة، المهارات، وهدف القراءة السنوي",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const [resources, skills, settings] = await Promise.all([service.resources.list(), service.skills.list(), service.getSettings()]);
          const year = new Date().getFullYear().toString();
          return {
            yearlyGoal: settings.yearlyBooks,
            finishedThisYear: booksFinishedIn(resources, year).map((r) => r.title),
            active: resources.filter((r) => r.status === "active").map((r) => ({ title: r.title, kind: r.kind, progress: `${r.progress}/${r.total}` })),
            wantList: resources.filter((r) => r.status === "want").map((r) => ({ title: r.title, author: r.author, kind: r.kind })),
            skills: skills.map(normalizeSkill).map((s) => ({ name: s.name, category: s.category || undefined, status: s.status, priority: s.priority, level: MASTERY_LABEL[s.current], target: s.target ? MASTERY_LABEL[s.target] : null, roadmap: roadmapProgress(s), nextStep: s.nextStep || undefined })),
          };
        },
      },
      {
        name: "learning_add",
        description: "إضافة كتاب أو دورة إلى قائمة التعلم",
        mutates: true,
        input: z.object({ kind: z.enum(["book", "course", "article", "video", "podcast", "link"]).default("book"), title: z.string().min(1), author: z.string().optional(), total: z.number().min(1).default(200) }),
        execute: async (input) => service.addResource({ ...(input as { kind: "book"; title: string; author?: string; total: number }), status: "want" }),
      },
      {
        name: "learning_create_skill",
        description: "إضافة مهارة إلى «المهارات» بمستواها الحالي والمستهدف (beginner | intermediate | advanced | expert) وتصنيفها",
        mutates: true,
        input: z.object({ name: z.string().min(1).max(120), category: z.string().max(60).optional(), current: z.enum(["beginner", "intermediate", "advanced", "expert"]).default("beginner"), target: z.enum(["beginner", "intermediate", "advanced", "expert"]).optional() }),
        execute: async (input) => {
          const i = input as { name: string; category?: string; current: Mastery; target?: Mastery };
          const k = await service.saveSkillFull({ ...i, target: i.target ?? null });
          return { id: k.id, name: k.name, path: `/learning?tab=skills&skill=${k.id}` };
        },
      },
    ];
  },
});
