import { areaDescendants, localDate, type AreaItem, type LifeArea, type ModuleContext } from "@life-os/kernel";
import { ASSESSMENT_ENTITY, type Assessment, type AssessmentPeriod } from "./types";

export interface AssessmentInput {
  id?: string;
  date?: string;
  period: AssessmentPeriod;
  scores: Record<string, number | null | undefined>;
  notes?: Record<string, string>;
  note?: string;
}

/** Keeps whole scores 1–10 only; drops empty notes. */
export function cleanAssessment(input: AssessmentInput) {
  const scores: Record<string, number> = {};
  for (const [id, v] of Object.entries(input.scores)) {
    if (typeof v === "number" && Number.isFinite(v)) scores[id] = Math.min(10, Math.max(1, Math.round(v)));
  }
  const notes: Record<string, string> = {};
  for (const [id, v] of Object.entries(input.notes ?? {})) if (v.trim()) notes[id] = v.trim();
  return { date: input.date ?? localDate(), period: input.period, scores, notes, note: (input.note ?? "").trim() };
}

/** Newest first (by day, then by when it was written). */
export function sortAssessments(list: Assessment[]): Assessment[] {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
}

/** The latest rating of an area, and the one before it. */
export function latestScore(assessments: Assessment[], areaId: string): { score: number; date: string; previous: number | null } | null {
  const rated = sortAssessments(assessments).filter((a) => typeof a.scores[areaId] === "number");
  if (!rated.length) return null;
  return { score: rated[0]!.scores[areaId]!, date: rated[0]!.date, previous: rated[1]?.scores[areaId] ?? null };
}

/** An area's ratings over time, oldest first. */
export function scoreSeries(assessments: Assessment[], areaId: string): { date: string; score: number }[] {
  return sortAssessments(assessments).reverse().filter((a) => typeof a.scores[areaId] === "number").map((a) => ({ date: a.date, score: a.scores[areaId]! }));
}

/** Per-area change between two ratings (only areas rated in both). */
export function compareAssessments(current: Assessment, previous: Assessment): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, v] of Object.entries(current.scores)) {
    const p = previous.scores[id];
    if (typeof p === "number") out[id] = v - p;
  }
  return out;
}

/** Average of the rated areas, one decimal; null when nothing is rated. */
export function averageScore(a: Pick<Assessment, "scores">): number | null {
  const v = Object.values(a.scores);
  return v.length ? Math.round((v.reduce((s, x) => s + x, 0) / v.length) * 10) / 10 : null;
}

export interface AreaStats {
  goalsActive: number;
  goalsDone: number;
  projects: number;
  projectsOpen: number;
  tasksOpen: number;
  tasksDone: number;
  habits: number;
  routines: number;
  events: number;
  notes: number;
  other: number;
  /** average progress of active measurable goals; null when there are none */
  measurableProgress: number | null;
  measurableGoals: number;
}

/** Items of an area, and of its sub-areas unless `withSubAreas` is false. One entry per item. */
export function itemsOfArea(items: AreaItem[], areas: LifeArea[], areaId: string, withSubAreas = true): AreaItem[] {
  const ids = new Set([areaId, ...(withSubAreas ? areaDescendants(areas, areaId) : [])]);
  const seen = new Set<string>();
  const out: AreaItem[] = [];
  for (const i of items) {
    const key = `${i.type}:${i.id}`;
    if (!ids.has(i.areaId) || seen.has(key)) continue;
    seen.add(key);
    out.push(i);
  }
  return out;
}

/** Counts that only reflect what exists; nothing is estimated. */
export function areaStats(items: AreaItem[]): AreaStats {
  const of = (t: string) => items.filter((i) => i.type === t);
  const goals = of("goal");
  const active = goals.filter((g) => (g.status ?? "active") === "active" && !g.done);
  const measurable = active.filter((g) => typeof g.progress === "number");
  const known = new Set(["goal", "project", "task", "habit", "routine", "event", "note"]);
  return {
    goalsActive: active.length,
    goalsDone: goals.filter((g) => g.done).length,
    projects: of("project").length,
    projectsOpen: of("project").filter((p) => !p.done).length,
    tasksOpen: of("task").filter((t) => !t.done).length,
    tasksDone: of("task").filter((t) => t.done).length,
    habits: of("habit").length,
    routines: of("routine").length,
    events: of("event").length,
    notes: of("note").length,
    other: items.filter((i) => !known.has(i.type)).length,
    measurableProgress: measurable.length ? Math.round(measurable.reduce((s, g) => s + (g.progress ?? 0), 0) / measurable.length) : null,
    measurableGoals: measurable.length,
  };
}

export function createAreasService(ctx: ModuleContext) {
  const assessments = ctx.repository<Assessment>("assessments", ASSESSMENT_ENTITY);
  return {
    assessments,
    async saveAssessment(input: AssessmentInput): Promise<Assessment> {
      const data = cleanAssessment(input);
      if (!Object.keys(data.scores).length) throw new Error("قيّم مجالاً واحداً على الأقل");
      const row = input.id ? await assessments.update(input.id, data) : await assessments.create(data);
      await ctx.events.emit("areas.assessment.saved", { id: row.id, date: row.date, period: row.period });
      return row;
    },
    remove: (id: string) => assessments.remove(id),
    list: async () => sortAssessments(await assessments.list()),
  };
}

export type AreasService = ReturnType<typeof createAreasService>;
