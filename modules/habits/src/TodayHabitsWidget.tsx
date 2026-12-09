import { localDate } from "@life-os/kernel";
import { Card, CardHeader, EmptyState, IconBubble, Ring } from "@life-os/ui";
import { HabitControl } from "./components";
import { useHabitsData } from "./hooks";
import { dayProgress, isDoneOn, isDue } from "./logic";

export function TodayHabitsWidget() {
  const { data, idx } = useHabitsData();
  const today = localDate();
  if (!data) return null;
  const due = data.habits.filter((h) => isDue(h, idx, today));
  const p = dayProgress(data.habits, idx, today);

  return (
    <Card>
      <CardHeader title="عادات اليوم" icon="habits" action={due.length > 0 && <Ring value={p.pct} size={34}>{p.done}/{p.due}</Ring>} />
      {due.length === 0 ? (
        <EmptyState icon="habits" title={data.habits.length ? "لا عادات مجدولة اليوم" : "لم تضف عادات بعد"} hint={data.habits.length ? undefined : "من صفحة العادات اختر عاداتك الأولى."} />
      ) : (
        <ul className="space-y-1">
          {due.map((h) => (
            <li key={h.id} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
              <IconBubble icon={h.icon} muted={!isDoneOn(h, idx, today)} />
              <span className="flex-1 truncate text-sm">{h.name}</span>
              <HabitControl habit={h} idx={idx} date={today} size="sm" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
