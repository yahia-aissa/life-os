import { Card, EmptyState, PageHeader, Tabs } from "@life-os/ui";
import { useState } from "react";
import { QuickAdd, TaskRow } from "./components";
import { useAllTasks } from "./hooks";
import { selectTasks, type TaskView } from "./service";

const EMPTY: Record<TaskView, { title: string; hint: string }> = {
  today: { title: "لا مهام لليوم", hint: "أضف مهمة بكلمة «اليوم» أو «غداً» وسيُحدَّد تاريخها تلقائياً." },
  upcoming: { title: "لا مهام قادمة", hint: "جرّب: «اجتماع الفريق يوم الخميس»." },
  all: { title: "قائمتك فارغة", hint: "ابدأ بإضافة أول مهمة من الحقل أعلاه." },
  done: { title: "لم تُنجز مهام بعد", hint: "المهام المنجزة ستظهر هنا." },
};

export function TasksPage() {
  const tasks = useAllTasks() ?? [];
  const [view, setView] = useState<TaskView>("today");
  const visible = selectTasks(tasks, view);

  const count = (v: TaskView) => selectTasks(tasks, v).length;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="المهام" subtitle="التقط بسرعة، رتّب حسب الأولوية، وأنجز." />
      <Card className="mb-4">
        <QuickAdd autoFocus />
      </Card>
      <div className="mb-3">
        <Tabs
          value={view}
          onChange={setView}
          items={[
            { value: "today", label: "اليوم", count: count("today") },
            { value: "upcoming", label: "القادمة", count: count("upcoming") },
            { value: "all", label: "الكل", count: count("all") },
            { value: "done", label: "المنجزة" },
          ]}
        />
      </div>
      <Card className="p-2">
        {visible.length === 0 ? (
          <EmptyState icon="tasks" {...EMPTY[view]} />
        ) : (
          <ul className="divide-y divide-line/60">
            {visible.map((t) => (
              <TaskRow key={t.id} task={t} />
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
