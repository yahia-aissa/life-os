import { defineModule, localDate, matchesSearch, metricsProvider, type AgendaItem, type EntityInfo } from "@life-os/kernel";
import { z } from "zod";
import { ancestors, signals } from "./engine";
import { ActiveProjectsWidget, FocusGoalsWidget } from "./FocusGoalsWidget";
import { GoalsPage } from "./GoalsPage";
import { ProjectsPage } from "./ProjectsPage";
import { currentPeriod, periodId, resolvePeriod } from "./periods";
import { createGoalsService, goalsAreaItems, isOpen } from "./service";
import { GOAL_ENTITY, GOAL_STATUS_LABEL, LEVEL_LABEL, MEASURE_LABEL, MODULE_ID, PROJECT_ENTITY, type Goal } from "./types";

const goalInfo = (g: Goal): EntityInfo => ({ type: GOAL_ENTITY, id: g.id, title: g.title, icon: "goals", path: `/goals?id=${g.id}`, subtitle: `هدف · ${LEVEL_LABEL[g.level]}`, done: g.status === "done" });

export const goalsModule = defineModule({
  id: MODULE_ID,
  name: "الأهداف",
  version: "0.2.0",
  description: "نظام الأهداف الهرمي: من رؤية الحياة إلى الأهداف السنوية والموسمية والشهرية والأسبوعية، مع المشاريع والمراجعات",

  storage: {
    tables: {
      goals: "id, status, order, parentId, periodId",
      projects: "id, goalId, status",
      periods: "id, kind, start",
      focus: "id, periodId, goalId",
      progress: "id, goalId, at",
      changes: "id, goalId, at",
      reviews: "id, periodId, date",
    },
  },

  nav: [
    {
      label: "الأهداف",
      icon: "goals",
      path: "/goals",
      order: 30,
      group: "strategy",
      keywords: ["هدف", "سنوي", "شهري", "أسبوعي", "OKR"],
      children: [
        { id: "overview", label: "لوحة الأهداف", path: "/goals" },
        { id: "all", label: "كل الأهداف", path: "/goals?tab=goals" },
        { id: "tree", label: "شجرة الأهداف", path: "/goals?tab=goals&view=tree", icon: "layers" },
        { id: "periods", label: "الفترات والمراجعات", path: "/goals?tab=periods", icon: "calendar", keywords: ["موسم", "رمضان", "مراجعة"] },
        { id: "reports", label: "تقارير الأهداف", path: "/goals?tab=reports", icon: "chart" },
      ],
    },
    { id: "projects", label: "المشاريع", icon: "layers", path: "/projects", order: 10, group: "execution", keywords: ["مشروع"] },
  ],
  routes: [
    { path: "/goals", component: GoalsPage },
    { path: "/projects", component: ProjectsPage },
  ],
  commands: (ctx) => {
    const service = createGoalsService(ctx);
    return [
      {
        id: "new-goal", label: "هدف جديد", icon: "goals", needsText: true, keywords: ["هدف"],
        run: async ({ text }) => `/goals?id=${(await service.saveGoal({ title: text, level: "annual", periodId: currentPeriod("year"), status: "planned" })).id}`,
      },
      {
        id: "new-project", label: "مشروع جديد", icon: "layers", needsText: true, keywords: ["مشروع"],
        run: async ({ text }) => `/projects?id=${(await service.saveProject({ goalId: null, title: text })).id}`,
      },
    ];
  },
  widgets: [
    { id: "focus-goals", title: "أهداف في التركيز", slots: ["overview"], size: "md", order: 10, component: FocusGoalsWidget },
    { id: "active-projects", title: "المشاريع النشطة", slots: ["overview"], size: "md", order: 12, component: ActiveProjectsWidget },
  ],

  reviewQuestions: [
    { id: "goals-still", prompt: "هل ما زالت أهدافك الحالية مهمة لك؟ ماذا تغيّر؟", periods: ["weekly", "monthly"] },
    { id: "goals-next", prompt: "ما الخطوة الواحدة التي ستُحدث أكبر فرق في أهم هدف الأسبوع القادم؟", periods: ["weekly"] },
    { id: "goals-period", prompt: "راجع أهداف الشهر في صفحة الأهداف (تبويب الفترات): ماذا اكتمل؟ وماذا تنقل إلى الشهر القادم؟", periods: ["monthly"] },
  ],

  metrics: (ctx) => {
    const service = createGoalsService(ctx);
    return metricsProvider(
      () => service.loadEngine(),
      ({ goals, engine }, from, to) => {
        const active = goals.filter((g) => g.status === "active" && !g.archivedAt);
        const measured = active.map((g) => ({ g, v: engine.progress(g).value })).filter((x) => x.v !== null);
        const completed = goals.filter((g) => g.status === "done" && (g.completion?.at ?? localDate(new Date(g.updatedAt))) >= from && (g.completion?.at ?? localDate(new Date(g.updatedAt))) <= to);
        const byArea: Record<string, number> = {};
        for (const g of active) if (g.areaId) byArea[g.areaId] = (byArea[g.areaId] ?? 0) + 1;
        return {
          metrics: measured.length
            ? [{ id: "goals-progress", label: "متوسط تقدم الأهداف النشطة", icon: "goals", value: Math.round(measured.reduce((s, x) => s + x.v!, 0) / measured.length), format: "percent", byArea }]
            : [],
          highlights: completed.map((g) => `حققت هدف «${g.title}» 🎉`),
        };
      },
    );
  },

  /** Deadlines of open goals in the calendar (the goal itself stays in this module). */
  agenda: (ctx) => {
    const service = createGoalsService(ctx);
    return {
      items: async (from, to) =>
        (await service.listGoals()).filter((g) => isOpen(g) && g.dueDate && g.dueDate >= from && g.dueDate <= to).map((g): AgendaItem => ({
          key: `goal-due-${g.id}`, date: g.dueDate!, title: `موعد هدف: ${g.title}`, icon: "goals", path: `/goals?id=${g.id}`, ref: { type: GOAL_ENTITY, id: g.id },
        })),
    };
  },

  areaItems: (ctx) => {
    const service = createGoalsService(ctx);
    return {
      items: async () => {
        const { goals, engine } = await service.loadEngine();
        return goalsAreaItems(goals, await service.projects.list(), engine);
      },
    };
  },

  entities: (ctx) => {
    const service = createGoalsService(ctx);
    return [
      {
        type: GOAL_ENTITY, label: "هدف", plural: "الأهداف", icon: "goals",
        get: async (id) => { const g = await service.getGoal(id); return g && !g.deletedAt ? goalInfo(g) : undefined; },
        search: async (q, limit) => (await service.listGoals()).filter((g) => g.status !== "cancelled" && matchesSearch(g.title, q)).slice(0, limit).map(goalInfo),
      },
      {
        type: PROJECT_ENTITY, label: "مشروع", plural: "المشاريع", icon: "layers",
        get: async (id) => { const p = await service.projects.get(id); return p && !p.deletedAt ? { type: PROJECT_ENTITY, id, title: p.title, icon: "layers", path: `/projects?id=${p.id}`, subtitle: "مشروع", done: p.status === "done" } : undefined; },
        search: async (q, limit) => (await service.projects.list((p) => matchesSearch(p.title, q))).slice(0, limit).map((p) => ({ type: PROJECT_ENTITY, id: p.id, title: p.title, icon: "layers", path: `/projects?id=${p.id}`, subtitle: "مشروع", done: p.status === "done" })),
      },
    ];
  },

  /**
   * The public API of goals (assistant + other modules). Reading tools give the
   * assistant what it needs to help plan; every tool that changes a goal is
   * marked `mutates`, so the assistant asks the person before it runs.
   */
  aiTools: (ctx) => {
    const service = createGoalsService(ctx);
    const describe = async () => {
      const [{ goals, engine }, projects, areas, rows] = await Promise.all([service.loadEngine(), service.projects.list(), ctx.areas.list({ includeArchived: true }), service.periodRows()]);
      return { goals, engine, projects, areas, rows };
    };
    const brief = (g: Goal, d: Awaited<ReturnType<typeof describe>>) => {
      const p = d.engine.progress(g);
      const s = signals(g);
      return {
        id: g.id, title: g.title, level: LEVEL_LABEL[g.level], status: GOAL_STATUS_LABEL[g.status], priority: g.priority,
        area: d.areas.find((a) => a.id === g.areaId)?.name, period: resolvePeriod(g.periodId, d.rows)?.label ?? null,
        parentId: g.parentId, dueDate: g.dueDate, progress: p.value === null ? null : Math.round(p.value), measuredBy: MEASURE_LABEL[g.measure], howComputed: p.explanation,
        flags: Object.entries(s).filter(([k, v]) => v === true && k !== "dueSoon").map(([k]) => k),
        pinned: g.focus,
      };
    };
    return [
      {
        name: "goals_periods",
        description: "الفترات التخطيطية: المواسم المخصصة (رمضان، فصل دراسي…) والفترات التقويمية الحالية، بتواريخ البداية والنهاية",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const rows = await service.periodRows();
          const seasons = rows.filter((r) => r.kind === "season" && !r.archivedAt).map((r) => ({ id: r.id, kind: "season", label: r.name, start: r.start, end: r.end, focus: r.focusText, priorities: r.priorities }));
          const calendar = (["year", "quarter", "month", "week"] as const).map((k) => resolvePeriod(currentPeriod(k), rows)!).map((p) => ({ id: p.id, kind: p.kind, label: p.label, start: p.start, end: p.end }));
          return { seasons, current: calendar };
        },
      },
      {
        name: "goals_week",
        description: "ما يخص أسبوعاً من الأهداف: أهداف التركيز، الأهداف الأسبوعية، المشاريع النشطة، الأولويات، والأهداف المستحقة خلاله",
        mutates: false,
        input: z.object({ from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
        execute: async (input) => {
          const { from, to } = input as { from: string; to: string };
          const d = await describe();
          const weekId = periodId("week", from);
          const monthId = periodId("month", from);
          const focusIds = [...(await service.focusList(weekId)), ...(await service.focusList(monthId))].map((f) => f.goalId);
          const live = d.goals.filter(isOpen);
          const row = d.rows.find((r) => r.id === weekId);
          return {
            focus: [...new Set(focusIds)].map((id) => live.find((g) => g.id === id)).filter((g): g is Goal => !!g).map((g) => brief(g, d)),
            weekly: live.filter((g) => g.periodId === weekId || (g.level === "weekly" && g.dueDate && g.dueDate >= from && g.dueDate <= to)).map((g) => brief(g, d)),
            due: live.filter((g) => g.dueDate && g.dueDate >= from && g.dueDate <= to).map((g) => brief(g, d)),
            pinned: live.filter((g) => g.focus).map((g) => brief(g, d)),
            projects: d.projects.filter((p) => p.status !== "done").map((p) => ({ id: p.id, title: p.title, status: p.status, goal: d.goals.find((g) => g.id === p.goalId)?.title ?? null, areaId: d.goals.find((g) => g.id === p.goalId)?.areaId ?? null })),
            priorities: row?.priorities ?? [],
          };
        },
      },
      {
        name: "goals_overview",
        description: "أهداف المستخدم المفتوحة (فكرة، مخطط، قيد التنفيذ، متوقف) بمستوياتها وفتراتها وتقدمها وطريقة احتسابه ومؤشراتها (متأخر، عقبة، يحتاج مراجعة، لم يُحدَّث)",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const d = await describe();
          return d.goals.filter(isOpen).map((g) => ({
            ...brief(g, d), why: g.why,
            keyResults: g.keyResults.map((k) => ({ id: k.id, title: k.title, current: k.current, target: k.target, unit: k.unit })),
            projects: d.projects.filter((p) => p.goalId === g.id).map((p) => ({ id: p.id, title: p.title, status: p.status })),
          }));
        },
      },
      {
        name: "goals_get",
        description: "تفاصيل هدف واحد: مساره في الشجرة حتى أعلاه، أهدافه الفرعية، العقبات والحلول، المراحل، وآخر تحديثات التقدم",
        mutates: false,
        input: z.object({ goalId: z.string() }),
        execute: async (input) => {
          const { goalId } = input as { goalId: string };
          const d = await describe();
          const g = d.goals.find((x) => x.id === goalId);
          if (!g || g.deletedAt) throw new Error("الهدف غير موجود");
          return {
            ...brief(g, d), description: g.description, why: g.why, outcome: g.outcome, successCriteria: g.successCriteria,
            path: ancestors(d.goals, g.id).map((a) => a.title),
            children: d.engine.children(g.id).map((c) => brief(c, d)),
            obstacles: g.obstacles, milestones: g.milestones.map((m) => ({ title: m.title, done: m.done })),
            recentProgress: (await service.progressHistory(g.id)).slice(0, 10).map((e) => ({ at: e.at, value: e.value, detail: e.detail })),
          };
        },
      },
      {
        name: "goals_focus",
        description: "أهداف التركيز في الفترة الحالية (السنة والفصل والشهر والأسبوع) مرتبة حسب الأولوية، والأهداف المثبتة",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const d = await describe();
          const out: Record<string, unknown[]> = {};
          for (const kind of ["year", "quarter", "month", "week"] as const) {
            const pid = currentPeriod(kind);
            const list = await service.focusList(pid);
            out[resolvePeriod(pid, d.rows)!.label] = list.map((f) => d.goals.find((g) => g.id === f.goalId)).filter((g): g is Goal => !!g && !g.deletedAt).map((g) => brief(g, d));
          }
          return { periods: out, pinned: d.goals.filter((g) => g.focus && isOpen(g)).map((g) => brief(g, d)) };
        },
      },
      {
        name: "goals_update_key_result",
        description: "تحديث القيمة الحالية لنتيجة رئيسية في هدف",
        mutates: true,
        input: z.object({ goalId: z.string(), keyResultId: z.string(), current: z.number() }),
        execute: async (input) => {
          const { goalId, keyResultId, current } = input as { goalId: string; keyResultId: string; current: number };
          const progress = await service.setKeyResult(goalId, keyResultId, current);
          return { progress };
        },
      },
      {
        name: "goals_update_value",
        description: "تحديث القيمة الحالية لهدف يُقاس بقيمة عددية أو مدة أو عدد مرات",
        mutates: true,
        input: z.object({ goalId: z.string(), current: z.number() }),
        execute: async (input) => {
          const { goalId, current } = input as { goalId: string; current: number };
          return { progress: await service.setMetricValue(goalId, current) };
        },
      },
      {
        name: "goals_create",
        description: "إنشاء هدف جديد (أو هدف فرعي لهدف موجود عبر parentId). لا يُستعمل إلا بعد موافقة المستخدم على الصياغة.",
        mutates: true,
        input: z.object({
          title: z.string().min(1),
          description: z.string().optional(),
          level: z.enum(["lifetime", "long", "annual", "quarterly", "seasonal", "monthly", "weekly", "custom"]).optional(),
          parentId: z.string().optional(),
          areaId: z.string().optional(),
          dueDate: z.string().optional(),
          why: z.string().optional(),
        }),
        execute: async (input) => {
          const i = input as { title: string; description?: string; level?: Goal["level"]; parentId?: string; areaId?: string; dueDate?: string; why?: string };
          const level = i.level ?? "custom";
          const periodKind = ({ annual: "year", quarterly: "quarter", monthly: "month", weekly: "week" } as const)[level as "annual"];
          const g = await service.saveGoal({ title: i.title, description: i.description, level, parentId: i.parentId ?? null, areaId: i.areaId ?? null, dueDate: i.dueDate ?? null, why: i.why, status: "planned", measure: "manual", periodId: periodKind ? currentPeriod(periodKind) : null });
          return { id: g.id, title: g.title };
        },
      },
    ];
  },
});

