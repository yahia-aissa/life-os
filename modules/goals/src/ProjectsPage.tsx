import { formatDay } from "@life-os/kernel";
import { AppLink, useAreas, usePin, useQueryParam } from "@life-os/kernel/react";
import { Button, Card, cn, EmptyState, Icon, PageHeader, PinToggle, Stat, Tabs } from "@life-os/ui";
import { useEffect, useState } from "react";
import { ProjectDialog } from "./dialogs";
import { useGoalsData, useProjects, type ProjectView } from "./hooks";
import { ProjectRow } from "./ProjectRow";
import { PROJECT_ENTITY, type Project } from "./types";

type StatusFilter = "open" | "active" | "next" | "done" | "all";

/**
 * Projects — the same project rows the goals use (no copy). A project may
 * serve a goal or stand alone; its tasks live in the tasks module.
 */
export function ProjectsPage() {
  const { data } = useGoalsData();
  const projects = useProjects();
  const [id, setId] = useQueryParam("id");
  const [statusParam, setStatus] = useQueryParam("status");
  const [dialog, setDialog] = useState<Project | "new" | null>(null);
  const status: StatusFilter = (["open", "active", "next", "done", "all"] as const).find((s) => s === statusParam) ?? "open";
  const { areaOf } = useAreas();

  useEffect(() => {
    if (id) document.getElementById(`project-${id}`)?.scrollIntoView({ block: "center" });
  }, [id, projects]);

  if (!data || !projects) return null;
  const goalOf = (p: Project) => (p.goalId ? data.goals.find((g) => g.id === p.goalId && !g.deletedAt) : undefined);
  const match = (v: ProjectView) => (status === "all" ? true : status === "open" ? v.project.status !== "done" : v.project.status === status);
  const list = projects.filter(match);
  const count = (s: StatusFilter) => projects.filter((v) => (s === "all" ? true : s === "open" ? v.project.status !== "done" : v.project.status === s)).length;
  const standalone = projects.filter((v) => !goalOf(v.project)).length;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="المشاريع"
        subtitle="أعمال لها بداية ونهاية — مستقلة أو تخدم هدفاً. مهامها في قسم المهام."
        action={<Button onClick={() => setDialog("new")}><Icon name="plus" className="size-4" />مشروع جديد</Button>}
      />
      {projects.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat icon="zap" label="قيد العمل" value={count("active")} tone="sky" />
          <Stat icon="layers" label="التالية" value={count("next")} />
          <Stat icon="check" label="منجزة" value={count("done")} />
          <Stat icon="goals" label="مستقلة عن الأهداف" value={standalone} />
        </div>
      )}
      <div className="mb-3 overflow-x-auto pb-1">
        <Tabs
          value={status}
          onChange={(v) => setStatus(v === "open" ? null : v)}
          items={[
            { value: "open", label: "المفتوحة", count: count("open") },
            { value: "active", label: "قيد العمل", count: count("active") },
            { value: "next", label: "التالية", count: count("next") },
            { value: "done", label: "المنجزة", count: count("done") },
            { value: "all", label: "الكل" },
          ]}
        />
      </div>

      {list.length === 0 ? (
        <Card><EmptyState icon="layers" title={projects.length ? "لا مشاريع هنا" : "لا مشاريع بعد"} hint="قسّم العمل الكبير إلى مشروع، والمشروع إلى مهام صغيرة." /></Card>
      ) : (
        <div className="space-y-3">
          {list.map((v) => {
            const goal = goalOf(v.project);
            const area = areaOf(goal?.areaId);
            return (
              <Card key={v.project.id} id={`project-${v.project.id}`} className={cn("p-4", id === v.project.id && "ring-2 ring-accent/40")}>
                <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                  {goal ? (
                    <AppLink to={`/goals?id=${goal.id}`} className="flex items-center gap-1 hover:text-accent"><Icon name="goals" className="size-3" />{goal.title}</AppLink>
                  ) : (
                    <span>مشروع مستقل</span>
                  )}
                  {area && <span className="flex items-center gap-1"><Icon name={area.icon} className="size-3" />{area.name}</span>}
                  {v.project.dueDate && <span>حتى {formatDay(v.project.dueDate, { year: true })}</span>}
                  <span className="ms-auto"><ProjectPin id={v.project.id} title={v.project.title} /></span>
                </div>
                <ul><ProjectRow view={v} onEdit={() => setDialog(v.project)} /></ul>
              </Card>
            );
          })}
        </div>
      )}
      {dialog && (
        <ProjectDialog
          key={dialog === "new" ? "new" : dialog.id}
          project={dialog === "new" ? undefined : dialog}
          goalId={null}
          goals={data.goals}
          onSaved={(x) => dialog === "new" && setId(x)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}

function ProjectPin({ id, title }: { id: string; title: string }) {
  return <PinToggle {...usePin({ type: PROJECT_ENTITY, id })} label={title} className="h-7 px-2" />;
}
