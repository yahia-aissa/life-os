import { localDate, nowIso, type ModuleContext } from "@life-os/kernel";
import type { Highlight, LearningSettings, Resource, ResourceKind, Session, Skill } from "./types";

export function createLearningService(ctx: ModuleContext) {
  const resources = ctx.repository<Resource>("resources", "resource");
  const skills = ctx.repository<Skill>("skills", "skill");
  const sessions = ctx.repository<Session>("sessions", "learning-session");
  const highlights = ctx.repository<Highlight>("highlights", "highlight");
  const settings = ctx.table<LearningSettings>("settings");

  const service = {
    resources,
    skills,
    sessions,
    highlights,

    async addResource(input: { kind: ResourceKind; title: string; author?: string; total: number; status?: Resource["status"] }) {
      const status = input.status ?? "want";
      return resources.create({
        kind: input.kind, title: input.title.trim(), author: input.author?.trim() ?? "", total: Math.max(1, input.total), progress: 0,
        status, startedAt: status === "active" ? nowIso() : null, finishedAt: null, rating: null,
      });
    },

    updateResource: (id: string, patch: Partial<Pick<Resource, "title" | "author" | "total" | "kind" | "rating">>) => resources.update(id, patch),

    async setStatus(r: Resource, status: Resource["status"]) {
      const patch: Partial<Resource> = { status };
      if (status === "active" && !r.startedAt) patch.startedAt = nowIso();
      if (status === "done") {
        patch.finishedAt = nowIso();
        patch.progress = r.total;
      }
      const updated = await resources.update(r.id, patch);
      if (status === "done" && r.status !== "done") await ctx.events.emit("learning.resource.finished", { resourceId: r.id, title: r.title, kind: r.kind });
      return updated;
    },

    /** Log a session on a resource; `reachedUnit` is where you stopped (e.g. page 162). */
    async logResourceSession(r: Resource, minutes: number, reachedUnit: number, date = localDate()) {
      const reached = Math.max(r.progress, Math.min(r.total, Math.round(reachedUnit)));
      await sessions.create({ resourceId: r.id, skillId: null, date, minutes: Math.max(0, minutes), units: reached - r.progress });
      await ctx.events.emit("learning.session.logged", { minutes, resourceId: r.id, skillId: null });
      const updated = await resources.update(r.id, { progress: reached, status: r.status === "want" ? "active" : r.status, startedAt: r.startedAt ?? nowIso() });
      if (reached >= r.total && r.status !== "done") return service.setStatus(updated, "done");
      return updated;
    },

    async logSkillSession(skill: Skill, minutes: number, date = localDate()) {
      await sessions.create({ resourceId: null, skillId: skill.id, date, minutes: Math.max(0, minutes), units: 0 });
      await ctx.events.emit("learning.session.logged", { minutes, resourceId: null, skillId: skill.id });
    },

    saveSkill: (input: { id?: string; name: string; level: number; fromLabel: string; toLabel: string; nextStep: string }) =>
      input.id ? skills.update(input.id, input) : skills.create({ ...input, level: Math.min(5, Math.max(1, input.level)) }),

    addHighlight: (resourceId: string, text: string, page: number | null) => highlights.create({ resourceId, text: text.trim(), page }),

    async getSettings(): Promise<LearningSettings> {
      return (await settings.get("settings")) ?? { id: "settings", yearlyBooks: 12 };
    },
    saveSettings: (patch: Partial<Omit<LearningSettings, "id">>) => service.getSettings().then((s) => settings.put({ ...s, ...patch })),
  };
  return service;
}

export type LearningService = ReturnType<typeof createLearningService>;

export function minutesIn(sessions: Session[], from: string, to: string, filter?: (s: Session) => boolean) {
  return sessions.filter((s) => s.date >= from && s.date <= to && (!filter || filter(s))).reduce((sum, s) => sum + s.minutes, 0);
}

export function booksFinishedIn(resources: Resource[], year: string) {
  return resources.filter((r) => r.kind === "book" && r.status === "done" && r.finishedAt && localDate(new Date(r.finishedAt)).startsWith(year));
}

/**
 * Books still needed per remaining week to hit the yearly target
 * (null when already reached).
 */
export function readingPace(finished: number, target: number, today: string): { remaining: number; weeksLeft: number; perWeek: number } | null {
  const remaining = target - finished;
  if (remaining <= 0) return null;
  const end = new Date(`${today.slice(0, 4)}-12-31T12:00:00Z`).getTime();
  const weeksLeft = Math.max(1, Math.ceil((end - new Date(`${today}T12:00:00Z`).getTime()) / (7 * 86_400_000)));
  return { remaining, weeksLeft, perWeek: Math.round((remaining / weeksLeft) * 10) / 10 };
}

/** Deterministic cover colour from the title. */
export function coverHue(title: string): number {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}
