import { AppLink, useLiveQuery } from "@life-os/kernel/react";
import { Card, CardHeader, Progress } from "@life-os/ui";
import { signals } from "./engine";
import { useGoalsData, useProjects } from "./hooks";
import { currentPeriod } from "./periods";
import type { Goal } from "./types";
import { GoalProgress } from "./ui";

/** Overview (ADR-0022): the focus of this week/month (in order), then pinned goals, else active ones. */
export function FocusGoalsWidget() {
  const { service, data } = useGoalsData();
  const focus = useLiveQuery(async () => {
    const ids: string[] = [];
    for (const p of [currentPeriod("week"), currentPeriod("month"), currentPeriod("quarter"), currentPeriod("year")]) for (const f of await service.focusList(p)) if (!ids.includes(f.goalId)) ids.push(f.goalId);
    return ids;
  }, [service, data?.goals]);
  if (!data || !focus) return null;
  const open = (g: Goal | undefined): g is Goal => !!g && !g.deletedAt && !g.archivedAt && ["idea", "planned", "active", "paused"].includes(g.status);
  const byId = new Map(data.goals.map((g) => [g.id, g]));
  const chosen = [...focus.map((id) => byId.get(id)), ...data.goals.filter((g) => g.focus)].filter(open);
  const list = [...new Map((chosen.length ? chosen : data.goals.filter((g) => open(g) && g.status === "active")).map((g) => [g.id, g])).values()].slice(0, 4);
  return (
    <Card>
      <CardHeader title="أهداف في التركيز" icon="goals" action={<AppLink to="/goals" className="text-xs text-accent">الأهداف</AppLink>} />
      {list.length === 0 ? (
        <AppLink to="/goals" className="block rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted hover:text-accent">حدّد هدفك الأول ←</AppLink>
      ) : (
        list.map((g) => {
          const late = signals(g).overdue;
          return (
            <AppLink key={g.id} to={`/goals?id=${g.id}`} className="mb-4 block last:mb-0">
              <span className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate hover:text-accent">{g.title}</span>
                {late && <span className="shrink-0 text-[11px] text-warn">متأخر</span>}
              </span>
              <GoalProgress result={data.engine.progress(g)} />
            </AppLink>
          );
        })
      )}
    </Card>
  );
}

/** Overview: projects in progress, with the same progress as the projects page (useProjects). */
export function ActiveProjectsWidget() {
  const views = useProjects();
  if (!views) return null;
  const active = views.filter((v) => v.project.status === "active").slice(0, 6);
  return (
    <Card>
      <CardHeader title="المشاريع النشطة" icon="layers" action={<AppLink to="/projects" className="text-xs text-accent">المشاريع</AppLink>} />
      {active.length === 0 ? <p className="text-xs text-muted">لا مشاريع قيد العمل.</p> : (
        <ul className="space-y-3">{active.map(({ project: p, tasks, progress }) => (
          <li key={p.id}>
            <AppLink to={`/projects?id=${p.id}`} className="mb-1 flex items-baseline justify-between gap-2 text-sm hover:text-accent">
              <span className="truncate">{p.title}</span>
              <span className="shrink-0 text-[11px] text-muted">{tasks.filter((t) => t.done).length}/{tasks.length} مهام{p.dueDate ? ` · ${p.dueDate}` : ""}</span>
            </AppLink>
            {progress !== null && <Progress value={progress} />}
          </li>
        ))}</ul>
      )}
    </Card>
  );
}
