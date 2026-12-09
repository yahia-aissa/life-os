import { localDate } from "@life-os/kernel";
import { Badge, Button, Checkbox, cn, Icon, Input } from "@life-os/ui";
import { useState, type FormEvent } from "react";
import { useTasksService } from "./hooks";
import { parseQuickAdd } from "./quick-add";
import { isOverdue } from "./service";
import type { Priority, Task } from "./types";

const PRIORITY_LABEL: Record<Priority, string> = { 1: "عاجل", 2: "مهم", 3: "عادي", 4: "" };
const PRIORITY_TONE = { 1: "danger", 2: "warn", 3: "neutral", 4: "neutral" } as const;

export function formatDue(dueDate: string, today = localDate()): string {
  if (dueDate === today) return "اليوم";
  const t = new Date(`${today}T12:00:00`);
  const d = new Date(`${dueDate}T12:00:00`);
  const diff = Math.round((d.getTime() - t.getTime()) / 86_400_000);
  if (diff === 1) return "غداً";
  if (diff === -1) return "أمس";
  if (diff < 0) return `متأخرة ${Math.abs(diff)} أيام`;
  if (diff < 7) return new Intl.DateTimeFormat("ar-DZ", { weekday: "long" }).format(d);
  return new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { day: "numeric", month: "short" }).format(d);
}

export function QuickAdd({ autoFocus }: { autoFocus?: boolean }) {
  const service = useTasksService();
  const [text, setText] = useState("");
  const preview = text.trim() ? parseQuickAdd(text) : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await service.quickAdd(text)) setText("");
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <div className="flex gap-2">
        <Input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="أضف مهمة… مثال: اتصل بأحمد غداً !1 #عمل"
          aria-label="إضافة مهمة سريعة"
          autoFocus={autoFocus}
        />
        <Button type="submit" size="icon" className="size-11 shrink-0" aria-label="إضافة" disabled={!preview?.title}>
          <Icon name="plus" />
        </Button>
      </div>
      {preview && (preview.dueDate || preview.priority < 4 || preview.tags.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 ps-1 text-xs text-muted">
          <span>سيتم التعرف على:</span>
          {preview.dueDate && <Badge tone="accent">{formatDue(preview.dueDate)}</Badge>}
          {preview.priority < 4 && (
            <Badge tone={PRIORITY_TONE[preview.priority]}>{PRIORITY_LABEL[preview.priority]}</Badge>
          )}
          {preview.tags.map((t) => (
            <Badge key={t}>#{t}</Badge>
          ))}
        </div>
      )}
    </form>
  );
}

export function TaskRow({ task, compact }: { task: Task; compact?: boolean }) {
  const service = useTasksService();
  const done = task.status === "done";
  const overdue = isOverdue(task);

  return (
    <li className="group flex items-start gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-surface-2">
      <div className="pt-0.5">
        <Checkbox checked={done} onChange={(v) => service.setDone(task.id, v)} label={task.title} />
      </div>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm leading-6 text-ink", done && "text-faint line-through")}>{task.title}</p>
        {!compact && (task.dueDate || task.priority < 4 || task.tags.length > 0) && (
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            {task.dueDate && !done && (
              <Badge tone={overdue ? "danger" : "neutral"}>
                <Icon name="calendar" className="size-3" />
                {formatDue(task.dueDate)}
              </Badge>
            )}
            {task.priority < 4 && (
              <Badge tone={PRIORITY_TONE[task.priority]}>
                <Icon name="flag" className="size-3" />
                {PRIORITY_LABEL[task.priority]}
              </Badge>
            )}
            {task.tags.map((t) => (
              <Badge key={t}>#{t}</Badge>
            ))}
          </div>
        )}
      </div>
      {compact && task.priority < 4 && !done && (
        <span
          className={cn("mt-2 size-2 rounded-full", task.priority === 1 ? "bg-danger" : task.priority === 2 ? "bg-warn" : "bg-faint")}
          aria-label={PRIORITY_LABEL[task.priority]}
        />
      )}
      {!compact && (
        <Button
          variant="danger"
          size="icon"
          className="size-8 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
          onClick={() => service.remove(task.id)}
          aria-label="حذف المهمة"
        >
          <Icon name="trash" className="size-4" />
        </Button>
      )}
    </li>
  );
}
