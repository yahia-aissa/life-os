import { localDate, nowIso, uuidv7, type AreaItem, type BaseEntity, type EntityInfo, type ModuleContext } from "@life-os/kernel";
import { createEngine, projectProgress, wouldCycle, type Engine, type LinkedWork } from "./engine";
import { calendarPeriod, isCalendarPeriod, levelPeriodKind, resolvePeriod } from "./periods";
import {
  GOAL_ENTITY,
  GOAL_STATUS_LABEL,
  MEASURES,
  OPEN_STATUSES,
  PROJECT_ENTITY,
  type ChangeEntry,
  type Completion,
  type FocusEntry,
  type Goal,
  type GoalDecision,
  type GoalStatus,
  type KeyResult,
  type Measure,
  type Metric,
  type Milestone,
  type PeriodReview,
  type PeriodRow,
  type ProgressEntry,
  type ProgressSource,
  type Project,
} from "./types";

export { krProgress, projectProgress } from "./engine";

/* =========================================================================
 * Normalizing: goals written by the first version get today's defaults on
 * read; nothing is rewritten until the person edits the goal.
 * ========================================================================= */

type StoredGoal = BaseEntity & Partial<Omit<Goal, keyof BaseEntity | "status">> & { title: string; status?: string };

export function normalizeGoal(row: StoredGoal): Goal {
  const legacy = row.level === undefined;
  const status = (row.status === "dropped" ? "cancelled" : row.status ?? "active") as GoalStatus;
  const keyResults = (row.keyResults ?? []).map((k) => ({ ...k, weight: k.weight ?? 1 }));
  const dueDate = row.dueDate ?? null;
  return {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    deletedAt: row.deletedAt ?? null,
    title: row.title,
    description: row.description ?? "",
    areaId: row.areaId ?? null,
    why: row.why ?? "",
    // the first version had no levels: a dated goal reads as that year's goal, an undated one as long-term
    level: row.level ?? (dueDate ? "annual" : "long"),
    periodId: row.periodId !== undefined ? row.periodId : legacy && dueDate ? `y-${dueDate.slice(0, 4)}` : null,
    startDate: row.startDate ?? null,
    dueDate,
    priority: row.priority ?? "medium",
    status,
    kind: row.kind ?? "outcome",
    method: row.method ?? (keyResults.length ? "okr" : "simple"),
    // before: key results when there were any, else the goal's projects
    measure: row.measure ?? (keyResults.length ? "keyResults" : "linked"),
    metric: row.metric ?? null,
    manualProgress: row.manualProgress ?? null,
    keyResults,
    milestones: row.milestones ?? [],
    parentId: row.parentId ?? null,
    weight: row.weight ?? 1,
    order: row.order ?? 0,
    focus: row.focus ?? false,
    outcome: row.outcome ?? "",
    successCriteria: row.successCriteria ?? "",
    smart: row.smart ?? null,
    resources: row.resources ?? [],
    obstacles: row.obstacles ?? [],
    tags: row.tags ?? [],
    notes: row.notes ?? "",
    attachments: row.attachments ?? [],
    needsReview: row.needsReview ?? false,
    completion: row.completion ?? null,
    lastProgressAt: row.lastProgressAt ?? null,
    archivedAt: row.archivedAt ?? null,
  };
}

const trimList = (list: readonly string[] | undefined) => [...new Set((list ?? []).map((s) => s.trim()).filter(Boolean))];
const num = (n: unknown, fallback = 0) => (typeof n === "number" && Number.isFinite(n) ? n : fallback);
const isDay = (d: string | null | undefined) => !d || /^\d{4}-\d{2}-\d{2}$/.test(d);

export type GoalInput = Partial<Omit<Goal, keyof BaseEntity | "keyResults" | "milestones" | "obstacles" | "attachments">> & {
  id?: string;
  title: string;
  keyResults?: Array<Omit<KeyResult, "id"> & { id?: string }>;
  milestones?: Array<Partial<Milestone> & { title: string }>;
  obstacles?: Array<{ id?: string; text: string; solution?: string; resolved?: boolean }>;
  attachments?: Array<{ id?: string; title: string; url: string }>;
};

/** Cleans a metric; returns null when it is not usable at all. */
export function cleanMetric(m: Partial<Metric> | null | undefined): Metric | null {
  if (!m) return null;
  const direction = m.direction ?? (num(m.target) < num(m.start) ? "decrease" : "increase");
  return {
    start: num(m.start),
    current: num(m.current, num(m.start)),
    target: num(m.target),
    unit: (m.unit ?? "").trim(),
    direction,
    ...(direction === "range" ? { min: num(m.min), max: num(m.max) } : {}),
    ...(m.source?.type === "habit" && m.source.id ? { source: { type: "habit" as const, id: m.source.id, count: m.source.count === "total" ? ("total" as const) : ("completed" as const) } } : {}),
    ...(m.source?.type === "savings" && m.source.id ? { source: { type: "savings" as const, id: m.source.id } } : {}),
  };
}

/* =========================================================================
 * Service
 * ========================================================================= */

export function createGoalsService(ctx: ModuleContext) {
  const goalsRepo = ctx.repository<Goal>("goals", GOAL_ENTITY);
  const projects = ctx.repository<Project>("projects", PROJECT_ENTITY);
  const periods = ctx.repository<PeriodRow>("periods", "goal-period");
  const focusRepo = ctx.repository<FocusEntry>("focus", "goal-focus");
  const progressLog = ctx.repository<ProgressEntry>("progress", "goal-progress");
  const changes = ctx.repository<ChangeEntry>("changes", "goal-change");
  const reviews = ctx.repository<PeriodReview>("reviews", "goal-review");

  const listGoals = async (opts: { includeArchived?: boolean; includeDeleted?: boolean } = {}) => {
    const rows = opts.includeDeleted ? await goalsRepo.table.toArray() : await goalsRepo.list();
    return rows.map((r) => normalizeGoal(r as StoredGoal)).filter((g) => opts.includeArchived || !g.archivedAt);
  };
  const getGoal = async (id: string) => {
    const row = await goalsRepo.get(id);
    return row ? normalizeGoal(row as StoredGoal) : undefined;
  };
  const mustGet = async (id: string) => {
    const g = await getGoal(id);
    if (!g || g.deletedAt) throw new Error("الهدف غير موجود");
    return g;
  };
  const seasons = () => periods.list();

  async function logChange(goalId: string, field: ChangeEntry["field"], from: string, to: string, note = "") {
    await changes.create({ goalId, at: nowIso(), field, from, to, note });
  }

  /**
   * The items that belong to each project (tasks…), read in one batch: one
   * links query and one read per item type. Used by goals and the projects page.
   */
  async function projectTasks(list: Project[]): Promise<Map<string, EntityInfo[]>> {
    const links = await ctx.links.toMany(list.map((p) => ({ type: PROJECT_ENTITY, id: p.id })), "belongs");
    const byType = new Map<string, string[]>();
    for (const l of links) byType.set(l.sourceType, [...(byType.get(l.sourceType) ?? []), l.sourceId]);
    const info = new Map<string, EntityInfo>();
    for (const [type, ids] of byType) for (const e of await ctx.resolveMany(type, ids)) info.set(`${type}:${e.id}`, e);
    const out = new Map<string, EntityInfo[]>();
    for (const l of links) {
      const e = info.get(`${l.sourceType}:${l.sourceId}`);
      if (e) out.set(l.targetId, [...(out.get(l.targetId) ?? []), e]);
    }
    return out;
  }

  /**
   * Linked execution per goal, read from the modules that own it (single source of truth).
   * A task that belongs to one of the goal's projects counts inside that project only,
   * even when it is also linked to the goal directly (AUD-02). Reads run in parallel (AUD-05).
   */
  async function linkedWork(): Promise<Map<string, LinkedWork>> {
    const out = new Map<string, LinkedWork>();
    const inProjects = new Map<string, Set<string>>(); // goal id → task ids counted through its projects
    const get = (id: string) => {
      let w = out.get(id);
      if (!w) out.set(id, (w = { projects: [], tasks: [], habits: 0 }));
      return w;
    };
    // links and tasks are read in a few batched reads, not one read per item (AUD-05)
    const withGoal = (await projects.list()).filter((p) => p.goalId);
    const members = await projectTasks(withGoal);
    const goalRows = await goalsRepo.list();
    const toGoals = await ctx.links.toMany(goalRows.map((g) => ({ type: GOAL_ENTITY, id: g.id })));
    const taskInfo = new Map((await ctx.resolveMany("task", toGoals.filter((l) => l.sourceType === "task").map((l) => l.sourceId))).map((t) => [t.id, t]));
    for (const p of withGoal) {
      const tasks = members.get(p.id) ?? [];
      get(p.goalId!).projects.push({ title: p.title, progress: projectProgress(p, tasks), done: p.status === "done" });
      const set = inProjects.get(p.goalId!) ?? new Set<string>();
      for (const t of tasks) set.add(t.id);
      inProjects.set(p.goalId!, set);
    }
    for (const l of toGoals) {
      if (l.sourceType === "task") {
        if (inProjects.get(l.targetId)?.has(l.sourceId)) continue;
        const t = taskInfo.get(l.sourceId);
        if (t) get(l.targetId).tasks.push({ title: t.title, done: !!t.done });
      } else if (l.sourceType === "habit" || l.sourceType === "routine") get(l.targetId).habits++;
    }
    return out;
  }

  /**
   * Goals whose value comes from a habit get it from the habits module (its
   * public tool), over the goal's own dates; from a savings pot, the amount saved now. In memory only: the goal row keeps
   * what the person typed, and the habit's records stay the one source.
   */
  async function withHabitValues(goals: Goal[]): Promise<Goal[]> {
    if (!goals.some((g) => g.metric?.source)) return goals;
    const rows = await periods.list();
    return Promise.all(goals.map(async (g) => {
      const src = g.metric?.source;
      if (!g.metric || !src || !["numeric", "count", "duration"].includes(g.measure)) return g;
      if (src.type === "savings") {
        // the amount saved now, from the finance module's public tool (its records stay the one source)
        const r = await ctx.runTool<{ saved: number } | null>("finance_savings_progress", { id: src.id }).catch(() => null);
        return r ? { ...g, metric: { ...g.metric, current: r.saved } } : g;
      }
      const p = resolvePeriod(g.periodId, rows);
      const from = g.startDate ?? p?.start ?? localDate(new Date(g.createdAt));
      const to = g.dueDate ?? p?.end ?? localDate();
      const r = await ctx.runTool<{ completed: number; total: number } | null>("habits_progress", { habitId: src.id, from, to }).catch(() => null);
      if (!r) return g;
      return { ...g, metric: { ...g.metric, current: g.metric.start + (src.count === "total" ? r.total : r.completed) } };
    }));
  }

  async function loadEngine(): Promise<{ goals: Goal[]; engine: Engine }> {
    const [raw, work] = await Promise.all([listGoals({ includeArchived: true }), linkedWork()]);
    const goals = await withHabitValues(raw);
    return { goals, engine: createEngine({ goals, linked: (id) => work.get(id) }) };
  }

  async function logProgress(goal: Goal, source: ProgressSource, detail: string) {
    const { goals, engine } = await loadEngine();
    const fresh = goals.find((g) => g.id === goal.id) ?? goal;
    const value = engine.progress(fresh).value;
    const at = nowIso();
    await progressLog.create({ goalId: goal.id, at, value, source, detail });
    await goalsRepo.update(goal.id, { lastProgressAt: at });
    if (value !== null) await ctx.events.emit("goals.goal.progressed", { goalId: goal.id, title: goal.title, progress: value });
    return value;
  }

  async function validateParent(id: string | undefined, parentId: string | null | undefined) {
    if (!parentId) return;
    const all = await listGoals({ includeArchived: true });
    const parent = all.find((g) => g.id === parentId);
    if (!parent) throw new Error("الهدف الرئيسي غير موجود");
    if (id && wouldCycle(all, id, parentId)) throw new Error("لا يمكن جعل الهدف فرعاً من نفسه أو من أحد فروعه");
  }

  async function validatePeriod(periodId: string | null | undefined) {
    if (!periodId) return;
    if (isCalendarPeriod(periodId)) {
      if (!calendarPeriod(periodId)) throw new Error("فترة غير صالحة");
      return;
    }
    const s = await periods.get(periodId);
    if (!s || s.deletedAt || s.kind !== "season") throw new Error("الموسم غير موجود");
  }

  const service = {
    goals: goalsRepo, projects, periods, focus: focusRepo, progressLog, changes, reviews,
    listGoals, getGoal, loadEngine, linkedWork, projectTasks,

    /* ---------------------------- create & edit ---------------------------- */
    async saveGoal(input: GoalInput): Promise<Goal> {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب عنوان الهدف");
      if (!isDay(input.startDate) || !isDay(input.dueDate)) throw new Error("تاريخ غير صالح");
      if (input.startDate && input.dueDate && input.startDate > input.dueDate) throw new Error("تاريخ البداية بعد تاريخ النهاية");
      if (input.manualProgress !== undefined && input.manualProgress !== null && !Number.isFinite(input.manualProgress)) throw new Error("نسبة غير صالحة");
      await validateParent(input.id, input.parentId);
      await validatePeriod(input.periodId);
      if (input.measure && !MEASURES.some((m) => m.value === input.measure)) throw new Error("طريقة قياس غير معروفة");

      const existing = input.id ? await mustGet(input.id) : undefined;
      const base = existing ?? normalizeGoal({ id: "", createdAt: "", updatedAt: "", deletedAt: null, title, level: "custom" } as StoredGoal);
      const merged: Goal = { ...base, ...stripUndefined(input), title } as Goal;
      const data: Omit<Goal, keyof BaseEntity> = {
        ...omitBase(merged),
        title,
        description: merged.description.trim(),
        why: merged.why.trim(),
        outcome: merged.outcome.trim(),
        successCriteria: merged.successCriteria.trim(),
        notes: merged.notes,
        weight: Math.max(0, num(merged.weight, 1)),
        metric: ["numeric", "duration", "count"].includes(merged.measure) ? cleanMetric(merged.metric) : merged.metric ? cleanMetric(merged.metric) : null,
        manualProgress: merged.manualProgress === null ? null : Math.max(0, Math.min(100, num(merged.manualProgress))),
        keyResults: (input.keyResults ?? base.keyResults).filter((k) => k.title.trim()).map((k) => ({ ...k, id: k.id ?? uuidv7(), title: k.title.trim(), start: num(k.start), current: num(k.current, num(k.start)), target: num(k.target), weight: Math.max(0, num(k.weight, 1)) })),
        milestones: (input.milestones ?? base.milestones).filter((m) => m.title.trim()).map((m) => ({ id: m.id ?? uuidv7(), title: m.title.trim(), done: !!m.done, doneAt: m.doneAt ?? null, dueDate: m.dueDate ?? null, weight: Math.max(0, num(m.weight, 1)) })),
        obstacles: (input.obstacles ?? base.obstacles).filter((o) => o.text.trim()).map((o) => ({ id: o.id ?? uuidv7(), text: o.text.trim(), solution: (o.solution ?? "").trim(), resolved: !!o.resolved })),
        attachments: (input.attachments ?? base.attachments).filter((a) => a.title.trim() || a.url.trim()).map((a) => ({ id: a.id ?? uuidv7(), title: a.title.trim() || a.url.trim(), url: a.url.trim() })),
        resources: trimList(merged.resources),
        tags: trimList(merged.tags),
      };

      if (!existing) {
        const order = (await goalsRepo.list((g) => (g.parentId ?? null) === data.parentId)).length;
        const row = await goalsRepo.create({ ...data, order: input.order ?? order });
        return normalizeGoal(row as StoredGoal);
      }

      // keep a trail of what changed and when
      if (existing.status !== data.status) await logChange(existing.id, "status", existing.status, data.status);
      if (existing.periodId !== data.periodId) await logChange(existing.id, "period", existing.periodId ?? "", data.periodId ?? "");
      if (existing.parentId !== data.parentId) await logChange(existing.id, "parent", existing.parentId ?? "", data.parentId ?? "");
      if (existing.dueDate !== data.dueDate) await logChange(existing.id, "dueDate", existing.dueDate ?? "", data.dueDate ?? "");
      if (existing.measure !== data.measure) await logChange(existing.id, "measure", existing.measure, data.measure);
      const row = await goalsRepo.update(existing.id, data);
      const measureFieldsChanged = ["metric", "keyResults", "milestones", "manualProgress", "measure"].some((k) => JSON.stringify(existing[k as keyof Goal]) !== JSON.stringify(data[k as keyof typeof data]));
      if (measureFieldsChanged) await logProgress(normalizeGoal(row as StoredGoal), "manual", "تعديل طريقة القياس أو قيمها");
      return normalizeGoal((await goalsRepo.get(existing.id)) as StoredGoal);
    },

    /** A copy with the same plan and a fresh start (progress reset, status "planned"). */
    async copyGoal(id: string): Promise<Goal> {
      const g = await mustGet(id);
      const copy = await service.saveGoal({
        ...omitBase(g),
        title: `${g.title} (نسخة)`,
        status: "planned",
        focus: false,
        completion: null,
        lastProgressAt: null,
        archivedAt: null,
        manualProgress: g.measure === "manual" ? null : g.manualProgress,
        metric: g.metric ? { ...g.metric, current: g.metric.start } : null,
        keyResults: g.keyResults.map(({ id: _id, ...k }) => ({ ...k, current: k.start })),
        milestones: g.milestones.map(({ id: _id, ...m }) => ({ ...m, done: false, doneAt: null })),
        obstacles: g.obstacles.map(({ id: _id, ...o }) => o),
        attachments: g.attachments.map(({ id: _id, ...a }) => a),
      });
      await logChange(copy.id, "copied", g.id, copy.id, `نسخة من «${g.title}»`);
      return copy;
    },

    /* ------------------------------ progress ------------------------------ */
    async setManualProgress(id: string, value: number) {
      const g = await mustGet(id);
      if (g.measure !== "manual") throw new Error("التقدم هنا محسوب من طريقة القياس؛ غيّر طريقة القياس إلى «نسبة يدوية» أولاً");
      if (!Number.isFinite(value)) throw new Error("نسبة غير صالحة");
      await goalsRepo.update(id, { manualProgress: Math.max(0, Math.min(100, value)) });
      return logProgress(g, "manual", `نسبة يدوية: ${Math.round(value)}%`);
    },

    async setMetricValue(id: string, current: number) {
      const g = await mustGet(id);
      if (!g.metric || !["numeric", "duration", "count"].includes(g.measure)) throw new Error("هذا الهدف لا يُقاس بقيمة عددية");
      if (g.metric.source) throw new Error("قيمة هذا الهدف تُحسب من سجلات العادة المرتبطة؛ سجّل الممارسة في العادة");
      if (!Number.isFinite(current)) throw new Error("قيمة غير صالحة");
      await goalsRepo.update(id, { metric: { ...g.metric, current } });
      return logProgress(g, "metric", `القيمة الحالية: ${current}${g.metric.unit ? ` ${g.metric.unit}` : ""}`);
    },

    async setKeyResult(id: string, krId: string, current: number) {
      const g = await mustGet(id);
      const kr = g.keyResults.find((k) => k.id === krId);
      if (!kr) throw new Error("النتيجة الرئيسية غير موجودة");
      if (!Number.isFinite(current)) throw new Error("قيمة غير صالحة");
      await goalsRepo.update(id, { keyResults: g.keyResults.map((k) => (k.id === krId ? { ...k, current } : k)) });
      return logProgress(g, "keyResult", `${kr.title}: ${current}${kr.unit ? ` ${kr.unit}` : ""}`);
    },

    async toggleMilestone(id: string, milestoneId: string) {
      const g = await mustGet(id);
      const m = g.milestones.find((x) => x.id === milestoneId);
      if (!m) throw new Error("المرحلة غير موجودة");
      const done = !m.done;
      await goalsRepo.update(id, { milestones: g.milestones.map((x) => (x.id === milestoneId ? { ...x, done, doneAt: done ? localDate() : null } : x)) });
      return logProgress(g, "milestone", `${done ? "أُنجزت" : "أُعيد فتح"} مرحلة «${m.title}»`);
    },

    async progressHistory(goalId: string) {
      return (await progressLog.list((p) => p.goalId === goalId)).sort((a, b) => b.at.localeCompare(a.at));
    },
    async changeHistory(goalId: string) {
      return (await changes.list((c) => c.goalId === goalId)).sort((a, b) => b.at.localeCompare(a.at));
    },

    /* ------------------------------ lifecycle ------------------------------ */
    async setStatus(id: string, status: GoalStatus, completion?: Partial<Completion>) {
      const g = await mustGet(id);
      if (g.status === status) return g;
      const patch: Partial<Goal> = { status };
      if (status === "done") patch.completion = { at: completion?.at ?? localDate(), result: (completion?.result ?? "").trim(), notes: (completion?.notes ?? "").trim() };
      const reopened = g.status === "done" && status !== "done" && status !== "cancelled";
      await goalsRepo.update(id, patch);
      await logChange(id, reopened ? "reopened" : "status", g.status, status, reopened && g.completion ? `كان مكتملاً في ${g.completion.at}` : "");
      await logProgress(g, "status", `الحالة: ${GOAL_STATUS_LABEL[status]}`);
      if (status === "done") await ctx.events.emit("goals.goal.completed", { goalId: id, title: g.title });
      return mustGet(id);
    },

    togglePin: async (id: string) => {
      const g = await mustGet(id);
      return goalsRepo.update(id, { focus: !g.focus });
    },
    setNeedsReview: (id: string, needsReview: boolean) => goalsRepo.update(id, { needsReview }),

    archive: (id: string, archived = true) => goalsRepo.update(id, { archivedAt: archived ? nowIso() : null }),

    /** Soft delete. Sub-goals are kept as they are (they show as top-level while their parent is deleted). */
    removeGoal: (id: string) => goalsRepo.remove(id),
    restoreGoal: (id: string) => goalsRepo.restore(id),
    deletedGoals: async () => (await goalsRepo.table.toArray()).filter((g) => g.deletedAt).map((g) => normalizeGoal(g as StoredGoal)),

    /* ------------------------------ the tree ------------------------------ */
    async moveGoal(id: string, parentId: string | null) {
      const g = await mustGet(id);
      await validateParent(id, parentId);
      if (g.parentId === parentId) return g;
      const order = (await goalsRepo.list((x) => (x.parentId ?? null) === parentId)).length;
      await goalsRepo.update(id, { parentId, order });
      await logChange(id, "parent", g.parentId ?? "", parentId ?? "");
      return mustGet(id);
    },

    async reorder(ids: string[]) {
      for (const [order, id] of ids.entries()) {
        const g = await goalsRepo.get(id);
        if (g && g.order !== order) await goalsRepo.update(id, { order });
      }
    },

    /** Moves a goal to another period; the old period stays in its history and in past reviews. */
    async movePeriod(id: string, periodId: string | null, note = "") {
      const g = await mustGet(id);
      await validatePeriod(periodId);
      if (g.periodId === periodId) return g;
      const all = await seasons();
      const p = resolvePeriod(periodId, all);
      const kind = p?.kind;
      const patch: Partial<Goal> = { periodId };
      // dates that belonged to the old period follow the new one
      const old = resolvePeriod(g.periodId, all);
      if (p && old && g.dueDate === old.end) patch.dueDate = p.end;
      if (p && old && g.startDate === old.start) patch.startDate = p.start;
      if (kind && levelPeriodKind(g.level) !== kind) patch.level = ({ year: "annual", quarter: "quarterly", month: "monthly", week: "weekly", season: "seasonal" } as const)[kind];
      await goalsRepo.update(id, patch);
      await logChange(id, "period", g.periodId ?? "", periodId ?? "", note);
      return mustGet(id);
    },

    /* ------------------------------- projects ------------------------------ */
    async saveProject(input: { id?: string; goalId: string | null; title: string; status?: Project["status"]; dueDate?: string | null }) {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب اسم المشروع");
      const data = { goalId: input.goalId, title, status: input.status ?? "next", dueDate: input.dueDate ?? null };
      if (input.id) return projects.update(input.id, data);
      return projects.create({ ...data, order: await projects.table.count() });
    },
    removeProject: (id: string) => projects.remove(id),

    /* -------------------------------- focus -------------------------------- */
    async focusList(periodId: string) {
      return (await focusRepo.list((f) => f.periodId === periodId)).sort((a, b) => a.order - b.order);
    },
    async addFocus(periodId: string, goalId: string) {
      await mustGet(goalId);
      const list = await service.focusList(periodId);
      if (list.some((f) => f.goalId === goalId)) return;
      await focusRepo.create({ periodId, goalId, order: list.length });
    },
    /** Out of focus only: the goal itself is not touched. */
    async removeFocus(periodId: string, goalId: string) {
      for (const f of await service.focusList(periodId)) if (f.goalId === goalId) await focusRepo.remove(f.id);
    },
    async reorderFocus(periodId: string, goalIds: string[]) {
      const list = await service.focusList(periodId);
      for (const [order, goalId] of goalIds.entries()) {
        const f = list.find((x) => x.goalId === goalId);
        if (f && f.order !== order) await focusRepo.update(f.id, { order });
      }
    },

    /* ------------------------------- periods ------------------------------- */
    listSeasons: async () => (await periods.list((p) => p.kind === "season")).sort((a, b) => a.start.localeCompare(b.start)),
    periodRows: seasons,

    async saveSeason(input: { id?: string; name: string; start: string; end: string; focusText?: string; priorities?: string[]; notes?: string; color?: string }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم الموسم");
      if (!isDay(input.start) || !isDay(input.end) || !input.start || !input.end) throw new Error("حدد تاريخ البداية والنهاية");
      if (input.start > input.end) throw new Error("تاريخ البداية بعد تاريخ النهاية");
      const data = { kind: "season" as const, name, start: input.start, end: input.end, focusText: (input.focusText ?? "").trim(), priorities: trimList(input.priorities), notes: input.notes ?? "", color: input.color ?? "gold", archivedAt: null };
      if (input.id) return periods.update(input.id, data);
      return periods.create(data);
    },
    removeSeason: (id: string) => periods.remove(id),

    /** Focus text, priorities and notes of any period (a calendar period gets its row on first write). */
    async savePeriodNotes(periodId: string, patch: Partial<Pick<PeriodRow, "focusText" | "priorities" | "notes">>) {
      const clean = { ...patch, ...(patch.priorities ? { priorities: trimList(patch.priorities) } : {}) };
      const row = await periods.get(periodId);
      if (row) {
        if (row.deletedAt) await periods.restore(periodId);
        return periods.update(periodId, clean);
      }
      const cal = calendarPeriod(periodId);
      if (!cal) throw new Error("الفترة غير موجودة");
      return periods.create({ id: periodId, kind: cal.kind, name: "", start: cal.start, end: cal.end, focusText: "", priorities: [], notes: "", color: "gold", archivedAt: null, ...clean });
    },

    /* ------------------------------- reviews ------------------------------- */
    async listReviews(periodId?: string) {
      return (await reviews.list((r) => !periodId || r.periodId === periodId)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
    },

    /**
     * Saves a period review with a snapshot of its goals as they are now, then
     * applies the person's decision for each unfinished goal. The snapshot is
     * never changed afterwards, so moving a goal does not rewrite the past.
     */
    async saveReview(input: {
      periodId: string;
      date?: string;
      goalIds: string[];
      obstacles?: string;
      delays?: string;
      lessons?: string;
      decisionsText?: string;
      nextPriorities?: string[];
      decisions?: { goalId: string; decision: GoalDecision; toPeriodId?: string | null; note?: string }[];
    }): Promise<PeriodReview> {
      const all = await seasons();
      const period = resolvePeriod(input.periodId, all);
      if (!period) throw new Error("الفترة غير موجودة");
      const { goals, engine } = await loadEngine();
      const snapshot = input.goalIds.map((id) => goals.find((g) => g.id === id)).filter((g) => !!g).map((g) => ({ goalId: g.id, title: g.title, status: g.status, progress: engine.progress(g).value }));
      const decisions = (input.decisions ?? []).filter((d) => snapshot.some((s) => s.goalId === d.goalId));
      for (const d of decisions) if (d.decision === "move" && !d.toPeriodId) throw new Error("اختر الفترة الجديدة للأهداف المنقولة");
      const review = await reviews.create({
        periodId: input.periodId,
        periodLabel: period.label,
        date: input.date ?? localDate(),
        snapshot,
        obstacles: (input.obstacles ?? "").trim(),
        delays: (input.delays ?? "").trim(),
        lessons: (input.lessons ?? "").trim(),
        decisionsText: (input.decisionsText ?? "").trim(),
        nextPriorities: trimList(input.nextPriorities),
        decisions: decisions.map((d) => ({ goalId: d.goalId, decision: d.decision, toPeriodId: d.toPeriodId ?? null, note: (d.note ?? "").trim() })),
      });
      for (const d of decisions) {
        const note = `مراجعة ${period.label}`;
        if (d.decision === "move") await service.movePeriod(d.goalId, d.toPeriodId!, note);
        else if (d.decision === "pause") await service.setStatus(d.goalId, "paused");
        else if (d.decision === "cancel") await service.setStatus(d.goalId, "cancelled");
        else if (d.decision === "rescope") await service.setNeedsReview(d.goalId, true);
      }
      for (const s of snapshot) await progressLog.create({ goalId: s.goalId, at: nowIso(), value: s.progress, source: "review", detail: reviewNote(period.label) });
      await ctx.events.emit("goals.review.saved", { id: review.id, periodId: review.periodId });
      return review;
    },
  };
  return service;
}

const reviewNote = (label: string) => `مراجعة ${label}`;

function stripUndefined<T extends object>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
function omitBase<T extends Partial<BaseEntity>>(g: T): Omit<T, keyof BaseEntity> {
  const { id: _i, createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = g;
  return rest as Omit<T, keyof BaseEntity>;
}

export type GoalsService = ReturnType<typeof createGoalsService>;

/** Open = still to work on (idea, planned, active, paused), not archived. */
export const isOpen = (g: Goal) => OPEN_STATUSES.includes(g.status) && !g.archivedAt;

/**
 * Goals and projects as life-area items. Status is reported in the shape the
 * areas module reads ("active" for open goals), and progress only when the
 * goal has a measurable value.
 */
export function goalsAreaItems(goals: Goal[], projectsList: Project[], engine: Engine): Omit<AreaItem, "via">[] {
  const live = goals.filter((g) => !g.deletedAt && !g.archivedAt && g.status !== "cancelled");
  const byId = new Map(live.map((g) => [g.id, g]));
  const out: Omit<AreaItem, "via">[] = [];
  for (const g of live) {
    if (!g.areaId) continue;
    const value = engine.progress(g).value;
    out.push({
      areaId: g.areaId, type: GOAL_ENTITY, id: g.id, title: g.title, icon: "goals", path: `/goals?id=${g.id}`, subtitle: "هدف",
      status: g.status === "done" ? "done" : g.status === "paused" ? "paused" : "active", done: g.status === "done",
      progress: value === null ? null : Math.round(value), date: g.dueDate ?? undefined,
    });
  }
  for (const p of projectsList) {
    const goal = p.goalId ? byId.get(p.goalId) : undefined;
    if (p.deletedAt || !goal?.areaId) continue;
    out.push({ areaId: goal.areaId, type: PROJECT_ENTITY, id: p.id, title: p.title, icon: "layers", path: `/projects?id=${p.id}`, subtitle: `مشروع · ${goal.title}`, status: p.status, done: p.status === "done", date: p.dueDate ?? undefined });
  }
  return out;
}

/** Measures that compute themselves from data (no manual editing of the result). */
export const isAutoMeasure = (m: Measure) => MEASURES.find((x) => x.value === m)?.auto ?? false;
