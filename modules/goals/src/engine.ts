import { daysBetween, localDate } from "@life-os/kernel";
import { MEASURE_LABEL, type Goal, type KeyResult, type Metric, type Milestone } from "./types";

/**
 * The progress engine. Pure and central: every view, widget, report and AI
 * tool reads progress from here, never computes its own.
 *
 * Rules
 *  - one measure per goal decides its progress; nothing else is added on top;
 *  - an achievement counts once: tasks inside a project count through the
 *    project only; a sub-goal counts in its parent only when the parent
 *    measures by sub-goals;
 *  - no data → null ("not measurable yet"), never an invented 0% or 100%;
 *  - time passing is not progress; status and schedule are separate signals;
 *  - cancelled and archived sub-goals are left out, and the explanation says so.
 */

export interface Part {
  label: string;
  /** 0–100, or null when this part has no data */
  value: number | null;
  weight: number;
}

export interface ProgressResult {
  /** 0–100, or null when it cannot be computed */
  value: number | null;
  /** how the number was obtained, in Arabic, for the person */
  explanation: string;
  parts: Part[];
  /** true when the value comes from linked data (no manual editing) */
  auto: boolean;
}

/** Linked execution of a goal: projects (with their own progress) and tasks linked directly. */
export interface LinkedWork {
  projects: { title: string; progress: number | null; done: boolean }[];
  tasks: { title: string; done: boolean }[];
  /** habits/routines are ongoing; they are shown but not turned into a percentage */
  habits: number;
}

const clamp = (n: number) => Math.max(0, Math.min(100, n));
const valid = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const round = (n: number) => Math.round(n * 10) / 10;

/** Progress of a metric (numeric, duration, count). Works upwards and downwards; "range" = inside the band. */
export function metricProgress(m: Metric | null | undefined): number | null {
  if (!m || !valid(m.current)) return null;
  if (m.direction === "range") {
    if (!valid(m.min) || !valid(m.max) || m.min > m.max) return null;
    return m.current >= m.min && m.current <= m.max ? 100 : 0;
  }
  if (!valid(m.start) || !valid(m.target) || m.start === m.target) return null;
  // the direction must agree with start → target; a decreasing goal has target < start
  if ((m.direction === "increase" && m.target < m.start) || (m.direction === "decrease" && m.target > m.start)) return null;
  return clamp(((m.current - m.start) / (m.target - m.start)) * 100);
}

export function krProgress(kr: Pick<KeyResult, "start" | "current" | "target">): number | null {
  if (![kr.start, kr.current, kr.target].every(valid)) return null;
  if (kr.target === kr.start) return null;
  return clamp(((kr.current - kr.start) / (kr.target - kr.start)) * 100);
}

/** Weighted average of parts that have data; zero weights are left out; all-zero weights → equal weights. */
export function weighted(parts: Part[]): number | null {
  const withData = parts.filter((p) => p.value !== null);
  if (!withData.length) return null;
  const positive = withData.filter((p) => valid(p.weight) && p.weight > 0);
  const used = positive.length ? positive : withData.map((p) => ({ ...p, weight: 1 }));
  const total = used.reduce((s, p) => s + p.weight, 0);
  return round(used.reduce((s, p) => s + (p.value as number) * p.weight, 0) / total);
}

export function milestoneParts(ms: Milestone[]): Part[] {
  return ms.map((m) => ({ label: m.title, value: m.done ? 100 : 0, weight: valid(m.weight) ? m.weight : 1 }));
}

export function projectProgress(project: { status: string }, tasks: { done?: boolean }[]): number | null {
  if (project.status === "done") return 100;
  if (!tasks.length) return null;
  return (tasks.filter((t) => t.done).length / tasks.length) * 100;
}

const excluded = (g: Pick<Goal, "status" | "archivedAt" | "deletedAt">) => g.status === "cancelled" || !!g.archivedAt || !!g.deletedAt;

export interface EngineInput {
  /** all goals (children are looked up by parentId) */
  goals: Goal[];
  /** linked work per goal id */
  linked?: (goalId: string) => LinkedWork | undefined;
}

/**
 * Computes progress for every goal, recursively for "children" goals, with a
 * guard against cycles (a broken tree never loops; the repeated goal gets null).
 */
export function createEngine(input: EngineInput) {
  const byParent = new Map<string, Goal[]>();
  for (const g of input.goals) {
    if (!g.parentId || g.deletedAt) continue;
    const list = byParent.get(g.parentId) ?? [];
    list.push(g);
    byParent.set(g.parentId, list);
  }
  const cache = new Map<string, ProgressResult>();

  function compute(goal: Goal, trail: Set<string>): ProgressResult {
    const hit = cache.get(goal.id);
    if (hit) return hit;
    if (trail.has(goal.id)) return { value: null, explanation: "علاقة دائرية — لا يمكن احتسابها", parts: [], auto: true };
    trail.add(goal.id);
    const r = measure(goal, trail);
    trail.delete(goal.id);
    cache.set(goal.id, r);
    return r;
  }

  function measure(goal: Goal, trail: Set<string>): ProgressResult {
    const label = MEASURE_LABEL[goal.measure];
    switch (goal.measure) {
      case "manual": {
        const v = valid(goal.manualProgress) ? clamp(goal.manualProgress) : null;
        return { value: v, explanation: v === null ? "لم تحدد نسبة التقدم بعد" : `نسبة يدوية حددتها: ${Math.round(v)}%`, parts: [], auto: false };
      }
      case "binary": {
        const done = goal.status === "done";
        return { value: done ? 100 : 0, explanation: done ? "مكتمل" : "غير مكتمل بعد (0% حتى يكتمل)", parts: [], auto: false };
      }
      case "numeric":
      case "duration":
      case "count": {
        const m = goal.metric;
        const v = metricProgress(m);
        if (v === null || !m) return { value: null, explanation: "القيم غير مكتملة أو غير صالحة (تحقق من البداية والهدف والاتجاه)", parts: [], auto: false };
        const unit = m.unit ? ` ${m.unit}` : "";
        const explanation = m.direction === "range"
          ? `القيمة الحالية ${m.current}${unit} ${v === 100 ? "داخل" : "خارج"} النطاق ${m.min}–${m.max}`
          : `(${m.current} − ${m.start}) ÷ (${m.target} − ${m.start})${unit ? ` بوحدة${unit}` : ""} = ${Math.round(v)}%`;
        return { value: round(v), explanation, parts: [], auto: false };
      }
      case "milestones": {
        const parts = milestoneParts(goal.milestones);
        const v = weighted(parts);
        const done = goal.milestones.filter((m) => m.done).length;
        return { value: v, explanation: v === null ? "أضف مراحل الإنجاز لاحتساب التقدم" : `${done} من ${goal.milestones.length} مراحل منجزة (موزونة)`, parts, auto: true };
      }
      case "keyResults": {
        const parts = goal.keyResults.map((k) => ({ label: k.title, value: krProgress(k), weight: valid(k.weight) ? k.weight : 1 }));
        const v = weighted(parts);
        return { value: v, explanation: v === null ? "أضف نتائج رئيسية بقيم صالحة" : `متوسط موزون لـ${parts.filter((p) => p.value !== null).length} نتائج رئيسية`, parts, auto: true };
      }
      case "children": {
        const kids = (byParent.get(goal.id) ?? []);
        const counted = kids.filter((k) => !excluded(k));
        const parts = counted.map((k) => {
          const r = compute(k, trail);
          // a completed sub-goal without its own measure counts as done
          const value = r.value === null && k.status === "done" ? 100 : r.value;
          return { label: k.title, value, weight: valid(k.weight) ? k.weight : 1 };
        });
        const v = weighted(parts);
        const left = kids.length - counted.length;
        const noData = parts.filter((p) => p.value === null).length;
        const notes = [left && `${left} مستبعد (ملغى أو مؤرشف)`, noData && `${noData} بلا بيانات`].filter(Boolean).join("، ");
        return {
          value: v,
          explanation: v === null ? (kids.length ? "لا تقدم قابل للقياس في الأهداف الفرعية بعد" : "لا أهداف فرعية بعد") : `متوسط موزون لـ${parts.length - noData} أهداف فرعية${notes ? ` (${notes})` : ""}`,
          parts,
          auto: true,
        };
      }
      case "linked": {
        const work = input.linked?.(goal.id);
        const parts: Part[] = [
          ...(work?.projects ?? []).map((p) => ({ label: `مشروع: ${p.title}`, value: p.done ? 100 : p.progress, weight: 1 })),
          ...(work?.tasks ?? []).map((t) => ({ label: `مهمة: ${t.title}`, value: t.done ? 100 : 0, weight: 1 })),
        ];
        const v = weighted(parts);
        const habits = work?.habits ? ` · ${work.habits} عادات مرتبطة (مستمرة، لا تُحوَّل إلى نسبة)` : "";
        return {
          value: v,
          explanation: v === null ? `لا مشاريع أو مهام مرتبطة قابلة للقياس${habits}` : `كل مشروع ومهمة مرتبطة وحدة واحدة؛ مهام المشروع تُحسب داخله فقط${habits}`,
          parts,
          auto: true,
        };
      }
      default:
        return { value: null, explanation: `طريقة قياس غير معروفة: ${label}`, parts: [], auto: false };
    }
  }

  return {
    progress: (goal: Goal) => compute(goal, new Set()),
    children: (id: string) => (byParent.get(id) ?? []).filter((g) => !g.deletedAt).sort((a, b) => a.order - b.order),
  };
}
export type Engine = ReturnType<typeof createEngine>;

/* ---------------------------------------------------------------------------
 * Signals (independent of progress and of status)
 * ------------------------------------------------------------------------- */
export const STALE_DAYS = 21;

export interface Signals {
  overdue: boolean;
  dueSoon: boolean;
  needsReview: boolean;
  blocked: boolean;
  stale: boolean;
  /** days left until the due date (negative when past), null without one */
  daysLeft: number | null;
}

export function signals(goal: Goal, today = localDate()): Signals {
  const open = ["idea", "planned", "active", "paused"].includes(goal.status) && !goal.archivedAt;
  const daysLeft = goal.dueDate ? daysBetween(today, goal.dueDate) : null;
  const lastUpdate = goal.lastProgressAt ?? goal.createdAt;
  return {
    overdue: open && daysLeft !== null && daysLeft < 0,
    dueSoon: open && daysLeft !== null && daysLeft >= 0 && daysLeft <= 14,
    needsReview: open && goal.needsReview,
    blocked: open && goal.obstacles.some((o) => !o.resolved),
    stale: goal.status === "active" && !goal.archivedAt && daysBetween(localDate(new Date(lastUpdate)), today) > STALE_DAYS,
    daysLeft,
  };
}

export function daysLeftText(days: number | null): string {
  if (days === null) return "بلا موعد";
  if (days < 0) return `متأخر ${-days} يوماً`;
  if (days === 0) return "اليوم";
  if (days === 1) return "غداً";
  if (days < 60) return `بقي ${days} يوماً`;
  return `بقي ${Math.round(days / 30)} شهراً تقريباً`;
}

/* ---------------------------------------------------------------------------
 * Tree helpers
 * ------------------------------------------------------------------------- */

/** All descendants of a goal (any depth), never looping on a broken tree. */
export function descendants(goals: Pick<Goal, "id" | "parentId">[], id: string): Set<string> {
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const cur = stack.pop()!;
    for (const g of goals) {
      if (g.parentId === cur && !out.has(g.id) && g.id !== id) {
        out.add(g.id);
        stack.push(g.id);
      }
    }
  }
  return out;
}

/** Making `parentId` the parent of `id` would create a cycle (or a self-parent). */
export function wouldCycle(goals: Pick<Goal, "id" | "parentId">[], id: string, parentId: string | null): boolean {
  if (!parentId) return false;
  if (parentId === id) return true;
  return descendants(goals, id).has(parentId);
}

/** Ancestors from the root down to the direct parent. Stops on missing parents and cycles. */
export function ancestors<T extends Pick<Goal, "id" | "parentId">>(goals: T[], id: string): T[] {
  const byId = new Map(goals.map((g) => [g.id, g]));
  const out: T[] = [];
  const seen = new Set([id]);
  let cur = byId.get(id)?.parentId;
  while (cur && byId.has(cur) && !seen.has(cur)) {
    seen.add(cur);
    const g = byId.get(cur)!;
    out.unshift(g);
    cur = g.parentId;
  }
  return out;
}

/** Natural level for a new sub-goal: one step below its parent. */
export function childLevel(parent: Pick<Goal, "level">): Goal["level"] {
  return ({ lifetime: "long", long: "annual", annual: "quarterly", quarterly: "monthly", seasonal: "weekly", monthly: "weekly", weekly: "weekly", custom: "custom" } as const)[parent.level];
}
