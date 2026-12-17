import { formatTime, localDate, type WidgetProps } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { Card, CardHeader, cn, EmptyState, Ring } from "@life-os/ui";
import { criterionLabel, dayInfo, quotaState } from "./engine";
import { useRecentHabitsData, useRoutineList } from "./hooks";
import { HabitIcon, LogControl, QuotaLine } from "./ui";

/**
 * Today's habits — read from the habits engine and recorded through the same
 * service as the habits page, so both always agree.
 */
export function TodayHabitsWidget({ date }: Partial<WidgetProps>) {
  const realToday = localDate();
  // the home page's chosen day (ADR-0022); records go to that day, as on the habits page
  const today = date ?? realToday;
  // that day and its week/month only: no history read on the Today page (AUD-03)
  const { data, idx } = useRecentHabitsData(today);
  const routines = useRoutineList().data?.routines ?? [];
  if (!data) return null;
  const rows = data.habits.map((h) => ({ h, i: dayInfo(h, idx, today, realToday), q: quotaState(h, idx, today, realToday) }));
  const due = rows.filter(({ i }) => i.required).sort((a, b) => Number(b.h.priority) - Number(a.h.priority) || (a.h.preferredAt ?? 9999) - (b.h.preferredAt ?? 9999));
  const flexible = rows.filter(({ q, i }) => q && (!q.met || i.state === "done"));
  const done = due.filter(({ i }) => i.state === "done").length;
  const routineHabits = new Set(routines.flatMap((r) => r.steps.flatMap((s) => (s.ref?.type === "habit" ? [s.ref.id] : []))));

  return (
    <Card>
      <CardHeader title={today === realToday ? "عادات اليوم" : "عادات هذا اليوم"} icon="habits" action={due.length > 0 ? <Ring value={(done / due.length) * 100} size={34}>{done}/{due.length}</Ring> : <AppLink to="/habits" className="text-xs text-accent">العادات</AppLink>} />
      {due.length === 0 && flexible.length === 0 ? (
        <EmptyState icon="habits" title={data.habits.length ? "لا عادات مطلوبة اليوم" : "لم تضف عادات بعد"} hint={data.habits.length ? undefined : "من صفحة العادات أنشئ عادتك الأولى."} />
      ) : (
        <ul className="space-y-1">
          {due.map(({ h, i }) => (
            <li key={h.id} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
              <HabitIcon habit={h} muted={i.state !== "done"} />
              <AppLink to={`/habits?id=${h.id}`} className="min-w-0 flex-1">
                <span className={cn("block truncate text-sm", i.state === "done" && "text-muted")}>{h.name}</span>
                <span className="block truncate text-[11px] text-muted">
                  {h.measure !== "binary" ? criterionLabel(h, i.target) : ""}{h.preferredAt !== null ? `${h.measure !== "binary" ? " · " : ""}${formatTime(h.preferredAt)}` : ""}{routineHabits.has(h.id) ? " · في الروتين" : ""}
                </span>
              </AppLink>
              <LogControl habit={h} idx={idx} date={today} compact />
            </li>
          ))}
          {flexible.length > 0 && <li className="pt-2 text-[11px] font-semibold text-muted">في أي وقت هذا الأسبوع/الشهر</li>}
          {flexible.map(({ h, i }) => (
            <li key={h.id} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
              <HabitIcon habit={h} muted={i.state !== "done"} size="sm" />
              <AppLink to={`/habits?id=${h.id}`} className="min-w-0 flex-1">
                <span className="block truncate text-sm">{h.name}</span>
                <QuotaLine habit={h} idx={idx} date={today} />
              </AppLink>
              <LogControl habit={h} idx={idx} date={today} compact />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
