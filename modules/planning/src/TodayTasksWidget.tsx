import { localDate } from "@life-os/kernel";
import { Card, CardHeader, EmptyState } from "@life-os/ui";
import { QuickAdd, TaskRow } from "./components";
import { useAllTasks } from "./hooks";
import { selectTasks } from "./service";

export function TodayTasksWidget() {
  const tasks = useAllTasks() ?? [];
  const today = selectTasks(tasks, "today");
  const doneToday = tasks.filter(
    (t) => t.status === "done" && t.completedAt !== null && localDate(new Date(t.completedAt)) === localDate(),
  ).length;
  const total = today.length + doneToday;

  return (
    <Card>
      <CardHeader
        title="مهام اليوم"
        icon="tasks"
        action={
          total > 0 && (
            <span className="text-xs text-muted">
              {doneToday} / {total} منجزة
            </span>
          )
        }
      />
      {total > 0 && (
        <div className="mb-4 h-1.5 overflow-hidden rounded-full bg-surface-2">
          <div
            className="h-full rounded-full bg-accent transition-all duration-500"
            style={{ width: `${(doneToday / total) * 100}%` }}
          />
        </div>
      )}
      <QuickAdd />
      {today.length === 0 ? (
        <EmptyState icon="check" title={doneToday ? "أنجزت كل مهام اليوم 🎉" : "يومك فارغ"} />
      ) : (
        <ul className="mt-3">
          {today.slice(0, 6).map((t) => (
            <TaskRow key={t.id} task={t} compact />
          ))}
        </ul>
      )}
    </Card>
  );
}
