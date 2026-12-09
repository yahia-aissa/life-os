import { addDays, dayToDate, localDate, startOfWeek, WEEKDAY_NAMES, weekDays } from "@life-os/kernel";
import { Button, Card, CardHeader, cn, EmptyState, Icon, PageHeader, Ring, Signed } from "@life-os/ui";
import { useState } from "react";
import { dayLabel, HabitDialog, HabitRow, RoutineCard, RoutineDialog } from "./components";
import { useHabitsData } from "./hooks";
import { bestStreak, completionRate, dayProgress, history, isScheduled, weakestWeekday } from "./logic";
import { STARTER_HABITS, STARTER_ROUTINE } from "./service";
import { TIME_OF_DAY_ICON, TIME_OF_DAY_LABEL, type Habit, type Routine, type TimeOfDay } from "./types";

export function HabitsPage() {
  const { service, data, idx } = useHabitsData();
  const today = localDate();
  const [date, setDate] = useState(today);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Habit | "new" | null>(null);
  const [routineEdit, setRoutineEdit] = useState<Routine | "new" | null>(null);

  if (!data) return null;
  const { habits, routines, runs } = data;
  const selected = habits.find((h) => h.id === selectedId) ?? habits[0];

  const dialogs = (
    <>
      {editing && <HabitDialog key={editing === "new" ? "new" : editing.id} open onClose={() => setEditing(null)} habit={editing === "new" ? undefined : editing} />}
      {routineEdit && <RoutineDialog key={routineEdit === "new" ? "new" : routineEdit.id} open onClose={() => setRoutineEdit(null)} routine={routineEdit === "new" ? undefined : routineEdit} />}
    </>
  );

  if (habits.length === 0) return <Onboarding onCustom={() => setEditing("new")} dialogs={dialogs} />;

  const thisWeek = completionRate(habits, idx, startOfWeek(today), today);
  const lastWeekEnd = addDays(startOfWeek(today), -1);
  const lastWeek = completionRate(habits, idx, addDays(lastWeekEnd, -6), lastWeekEnd);
  const weak = weakestWeekday(habits, idx, today);
  const groups = (["morning", "anytime", "evening"] as TimeOfDay[])
    .map((t) => ({ t, items: habits.filter((h) => h.timeOfDay === t) }))
    .filter((g) => g.items.length);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="العادات والروتين"
        subtitle="ما تكرره كل يوم يصنع من تكون."
        action={<Button onClick={() => setEditing("new")}><Icon name="plus" className="size-4" />عادة جديدة</Button>}
      />

      <div className="mb-5 grid grid-cols-7 gap-1.5 sm:gap-2">
        {weekDays(today).map((d) => {
          const p = dayProgress(habits, idx, d);
          const future = d > today;
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => setDate(d)}
              aria-pressed={d === date}
              className={cn("flex flex-col items-center gap-2 rounded-2xl border py-3 transition-colors disabled:opacity-50", d === date ? "border-accent bg-accent/5" : "border-line bg-surface hover:border-accent/40")}
            >
              <span className={cn("text-[10px] sm:text-[11px]", d === today ? "font-semibold text-accent" : "text-muted")}>{WEEKDAY_NAMES[dayToDate(d).getDay()]}</span>
              <Ring value={future ? 0 : p.pct} size={34}>{Number(d.slice(8))}</Ring>
            </button>
          );
        })}
      </div>

      {date !== today && (
        <div className="mb-4 flex items-center justify-between rounded-xl bg-warn/10 px-4 py-2 text-sm text-warn">
          <span>تسجّل الآن ليوم: {dayLabel(date, today)}</span>
          <Button size="sm" variant="ghost" onClick={() => setDate(today)}>العودة لليوم</Button>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {groups.map((g) => (
            <Card key={g.t} className="p-3">
              <div className="mb-1 flex items-center gap-2 px-2 pt-1 text-xs font-semibold text-muted">
                <Icon name={TIME_OF_DAY_ICON[g.t]} className="size-4" />
                {TIME_OF_DAY_LABEL[g.t]}
              </div>
              <ul>
                {g.items.map((h) => (
                  <HabitRow key={h.id} habit={h} idx={idx} date={date} today={today} selected={selected?.id === h.id} onSelect={() => setSelectedId(h.id)} onEdit={() => setEditing(h)} />
                ))}
              </ul>
            </Card>
          ))}

          {selected && <HeatmapCard habit={selected} idx={idx} today={today} />}
        </div>

        <div className="space-y-4">
          {routines.map((r) => (
            <Card key={r.id}>
              <RoutineCard routine={r} run={runs.find((x) => x.routineId === r.id && x.date === date)} date={date} onEdit={() => setRoutineEdit(r)} />
            </Card>
          ))}
          {routines.length === 0 ? (
            <Card>
              <CardHeader title="الروتين" icon="sun" />
              <p className="mb-3 text-sm text-muted">سلسلة خطوات تؤديها بالترتيب كل صباح أو مساء.</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => service.saveRoutine(STARTER_ROUTINE)}>استخدم «روتين الصباح» الجاهز</Button>
                <Button size="sm" variant="subtle" onClick={() => setRoutineEdit("new")}>روتين مخصص</Button>
              </div>
            </Card>
          ) : (
            <Button variant="subtle" className="w-full" onClick={() => setRoutineEdit("new")}><Icon name="plus" className="size-4" />روتين جديد</Button>
          )}

          <Card>
            <CardHeader title="هذا الأسبوع" icon="trend" />
            <div className="flex items-center gap-4">
              <Ring value={thisWeek} size={72} stroke={7}><span className="text-base">{Math.round(thisWeek)}%</span></Ring>
              <div className="text-sm leading-relaxed text-muted">
                <p>نسبة الالتزام منذ السبت</p>
                {lastWeek > 0 && (
                  <p>
                    الأسبوع الماضي {Math.round(lastWeek)}%{" "}
                    <b className={thisWeek >= lastWeek ? "text-accent" : "text-warn"}>
                      (<Signed value={thisWeek - lastWeek} />)
                    </b>
                  </p>
                )}
              </div>
            </div>
            {weak && weak.rate < 0.7 && (
              <p className="mt-4 rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">
                <Icon name="sparkles" className="mb-1 size-4 text-accent" />
                أضعف أيامك في الالتزام: <b className="text-ink">{WEEKDAY_NAMES[weak.weekday]}</b> ({Math.round(weak.rate * 100)}%). جرّب تخفيف عادات هذا اليوم أو نقلها لوقت آخر.
              </p>
            )}
          </Card>
        </div>
      </div>
      {dialogs}
    </div>
  );
}

function HeatmapCard({ habit, idx, today }: { habit: Habit; idx: ReturnType<typeof useHabitsData>["idx"]; today: string }) {
  // Align to full weeks (Saturday → Friday) so rows are weekdays
  const end = addDays(startOfWeek(today), 6);
  const cells = history(habit, idx, end, 26 * 7);
  const scheduledDays = cells.filter((c) => c.level !== null && c.date <= today);
  const rate = scheduledDays.length ? (scheduledDays.filter((c) => c.level === 3).length / scheduledDays.length) * 100 : 0;
  const mix = (p: number) => `color-mix(in oklab, var(--accent) ${p}%, var(--surface))`;
  return (
    <Card>
      <CardHeader
        title={`سجل «${habit.name}» — آخر 6 أشهر`}
        icon={habit.icon}
        action={<div className="flex gap-4 text-xs text-muted"><span>أطول سلسلة <b className="text-ink">{bestStreak(habit, idx, today)}</b></span><span>الالتزام <b className="text-ink">{Math.round(rate)}%</b></span></div>}
      />
      <div className="grid grid-flow-col grid-rows-7 gap-[3px]" role="img" aria-label={`سجل ${habit.name}`}>
        {cells.map((c) => (
          <span
            key={c.date}
            title={c.date}
            className="aspect-square rounded-[3px]"
            style={{ background: c.date > today ? "transparent" : c.level === null ? "transparent" : c.level === 0 ? "var(--surface-2)" : mix([0, 35, 65, 100][c.level]!), outline: c.level === null && c.date <= today ? "1px solid var(--line)" : undefined, outlineOffset: -1 }}
          />
        ))}
      </div>
      <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
        <span>قبل 6 أشهر</span>
        <div className="flex items-center gap-1">
          أقل
          {[0, 35, 65, 100].map((p) => <span key={p} className="size-2.5 rounded-[3px]" style={{ background: p ? mix(p) : "var(--surface-2)" }} />)}
          أكثر
        </div>
        <span>هذا الأسبوع</span>
      </div>
      {!isScheduled(habit, today) && <p className="mt-2 text-[11px] text-faint">المربعات المحددة بإطار فقط: أيام غير مجدولة.</p>}
    </Card>
  );
}

function Onboarding({ onCustom, dialogs }: { onCustom: () => void; dialogs: React.ReactNode }) {
  const { service } = useHabitsData();
  const [picked, setPicked] = useState<string[]>(STARTER_HABITS.slice(0, 4).map((h) => h.name));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="العادات والروتين" subtitle="ابدأ بعادات قليلة — الاستمرار أهم من الكثرة." />
      <Card>
        <EmptyState icon="habits" title="اختر عاداتك الأولى" hint="يمكنك تعديلها أو حذفها لاحقاً. ننصح بالبدء بـ 3 إلى 5 عادات." />
        <div className="grid gap-2 sm:grid-cols-2">
          {STARTER_HABITS.map((h) => {
            const on = picked.includes(h.name);
            return (
              <button key={h.name} type="button" aria-pressed={on} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== h.name) : [...p, h.name]))} className={cn("flex items-center gap-3 rounded-xl border p-3 text-start text-sm transition-colors", on ? "border-accent bg-accent/5" : "border-line")}>
                <span className={cn("grid size-8 place-items-center rounded-lg", on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}><Icon name={on ? "check" : h.icon} className="size-4" /></span>
                {h.name}
              </button>
            );
          })}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          <Button disabled={!picked.length} onClick={() => service.addStarterHabits(picked)}>إضافة {picked.length} عادات</Button>
          <Button variant="subtle" onClick={onCustom}>عادة مخصصة</Button>
        </div>
      </Card>
      {dialogs}
    </div>
  );
}
