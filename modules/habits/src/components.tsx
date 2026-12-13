import { addDays, formatDay, WEEKDAY_NAMES } from "@life-os/kernel";
import { AreaOptions } from "@life-os/kernel/react";
import { Button, Checkbox, ChoiceChips, cn, Dialog, Field, Icon, IconBubble, Input, Select } from "@life-os/ui";
import { useState } from "react";
import { useHabitsService } from "./hooks";
import { isDoneOn, isScheduled, scheduleLabel, streak, valueOn, weekCount, type LogIndex } from "./logic";
import type { HabitInput } from "./service";
import { TIME_OF_DAY_LABEL, type Habit, type HabitSchedule, type Routine, type RoutineRun, type TimeOfDay } from "./types";

export const HABIT_ICONS = ["sun", "moon", "heart", "book", "zap", "flame", "growth", "brain", "learning", "users", "wallet", "work", "edit", "clock", "star", "check"];

export function HabitControl({ habit, idx, date, size = "md" }: { habit: Habit; idx: LogIndex; date: string; size?: "sm" | "md" }) {
  const service = useHabitsService();
  const value = valueOn(idx, habit.id, date);
  if (habit.kind === "count") {
    const done = value >= habit.target;
    return (
      <div className="flex items-center gap-1">
        <button type="button" aria-label={`إنقاص ${habit.name}`} onClick={() => service.increment(habit, date, -1)} disabled={value === 0} className="grid size-7 place-items-center rounded-lg bg-surface-2 text-sm disabled:opacity-40">−</button>
        <span className={cn("text-center text-xs font-semibold", size === "sm" ? "w-8" : "w-10", done ? "text-accent" : "text-ink")}>
          {value}/{habit.target}
        </span>
        <button type="button" aria-label={`زيادة ${habit.name}`} onClick={() => service.increment(habit, date, 1)} className="grid size-7 place-items-center rounded-lg bg-accent text-sm text-on-accent">+</button>
      </div>
    );
  }
  return <Checkbox checked={value >= habit.target} onChange={() => service.toggle(habit, date)} label={habit.name} />;
}

export function HabitRow({ habit, idx, date, today, selected, onSelect, onEdit }: { habit: Habit; idx: LogIndex; date: string; today: string; selected?: boolean; onSelect?: () => void; onEdit?: () => void }) {
  const last7 = Array.from({ length: 7 }, (_, i) => addDays(date, i - 6));
  const s = streak(habit, idx, today);
  const scheduled = isScheduled(habit, date);
  const meta = habit.schedule.type === "perWeek" ? `${scheduleLabel(habit)} · ${weekCount(habit, idx, date)}/${habit.schedule.times}` : scheduleLabel(habit);
  const done = isDoneOn(habit, idx, date);

  return (
    <li className={cn("group flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-2", selected && "bg-accent/5")}>
      <IconBubble icon={habit.icon} muted={!done && valueOn(idx, habit.id, date) === 0} />
      <button type="button" onClick={onSelect} className="min-w-0 flex-1 text-start">
        <p className="truncate text-sm font-medium">{habit.name}</p>
        <p className="truncate text-[11px] text-muted">{scheduled ? meta : `${meta} · ليس اليوم`}</p>
      </button>
      <div className="hidden items-center gap-1 sm:flex" aria-label="آخر 7 أيام">
        {last7.map((d) => (
          <span key={d} title={formatDay(d)} className={cn("size-2 rounded-full", !isScheduled(habit, d) ? "bg-transparent ring-1 ring-line" : isDoneOn(habit, idx, d) ? "bg-accent" : "bg-line")} />
        ))}
      </div>
      <span className={cn("flex w-11 items-center justify-end gap-0.5 text-xs font-semibold", s > 0 ? "text-warn" : "text-faint")} title="السلسلة الحالية">
        <Icon name="flame" className="size-3.5" />
        {s}
      </span>
      {onEdit && (
        <Button variant="ghost" size="icon" className="size-8 opacity-0 group-hover:opacity-100 focus:opacity-100" onClick={onEdit} aria-label={`تعديل ${habit.name}`}>
          <Icon name="edit" className="size-4" />
        </Button>
      )}
      <HabitControl habit={habit} idx={idx} date={date} />
    </li>
  );
}

type Draft = HabitInput;
const emptyDraft = (): Draft => ({ name: "", icon: "star", kind: "check", target: 1, schedule: { type: "daily" }, timeOfDay: "anytime", areaId: null });

export function HabitDialog({ open, onClose, habit }: { open: boolean; onClose: () => void; habit?: Habit }) {
  const service = useHabitsService();
  const [draft, setDraft] = useState<Draft>(() => (habit ? { ...habit } : emptyDraft()));
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const scheduleType = draft.schedule.type;

  const save = async () => {
    if (!draft.name.trim()) return;
    const clean: Draft = { ...draft, name: draft.name.trim(), target: draft.kind === "check" ? 1 : Math.max(1, draft.target) };
    if (habit) await service.updateHabit(habit.id, clean);
    else await service.createHabit(clean);
    onClose();
  };

  const setSchedule = (type: HabitSchedule["type"]) =>
    set({ schedule: type === "daily" ? { type } : type === "weekdays" ? { type, days: [0, 1, 2, 3, 4] } : { type, times: 3 } });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={habit ? "تعديل العادة" : "عادة جديدة"}
      footer={
        <>
          {habit && (
            <Button variant="danger" className="me-auto" onClick={async () => { await service.archiveHabit(habit.id); onClose(); }}>
              <Icon name="trash" className="size-4" />أرشفة
            </Button>
          )}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save} disabled={!draft.name.trim()}>حفظ</Button>
        </>
      }
    >
      <Field label="اسم العادة">
        <Input value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="مثال: قراءة 20 صفحة" autoFocus />
      </Field>
      <Field label="الأيقونة">
        <div className="flex flex-wrap gap-1.5">
          {HABIT_ICONS.map((i) => (
            <button key={i} type="button" aria-label={i} aria-pressed={draft.icon === i} onClick={() => set({ icon: i })} className={cn("grid size-9 place-items-center rounded-xl", draft.icon === i ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>
              <Icon name={i} className="size-4" />
            </button>
          ))}
        </div>
      </Field>
      <Field label="النوع">
        <ChoiceChips value={draft.kind} onChange={(kind) => set({ kind, target: kind === "check" ? 1 : Math.max(2, draft.target) })} items={[{ value: "check", label: "تمّ / لم يتم" }, { value: "count", label: "عدد (مثل 8 أكواب)" }]} />
      </Field>
      {draft.kind === "count" && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="الهدف اليومي"><Input type="number" min={1} value={draft.target} onChange={(e) => set({ target: Number(e.target.value) })} /></Field>
          <Field label="الوحدة"><Input value={draft.unit ?? ""} onChange={(e) => set({ unit: e.target.value })} placeholder="أكواب، صفحات…" /></Field>
        </div>
      )}
      <Field label="التكرار">
        <ChoiceChips value={scheduleType} onChange={setSchedule} items={[{ value: "daily", label: "يومياً" }, { value: "weekdays", label: "أيام محددة" }, { value: "perWeek", label: "عدد مرات أسبوعياً" }]} />
      </Field>
      {draft.schedule.type === "weekdays" && (
        <div className="flex flex-wrap gap-1.5">
          {[6, 0, 1, 2, 3, 4, 5].map((d) => {
            const days = (draft.schedule as { days: number[] }).days;
            const on = days.includes(d);
            return (
              <button key={d} type="button" aria-pressed={on} onClick={() => set({ schedule: { type: "weekdays", days: on ? days.filter((x) => x !== d) : [...days, d] } })} className={cn("rounded-xl px-3 py-1.5 text-xs", on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>
                {WEEKDAY_NAMES[d]}
              </button>
            );
          })}
        </div>
      )}
      {draft.schedule.type === "perWeek" && (
        <Field label="كم مرة في الأسبوع؟">
          <ChoiceChips value={draft.schedule.times} onChange={(times) => set({ schedule: { type: "perWeek", times } })} items={[1, 2, 3, 4, 5, 6].map((n) => ({ value: n, label: String(n) }))} />
        </Field>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="الوقت">
          <Select value={draft.timeOfDay} onChange={(e) => set({ timeOfDay: e.target.value as TimeOfDay })}>
            {(Object.keys(TIME_OF_DAY_LABEL) as TimeOfDay[]).map((t) => <option key={t} value={t}>{TIME_OF_DAY_LABEL[t]}</option>)}
          </Select>
        </Field>
        <Field label="مجال الحياة">
          <Select value={draft.areaId ?? ""} onChange={(e) => set({ areaId: e.target.value || null })}>
            <option value="">بدون</option>
            <AreaOptions value={draft.areaId} />
          </Select>
        </Field>
      </div>
    </Dialog>
  );
}

export function RoutineCard({ routine, run, date, onEdit }: { routine: Routine; run?: RoutineRun; date: string; onEdit: () => void }) {
  const service = useHabitsService();
  const done = new Set(run?.done ?? []);
  const minutes = routine.steps.reduce((s, x) => s + x.minutes, 0);
  const next = routine.steps.find((s) => !done.has(s.id));
  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold"><Icon name={routine.timeOfDay === "evening" ? "moon" : "sun"} className="size-4 text-accent" />{routine.name}</p>
        <div className="flex items-center gap-1">
          <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">{minutes} دقيقة</span>
          <Button variant="ghost" size="icon" className="size-7" onClick={onEdit} aria-label="تعديل الروتين"><Icon name="edit" className="size-3.5" /></Button>
        </div>
      </div>
      <ol className="space-y-1">
        {routine.steps.map((s, i) => {
          const d = done.has(s.id);
          return (
            <li key={s.id}>
              <button type="button" onClick={() => service.toggleStep(routine, date, s.id)} className="flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-start text-sm hover:bg-surface-2">
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold", d ? "bg-accent text-on-accent" : s === next ? "border-2 border-accent text-accent" : "bg-surface-2 text-muted")}>
                  {d ? <Icon name="check" className="size-3.5" /> : i + 1}
                </span>
                <span className={cn("flex-1", d && "text-faint line-through")}>{s.title}</span>
                <span className="text-xs text-muted">{s.minutes} د</span>
              </button>
            </li>
          );
        })}
      </ol>
      {next ? (
        <Button className="mt-3 w-full" onClick={() => service.toggleStep(routine, date, next.id)}>
          <Icon name="check" className="size-4" />تمّ: {next.title}
        </Button>
      ) : (
        <p className="mt-3 rounded-xl bg-accent/10 py-2 text-center text-sm font-medium text-accent">اكتمل الروتين ✨</p>
      )}
    </div>
  );
}

export function RoutineDialog({ open, onClose, routine }: { open: boolean; onClose: () => void; routine?: Routine }) {
  const service = useHabitsService();
  const [name, setName] = useState(routine?.name ?? "روتين الصباح");
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(routine?.timeOfDay ?? "morning");
  const [areaId, setAreaId] = useState<string | null>(routine?.areaId ?? null);
  const [steps, setSteps] = useState<Array<{ id?: string; title: string; minutes: number }>>(routine?.steps ?? [{ title: "", minutes: 5 }]);
  const update = (i: number, patch: Partial<{ title: string; minutes: number }>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const save = async () => {
    await service.saveRoutine({ id: routine?.id, name: name.trim() || "روتين", timeOfDay, areaId, steps });
    onClose();
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={routine ? "تعديل الروتين" : "روتين جديد"}
      footer={
        <>
          {routine && <Button variant="danger" className="me-auto" onClick={async () => { await service.routines.remove(routine.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save}>حفظ</Button>
        </>
      }
    >
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label="الاسم"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="الوقت">
          <Select value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)}>
            {(Object.keys(TIME_OF_DAY_LABEL) as TimeOfDay[]).map((t) => <option key={t} value={t}>{TIME_OF_DAY_LABEL[t]}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="مجال الحياة">
        <Select value={areaId ?? ""} onChange={(e) => setAreaId(e.target.value || null)}>
          <option value="">بدون</option>
          <AreaOptions value={areaId} />
        </Select>
      </Field>
      <Field label="الخطوات بالترتيب">
        <div className="space-y-2">
          {steps.map((s, i) => (
            <div key={s.id ?? i} className="flex items-center gap-2">
              <span className="w-5 text-center text-xs text-muted">{i + 1}</span>
              <Input value={s.title} onChange={(e) => update(i, { title: e.target.value })} placeholder="خطوة…" />
              <Input type="number" min={0} value={s.minutes} onChange={(e) => update(i, { minutes: Number(e.target.value) })} className="w-20" aria-label="الدقائق" />
              <Button variant="ghost" size="icon" onClick={() => setSteps((x) => x.filter((_, j) => j !== i))} aria-label="حذف الخطوة"><Icon name="close" className="size-4" /></Button>
            </div>
          ))}
          <Button variant="subtle" size="sm" onClick={() => setSteps((x) => [...x, { title: "", minutes: 5 }])}><Icon name="plus" className="size-3.5" />خطوة</Button>
        </div>
      </Field>
    </Dialog>
  );
}

export function dayLabel(date: string, today: string) {
  return date === today ? "اليوم" : date === addDays(today, -1) ? "أمس" : formatDay(date, { weekday: true });
}
