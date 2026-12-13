import { localDate, matchesSearch } from "@life-os/kernel";
import { signals, type Engine } from "./engine";
import { goalSpan, inPeriod, type Period, type PeriodScope } from "./periods";
import { STATUSES, type Goal, type GoalLevel, type GoalStatus, type PeriodRow, type Priority } from "./types";

/** Saved per device (localStorage) — the person's preferred view, filters and sort. */
export type ViewMode = "grid" | "list" | "tree" | "kanban" | "timeline";
export type SortKey = "order" | "priority" | "progress" | "dueDate" | "title" | "updated";

export interface Filters {
  q: string;
  areaId: string | null;
  level: GoalLevel | null;
  status: GoalStatus | "open" | null;
  priority: Priority | null;
  parentId: string | null;
  /** planning period id, or null for all */
  periodId: string | null;
  scope: PeriodScope;
  showArchived: boolean;
}

export const DEFAULT_FILTERS: Filters = { q: "", areaId: null, level: null, status: "open", priority: null, parentId: null, periodId: null, scope: "nested", showArchived: false };

const PRIORITY_RANK: Record<Priority, number> = { high: 0, medium: 1, low: 2 };

export function filterGoals(goals: Goal[], f: Filters, ctx: { period?: Period; seasons: PeriodRow[]; descendantsOf?: (id: string) => Set<string> }): Goal[] {
  const q = f.q.trim();
  const under = f.parentId && ctx.descendantsOf ? ctx.descendantsOf(f.parentId) : null;
  const byId = new Map(goals.map((g) => [g.id, g]));
  return goals.filter((g) => {
    if (g.deletedAt) return false;
    if (!f.showArchived && g.archivedAt) return false;
    if (q && !matchesSearch(`${g.title} ${g.description} ${g.tags.join(" ")}`, q)) return false;
    if (f.areaId && g.areaId !== f.areaId) return false;
    if (f.level && g.level !== f.level) return false;
    if (f.status === "open" && !["idea", "planned", "active", "paused"].includes(g.status)) return false;
    if (f.status && f.status !== "open" && g.status !== f.status) return false;
    if (f.priority && g.priority !== f.priority) return false;
    if (under && !under.has(g.id)) return false;
    if (ctx.period && !inPeriod(timed(g, byId, ctx.seasons), ctx.period, ctx.seasons, f.scope)) return false;
    return true;
  });
}

/**
 * A goal with neither a period nor dates takes its time from the nearest
 * ancestor that has one (a weekly step under a December goal belongs to December).
 * Only for the views; the goal itself is not changed.
 */
export function timed(goal: Goal, byId: Map<string, Goal>, seasons: PeriodRow[]): Pick<Goal, "periodId" | "startDate" | "dueDate"> {
  const seen = new Set<string>();
  let cur: Goal | undefined = goal;
  while (cur && !seen.has(cur.id)) {
    if (cur.periodId || cur.startDate || cur.dueDate) {
      // an inherited period counts as "nested" (inside), never as the goal's own period
      if (cur === goal) return goal;
      const span = goalSpan(cur, seasons);
      return { periodId: null, startDate: span?.start ?? null, dueDate: span?.end ?? null };
    }
    seen.add(cur.id);
    cur = cur.parentId ? byId.get(cur.parentId) : undefined;
  }
  return goal;
}

export function sortGoals(goals: Goal[], key: SortKey, engine: Engine): Goal[] {
  const progress = (g: Goal) => engine.progress(g).value ?? -1;
  const cmp: Record<SortKey, (a: Goal, b: Goal) => number> = {
    order: (a, b) => a.order - b.order || a.createdAt.localeCompare(b.createdAt),
    priority: (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.order - b.order,
    progress: (a, b) => progress(b) - progress(a),
    dueDate: (a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999"),
    title: (a, b) => a.title.localeCompare(b.title, "ar"),
    updated: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
  };
  return [...goals].sort(cmp[key]);
}

/** Roots of a (filtered) set: goals whose parent is not in the set, deleted or missing. */
export function treeRoots(goals: Goal[]): Goal[] {
  const ids = new Set(goals.map((g) => g.id));
  return goals.filter((g) => !g.parentId || !ids.has(g.parentId));
}

/* ---------------------------------------------------------------------------
 * Dashboard sections
 * ------------------------------------------------------------------------- */
export function dashboard(goals: Goal[], engine: Engine, today = localDate()) {
  const live = goals.filter((g) => !g.deletedAt && !g.archivedAt);
  const open = live.filter((g) => ["idea", "planned", "active", "paused"].includes(g.status));
  const sig = new Map(live.map((g) => [g.id, signals(g, today)]));
  return {
    priority: open.filter((g) => g.priority === "high"),
    pinned: open.filter((g) => g.focus),
    active: live.filter((g) => g.status === "active"),
    done: live.filter((g) => g.status === "done").sort((a, b) => (b.completion?.at ?? b.updatedAt).localeCompare(a.completion?.at ?? a.updatedAt)),
    upcoming: open.filter((g) => (g.status === "planned" || g.status === "idea") || (g.startDate && g.startDate > today)),
    needsAttention: open.filter((g) => { const s = sig.get(g.id)!; return s.needsReview || s.blocked || s.stale; }),
    overdue: open.filter((g) => sig.get(g.id)!.overdue),
    deadlines: open.filter((g) => g.dueDate && g.dueDate >= today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 6),
    signals: sig,
    byArea: countBy(live.filter((g) => g.status !== "cancelled"), (g) => g.areaId ?? ""),
    avgActive: average(live.filter((g) => g.status === "active").map((g) => engine.progress(g).value)),
  };
}

/* ---------------------------------------------------------------------------
 * Reports — real numbers only; no global "life score"
 * ------------------------------------------------------------------------- */
export function average(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}

export function countBy<T>(list: T[], key: (t: T) => string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of list) out[key(t)] = (out[key(t)] ?? 0) + 1;
  return out;
}

export function report(goals: Goal[], engine: Engine) {
  const live = goals.filter((g) => !g.deletedAt);
  const byStatus = Object.fromEntries(STATUSES.map((s) => [s.value, live.filter((g) => g.status === s.value && !g.archivedAt).length])) as Record<GoalStatus, number>;
  const archived = live.filter((g) => g.archivedAt).length;
  // completion rate: done ÷ goals that were meant to be done (cancelled and ideas left out)
  const decided = live.filter((g) => !g.archivedAt && !["cancelled", "idea"].includes(g.status));
  const completionRate = decided.length ? Math.round((byStatus.done / decided.length) * 100) : null;
  const activeAvg = average(live.filter((g) => g.status === "active" && !g.archivedAt).map((g) => engine.progress(g).value));
  const measurableActive = live.filter((g) => g.status === "active" && !g.archivedAt && engine.progress(g).value !== null).length;
  return { byStatus, archived, completionRate, activeAvg, measurableActive, total: live.length };
}

/** Completed goals per month (by completion date), the last `months` months. */
export function completionsByMonth(goals: Goal[], months = 12, today = localDate()): { key: string; count: number }[] {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const keys = Array.from({ length: months }, (_, i) => {
    const t = y * 12 + (m - 1) - (months - 1 - i);
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  });
  const done = goals.filter((g) => !g.deletedAt && g.status === "done");
  return keys.map((key) => ({ key, count: done.filter((g) => (g.completion?.at ?? g.updatedAt).slice(0, 7) === key).length }));
}

/** Average logged progress per month across goals (from the progress history), for "progress over time". */
export function progressByMonth(entries: { goalId: string; at: string; value: number | null }[], months = 12, today = localDate()): { key: string; value: number | null }[] {
  const [y, m] = today.split("-").map(Number) as [number, number];
  const keys = Array.from({ length: months }, (_, i) => {
    const t = y * 12 + (m - 1) - (months - 1 - i);
    return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}`;
  });
  return keys.map((key) => {
    // the last value of each goal within the month
    const last = new Map<string, number>();
    for (const e of [...entries].sort((a, b) => a.at.localeCompare(b.at))) if (e.at.slice(0, 7) === key && e.value !== null) last.set(e.goalId, e.value);
    return { key, value: average([...last.values()]) };
  });
}
