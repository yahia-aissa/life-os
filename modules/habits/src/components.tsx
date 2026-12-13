import { localDate } from "@life-os/kernel";
import { AreaOptions } from "@life-os/kernel/react";
import { Button, Card, CardHeader, cn, Dialog, Field, Icon, Input, Select } from "@life-os/ui";
import { useState } from "react";
import { useHabitsData, useHabitsService } from "./hooks";
import { STARTER_ROUTINE } from "./service";
import { TIME_OF_DAY_LABEL, type Habit, type Routine, type RoutineRun, type TimeOfDay } from "./types";

/**
 * Routines as they are today (ordered steps). A step may point to a habit:
 * checking it records that habit's practice — the same record, never a copy.
 * The fuller routine system is the next phase.
 */
export function RoutinesView() {
  const { data, service } = useHabitsData();
  const [edit, setEdit] = useState<Routine | "new" | null>(null);
  const today = localDate();
  if (!data) return null;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">سلسلة خطوات تؤديها بالترتيب. اربط خطوة بعادة لتُسجَّل ممارستها تلقائياً عند إتمام الخطوة.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {data.routines.map((r) => <Card key={r.id}><RoutineCard routine={r} run={data.runs.find((x) => x.routineId === r.id && x.date === today)} date={today} habits={data.all} onEdit={() => setEdit(r)} /></Card>)}
        <Card>
          <CardHeader title="روتين جديد" icon="sun" />
          <div className="flex flex-wrap gap-2">
            {!data.routines.length && <Button size="sm" onClick={() => service.saveRoutine(STARTER_ROUTINE)}>استخدم «روتين الصباح» الجاهز</Button>}
            <Button size="sm" variant="subtle" onClick={() => setEdit("new")}><Icon name="plus" className="size-3.5" />روتين مخصص</Button>
          </div>
        </Card>
      </div>
      {edit && <RoutineDialog key={edit === "new" ? "new" : edit.id} routine={edit === "new" ? undefined : edit} habits={data.habits} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function RoutineCard({ routine, run, date, habits, onEdit }: { routine: Routine; run?: RoutineRun; date: string; habits: Habit[]; onEdit: () => void }) {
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
          <Button variant="ghost" size="icon" className="size-7" onClick={onEdit} aria-label={`تعديل ${routine.name}`}><Icon name="edit" className="size-3.5" /></Button>
        </div>
      </div>
      <ol className="space-y-1">
        {routine.steps.map((s, i) => {
          const d = done.has(s.id);
          const habit = s.habitId ? habits.find((h) => h.id === s.habitId) : undefined;
          return (
            <li key={s.id}>
              <button type="button" onClick={() => service.toggleStep(routine, date, s.id)} className="flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-start text-sm hover:bg-surface-2">
                <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold", d ? "bg-accent text-on-accent" : s === next ? "border-2 border-accent text-accent" : "bg-surface-2 text-muted")}>
                  {d ? <Icon name="check" className="size-3.5" /> : i + 1}
                </span>
                <span className={cn("flex-1", d && "text-faint line-through")}>{s.title}{habit && <span className="ms-1 text-[10px] text-accent">· عادة</span>}</span>
                <span className="text-xs text-muted">{s.minutes} د</span>
              </button>
            </li>
          );
        })}
      </ol>
      {next ? (
        <Button className="mt-3 w-full" onClick={() => service.toggleStep(routine, date, next.id)}><Icon name="check" className="size-4" />تمّ: {next.title}</Button>
      ) : (
        <p className="mt-3 rounded-xl bg-accent/10 py-2 text-center text-sm font-medium text-accent">اكتمل الروتين</p>
      )}
    </div>
  );
}

export function RoutineDialog({ routine, habits, onClose }: { routine?: Routine; habits: Habit[]; onClose: () => void }) {
  const service = useHabitsService();
  const [name, setName] = useState(routine?.name ?? "روتين الصباح");
  const [timeOfDay, setTimeOfDay] = useState<TimeOfDay>(routine?.timeOfDay ?? "morning");
  const [areaId, setAreaId] = useState<string | null>(routine?.areaId ?? null);
  const [steps, setSteps] = useState<Array<{ id?: string; title: string; minutes: number; habitId?: string | null }>>(routine?.steps ?? [{ title: "", minutes: 5 }]);
  const update = (i: number, patch: Partial<{ title: string; minutes: number; habitId: string | null }>) => setSteps((s) => s.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={routine ? "تعديل الروتين" : "روتين جديد"}
      footer={<>{routine && <Button variant="danger" className="me-auto" onClick={async () => { await service.routines.remove(routine.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.saveRoutine({ id: routine?.id, name: name.trim() || "روتين", timeOfDay, areaId, steps }); onClose(); }}>حفظ</Button></>}
    >
      <div className="grid grid-cols-[1fr_auto] gap-3">
        <Field label="الاسم"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label="الوقت"><Select value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value as TimeOfDay)}>{(Object.keys(TIME_OF_DAY_LABEL) as TimeOfDay[]).map((t) => <option key={t} value={t}>{TIME_OF_DAY_LABEL[t]}</option>)}</Select></Field>
      </div>
      <Field label="مجال الحياة"><Select value={areaId ?? ""} onChange={(e) => setAreaId(e.target.value || null)}><option value="">بدون</option><AreaOptions value={areaId} /></Select></Field>
      <div role="group" aria-label="الخطوات بالترتيب" className="space-y-2">
        <span className="block text-xs font-semibold">الخطوات بالترتيب</span>
        {steps.map((s, i) => (
          <div key={s.id ?? i} className="grid grid-cols-[auto_1fr_70px_auto] items-center gap-2 sm:grid-cols-[auto_1fr_70px_160px_auto]">
            <span className="w-5 text-center text-xs text-muted">{i + 1}</span>
            <Input value={s.title} onChange={(e) => update(i, { title: e.target.value })} placeholder="خطوة…" aria-label={`الخطوة ${i + 1}`} />
            <Input type="number" min={0} value={s.minutes} onChange={(e) => update(i, { minutes: Number(e.target.value) })} aria-label="الدقائق" />
            <Select aria-label={`عادة الخطوة ${i + 1}`} value={s.habitId ?? ""} onChange={(e) => update(i, { habitId: e.target.value || null, ...(e.target.value && !s.title ? { title: habits.find((h) => h.id === e.target.value)?.name ?? "" } : {}) })} className="col-span-3 sm:col-span-1">
              <option value="">بلا عادة</option>
              {habits.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
            </Select>
            <Button variant="ghost" size="icon" onClick={() => setSteps((x) => x.filter((_, j) => j !== i))} aria-label="حذف الخطوة"><Icon name="close" className="size-4" /></Button>
          </div>
        ))}
        <Button variant="subtle" size="sm" onClick={() => setSteps((x) => [...x, { title: "", minutes: 5 }])}><Icon name="plus" className="size-3.5" />خطوة</Button>
      </div>
    </Dialog>
  );
}
