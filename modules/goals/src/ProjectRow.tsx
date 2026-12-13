import { useKernel } from "@life-os/kernel/react";
import { Badge, Button, Checkbox, cn, Icon, Input, Progress } from "@life-os/ui";
import { useState, type FormEvent } from "react";
import type { ProjectView } from "./hooks";
import { PROJECT_ENTITY, PROJECT_STATUS_LABEL } from "./types";

/** A project with its tasks (read from the tasks module through links — no copies). */
export function ProjectRow({ view, onEdit }: { view: ProjectView; onEdit: () => void }) {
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
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-start" aria-expanded={open}>
          <span className={cn("size-2.5 shrink-0 rounded-full", project.status === "done" ? "bg-accent" : project.status === "active" ? "bg-warn" : "bg-line")} />
          <span className="truncate text-sm font-medium">{project.title}</span>
        </button>
        <span className="hidden text-xs text-muted sm:inline">{done} / {tasks.length} مهمة</span>
        {progress === null ? <span className="text-[11px] text-faint">بلا مهام</span> : <Progress value={progress} className="w-20" />}
        <Badge>{PROJECT_STATUS_LABEL[project.status]}</Badge>
        <Button variant="ghost" size="icon" className="size-7" onClick={onEdit} aria-label={`تعديل المشروع ${project.title}`}><Icon name="edit" className="size-3.5" /></Button>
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
            <form onSubmit={addTask} className="mt-2"><Input value={text} onChange={(e) => setText(e.target.value)} placeholder="+ مهمة جديدة في هذا المشروع" className="h-9 border-dashed text-xs" /></form>
          )}
        </div>
      )}
    </li>
  );
}
