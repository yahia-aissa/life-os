import { formatDay } from "@life-os/kernel";
import { AppLink, useAreas, useKernel } from "@life-os/kernel/react";
import { Badge, Button, Card, Checkbox, cn, EmptyState, EntityPicker, Icon, IconBubble, Input, PageHeader, Progress } from "@life-os/ui";
import { useState, type FormEvent } from "react";
import { GoalDialog, ProjectDialog } from "./dialogs";
import { useGoalsData, useGoalsService, type GoalView, type ProjectView } from "./hooks";
import { krProgress, paceStatus } from "./service";
import { GOAL_ENTITY, GOAL_STATUS_LABEL, PROJECT_ENTITY, PROJECT_STATUS_LABEL, type Goal, type Project } from "./types";

const PACE = {
  "on-track": { label: "على المسار", tone: "accent" },
  behind: { label: "متأخر", tone: "warn" },
  done: { label: "مُنجز 🎉", tone: "accent" },
  none: { label: "بلا موعد", tone: "neutral" },
} as const;

const EXAMPLES = [
  { title: "قراءة 24 كتاباً هذا العام", areaId: "learning", kr: { title: "كتب منجزة", start: 0, current: 0, target: 24, unit: "كتاب" } },
  { title: "ختم القرآن مرتين", areaId: "faith", kr: { title: "الأجزاء المقروءة", start: 0, current: 0, target: 60, unit: "جزء" } },
  { title: "ادخار مبلغ للطوارئ", areaId: "money", kr: { title: "المبلغ المدّخر", start: 0, current: 0, target: 100000, unit: "دج" } },
];

export function GoalsPage() {
  const { service, data } = useGoalsData();
  const { areas } = useAreas();
  const [area, setArea] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [goalDialog, setGoalDialog] = useState<Goal | "new" | null>(null);
  if (!data) return null;

  const active = data.views.filter((v) => v.goal.status !== "dropped");
  const visible = active.filter((v) => !area || v.goal.areaId === area);
  const selected = visible.find((v) => v.goal.id === selectedId) ?? visible[0];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="الأهداف والمشاريع" subtitle="من الرؤية إلى المهمة القادمة — كل شيء مترابط." action={<Button onClick={() => setGoalDialog("new")}><Icon name="plus" className="size-4" />هدف جديد</Button>} />

      <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {[{ id: null, name: "الكل", icon: "layers" }, ...areas].map((a) => {
          const n = active.filter((v) => !a.id || v.goal.areaId === a.id).length;
          const on = area === a.id;
          return (
            <button key={a.id ?? "all"} type="button" onClick={() => setArea(a.id)} className={cn("flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm transition-colors", on ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted hover:text-ink")}>
              <Icon name={a.icon} className="size-4" />
              {a.name}
              <span className={cn("text-[11px]", on ? "opacity-80" : "text-faint")}>{n}</span>
            </button>
          );
        })}
      </div>

      {active.length === 0 ? (
        <Card>
          <EmptyState icon="goals" title="ابدأ بهدف واحد واضح" hint="الهدف الجيد له موعد ونتيجة قابلة للقياس. جرّب أحد الأمثلة أو أنشئ هدفك." />
          <div className="flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((e) => (
              <Button key={e.title} variant="subtle" size="sm" onClick={() => service.saveGoal({ title: e.title, areaId: e.areaId, why: "", dueDate: `${new Date().getFullYear()}-12-31`, keyResults: [e.kr], focus: true })}>
                {e.title}
              </Button>
            ))}
          </div>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">{selected ? <GoalDetail view={selected} onEdit={() => setGoalDialog(selected.goal)} /> : <Card><EmptyState icon="goals" title="لا أهداف في هذا المجال" /></Card>}</div>
          <div className="space-y-3">
            {visible.map((v) => (
              <GoalCard key={v.goal.id} view={v} selected={v.goal.id === selected?.goal.id} onClick={() => setSelectedId(v.goal.id)} />
            ))}
            {data.looseProjects.length > 0 && (
              <Card>
                <p className="mb-2 text-sm font-semibold">مشاريع بلا هدف</p>
                <ul className="space-y-2 text-sm">{data.looseProjects.map((p) => <li key={p.project.id} className="flex justify-between"><span>{p.project.title}</span><span className="text-xs text-muted">{Math.round(p.progress)}%</span></li>)}</ul>
              </Card>
            )}
          </div>
        </div>
      )}
      {goalDialog && <GoalDialog key={goalDialog === "new" ? "new" : goalDialog.id} goal={goalDialog === "new" ? undefined : goalDialog} onClose={() => setGoalDialog(null)} />}
    </div>
  );
}

function GoalCard({ view, selected, onClick }: { view: GoalView; selected: boolean; onClick: () => void }) {
  const { goal, progress } = view;
  const area = useAreas().areaOf(goal.areaId);
  const pace = PACE[paceStatus(goal, progress)];
  return (
    <button type="button" onClick={onClick} className={cn("w-full rounded-2xl border bg-surface p-4 text-start transition-colors", selected ? "border-accent ring-2 ring-accent/15" : "border-line hover:border-accent/40")}>
      <div className="mb-2 flex items-center justify-between gap-2">
        {area ? <Badge><Icon name={area.icon} className="size-3" />{area.name}</Badge> : <span />}
        <div className="flex items-center gap-1">
          {goal.focus && <Icon name="star" className="size-3.5 fill-warn text-warn" />}
          {goal.status === "active" ? <Badge tone={pace.tone}>{pace.label}</Badge> : <Badge>{GOAL_STATUS_LABEL[goal.status]}</Badge>}
        </div>
      </div>
      <p className="font-semibold">{goal.title}</p>
      <div className="mt-3 flex items-center gap-3">
        <Progress value={progress} className="flex-1" tone={pace.tone === "warn" ? "warn" : "accent"} />
        <span className="text-xs font-semibold">{Math.round(progress)}%</span>
      </div>
      {goal.keyResults.length > 0 && (
        <ul className="mt-3 space-y-1 text-xs">
          {goal.keyResults.slice(0, 2).map((k) => (
            <li key={k.id} className="flex justify-between gap-2"><span className="truncate text-muted">{k.title}</span><span className="shrink-0 font-medium">{k.current.toLocaleString("en")} / {k.target.toLocaleString("en")} {k.unit}</span></li>
          ))}
        </ul>
      )}
      <p className="mt-3 border-t border-line pt-2 text-[11px] text-faint">
        {view.projects.length} مشاريع · {view.linked.length} عناصر مرتبطة{goal.dueDate ? ` · حتى ${formatDay(goal.dueDate, { year: true })}` : ""}
      </p>
    </button>
  );
}

function GoalDetail({ view, onEdit }: { view: GoalView; onEdit: () => void }) {
  const service = useGoalsService();
  const kernel = useKernel();
  const { goal, progress } = view;
  const area = useAreas().areaOf(goal.areaId);
  const pace = PACE[paceStatus(goal, progress)];
  const [projectDialog, setProjectDialog] = useState<Project | "new" | null>(null);
  const [linking, setLinking] = useState(false);
  const nextStep = view.projects.filter((p) => p.project.status !== "done").flatMap((p) => p.tasks.filter((t) => !t.done).map((t) => ({ t, p })))[0];

  return (
    <Card>
      <div className="mb-4 flex items-start gap-3">
        <IconBubble icon={area?.icon ?? "goals"} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">{goal.title}</h2>
            {goal.status === "active" ? <Badge tone={pace.tone}>{pace.label}</Badge> : <Badge>{GOAL_STATUS_LABEL[goal.status]}</Badge>}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {[area?.name, goal.dueDate && `الموعد: ${formatDay(goal.dueDate, { year: true })}`].filter(Boolean).join(" · ")}
          </p>
          {goal.why && <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-xs leading-relaxed text-muted">«لماذا؟» {goal.why}</p>}
        </div>
        <span className="text-2xl font-bold text-accent">{Math.round(progress)}%</span>
      </div>
      <Progress value={progress} className="mb-4 h-2" tone={pace.tone === "warn" ? "warn" : "accent"} />
      <div className="mb-5 flex flex-wrap gap-2">
        <Button size="sm" variant="subtle" onClick={onEdit}><Icon name="edit" className="size-3.5" />تعديل</Button>
        <Button size="sm" variant="subtle" onClick={() => service.toggleFocus(goal)}><Icon name="star" className={cn("size-3.5", goal.focus && "fill-warn text-warn")} />{goal.focus ? "في التركيز" : "أضف للتركيز"}</Button>
        {goal.status === "active" ? (
          <>
            <Button size="sm" variant="ghost" onClick={() => service.setStatus(goal, "done")}><Icon name="check" className="size-3.5" />تم إنجازه</Button>
            <Button size="sm" variant="ghost" onClick={() => service.setStatus(goal, "paused")}>إيقاف مؤقت</Button>
          </>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => service.setStatus(goal, "active")}>إعادة تنشيط</Button>
        )}
      </div>

      {goal.keyResults.length > 0 && (
        <>
          <p className="mb-2 text-xs font-semibold text-muted">النتائج الرئيسية</p>
          <div className="mb-5 grid gap-2 sm:grid-cols-2">
            {goal.keyResults.map((k) => (
              <div key={k.id} className="rounded-xl bg-surface-2 p-3">
                <p className="text-[11px] text-muted">{k.title}</p>
                <div className="mt-1 flex items-center gap-2">
                  <Button variant="ghost" size="icon" className="size-7 bg-surface" aria-label="إنقاص" onClick={() => service.setKeyResult(goal, k.id, k.current - (k.target > k.start ? 1 : -1))}>−</Button>
                  <input
                    type="number"
                    value={k.current}
                    onChange={(e) => service.setKeyResult(goal, k.id, Number(e.target.value))}
                    aria-label={k.title}
                    className="w-20 rounded-lg bg-surface px-2 py-1 text-center text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-accent/30"
                  />
                  <span className="text-xs text-muted">/ {k.target.toLocaleString("en")} {k.unit}</span>
                  <Button variant="ghost" size="icon" className="ms-auto size-7 bg-accent text-on-accent hover:bg-accent-strong hover:text-on-accent" aria-label="زيادة" onClick={() => service.setKeyResult(goal, k.id, k.current + (k.target > k.start ? 1 : -1))}>+</Button>
                </div>
                <Progress value={krProgress(k)} className="mt-2 h-1 bg-line" />
              </div>
            ))}
          </div>
        </>
      )}

      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-muted">المشاريع</p>
        <Button size="sm" variant="ghost" onClick={() => setProjectDialog("new")}><Icon name="plus" className="size-3.5" />مشروع</Button>
      </div>
      {view.projects.length === 0 ? (
        <p className="mb-4 rounded-xl border border-dashed border-line p-3 text-xs text-muted">قسّم الهدف إلى مشاريع، والمشاريع إلى مهام صغيرة.</p>
      ) : (
        <ul className="mb-4 divide-y divide-line/60">
          {view.projects.map((p) => <ProjectRow key={p.project.id} view={p} onEdit={() => setProjectDialog(p.project)} />)}
        </ul>
      )}

      {nextStep && (
        <div className="mb-5 rounded-xl border border-dashed border-accent/40 bg-accent/5 p-3 text-sm">
          <span className="text-muted">الخطوة التالية: </span>
          <b>{nextStep.t.title}</b>
          <span className="text-muted"> · {nextStep.p.project.title}</span>
        </div>
      )}

      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-semibold text-muted">مرتبط بهذا الهدف (عادات، ملاحظات، كتب…)</p>
        <Button size="sm" variant="ghost" onClick={() => setLinking(true)}><Icon name="link" className="size-3.5" />ربط</Button>
      </div>
      {view.linked.length ? (
        <ul className="flex flex-wrap gap-2">
          {view.linked.map(({ linkId, info }) => (
            <li key={linkId} className="group flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs">
              <Icon name={info.icon} className="size-3.5 text-muted" />
              <AppLink to={info.path} className="hover:text-accent">{info.title}</AppLink>
              <button type="button" aria-label="إزالة الربط" className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(linkId)}><Icon name="close" className="size-3" /></button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-xs text-muted">اربط العادات التي تخدم هذا الهدف لترى الصورة كاملة.</p>
      )}

      {projectDialog && <ProjectDialog key={projectDialog === "new" ? "new" : projectDialog.id} project={projectDialog === "new" ? undefined : projectDialog} goalId={goal.id} onClose={() => setProjectDialog(null)} />}
      {linking && (
        <EntityPicker
          title="ربط بالهدف"
          onClose={() => setLinking(false)}
          search={(q) => kernel.entities.search(q, 30).then((r) => r.filter((x) => x.type !== GOAL_ENTITY && x.type !== PROJECT_ENTITY))}
          onPick={(item) => kernel.links.link({ type: item.type, id: item.id }, { type: GOAL_ENTITY, id: goal.id }, "serves")}
        />
      )}
    </Card>
  );
}

function ProjectRow({ view, onEdit }: { view: ProjectView; onEdit: () => void }) {
  const kernel = useKernel();
  const [open, setOpen] = useState(view.project.status !== "done");
  const [text, setText] = useState("");
  const { project, tasks, progress } = view;
  const done = tasks.filter((t) => t.done).length;

  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const task = await kernel.runTool<{ id: string }>("planning_create_task", { title: text.trim() });
    await kernel.links.link({ type: "task", id: task.id }, { type: PROJECT_ENTITY, id: project.id }, "belongs");
    setText("");
  };

  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-start">
          <span className={cn("size-2.5 shrink-0 rounded-full", project.status === "done" ? "bg-accent" : project.status === "active" ? "bg-warn" : "bg-line")} />
          <span className="truncate text-sm font-medium">{project.title}</span>
        </button>
        <span className="hidden text-xs text-muted sm:inline">{done} / {tasks.length} مهمة</span>
        <Progress value={progress} className="w-20" />
        <Badge>{PROJECT_STATUS_LABEL[project.status]}</Badge>
        <Button variant="ghost" size="icon" className="size-7" onClick={onEdit} aria-label="تعديل المشروع"><Icon name="edit" className="size-3.5" /></Button>
      </div>
      {open && (
        <div className="mt-2 ps-5">
          <ul className="space-y-1">
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={!!t.done} onChange={(v) => kernel.runTool("planning_set_done", { taskId: t.id, done: v })} label={t.title} />
                <span className={cn(t.done && "text-faint line-through")}>{t.title}</span>
              </li>
            ))}
          </ul>
          {project.status !== "done" && (
            <form onSubmit={addTask} className="mt-2">
              <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="+ مهمة جديدة في هذا المشروع" className="h-9 border-dashed text-xs" />
            </form>
          )}
        </div>
      )}
    </li>
  );
}
