import { localDate, type WidgetProps } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { Card, CardHeader, EmptyState } from "@life-os/ui";
import { QuickAdd, TaskRow } from "./components";
import { useAllTasks } from "./hooks";
import { dayPriorities, tasksForDay } from "./service";

/** The chosen day's tasks (today by default): due and done, from the one tasks list. */
export function TodayTasksWidget({ date = localDate(), isToday = true }: Partial<WidgetProps>) {
  const tasks = useAllTasks() ?? [];
  const { open, done } = tasksForDay(tasks, date);
  const total = open.length + done.length;

  return (
    <Card>
      <CardHeader title={isToday ? "مهام اليوم" : "مهام هذا اليوم"} icon="tasks" action={total > 0 && <span className="text-xs text-muted">{done.length} / {total} منجزة</span>} />
      {total > 0 && (
        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full rounded-full bg-accent transition-all duration-500" style={{ width: `${(done.length / total) * 100}%` }} />
        </div>
      )}
      {isToday && <QuickAdd />}
      {open.length === 0 ? (
        <EmptyState icon="check" title={done.length ? "أنجزت كل مهام اليوم 🎉" : isToday ? "يومك فارغ" : "لا مهام مستحقة في هذا اليوم"} />
      ) : (
        <ul className="mt-3">
          {open.slice(0, 6).map((t) => <TaskRow key={t.id} task={t} compact />)}
        </ul>
      )}
      {open.length > 6 && <AppLink to="/tasks" className="mt-2 block text-xs text-accent">و{open.length - 6} مهام أخرى</AppLink>}
    </Card>
  );
}

/** The day's priorities: its most important open tasks (priority 1–2), checkable here. */
export function PrioritiesWidget({ date = localDate(), isToday = true }: Partial<WidgetProps>) {
  const tasks = useAllTasks() ?? [];
  const top = dayPriorities(tasks, date);
  return (
    <Card>
      <CardHeader title={isToday ? "أولويات اليوم" : "أولويات هذا اليوم"} icon="flag" />
      {top.length ? <ul>{top.map((t) => <TaskRow key={t.id} task={t} compact />)}</ul> : <p className="text-xs text-muted">لا مهام بأولوية عالية مستحقة. أعطِ المهمة الأهم أولوية «عاجلة» أو «مهمة» (!1 أو !2 عند كتابتها) لتظهر هنا.</p>}
    </Card>
  );
}
