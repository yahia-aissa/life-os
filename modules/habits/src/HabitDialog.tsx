import { AREA_COLORS, localDate, NO_REPEAT, WEEKDAY_NAMES, WEEK_START } from "@life-os/kernel";
import { AreaOptions, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Button, ChoiceChips, cn, Dialog, Field, Icon, Input, Select, SwitchField, Textarea } from "@life-os/ui";
import { useState } from "react";
import { stackCycle, targetOn } from "./engine";
import { useHabitsService } from "./hooks";
import type { LibraryHabit } from "./library";
import type { HabitInput } from "./service";
import { MEASURE_LABEL, TIME_OF_DAY_LABEL, type Habit, type HabitSchedule, type Measure, type TimeOfDay } from "./types";
import { Group } from "./ui";

const ICONS = ["habits", "sun", "moon", "book", "heart", "flame", "zap", "growth", "learning", "brain", "chat", "mic", "users", "work", "tasks", "edit", "star", "clock", "compass", "palette", "inbox"];
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const minutesOf = (v: string) => { const x = /^(\d{1,2}):(\d{2})$/.exec(v); return x ? Number(x[1]) * 60 + Number(x[2]) : null; };
type PeriodInfo = { id: string; kind: string; label: string; start: string; end: string };

/**
 * Create or edit a habit. The essentials fit in one screen; the rest
 * (why, triggers, stacking, obstacles, period, reminder) opens on demand.
 */
export function HabitDialog({ habit, from, habits, onClose, onSaved }: { habit?: Habit; from?: LibraryHabit; habits: Habit[]; onClose: () => void; onSaved?: (id: string) => void }) {
  const service = useHabitsService();
  const kernel = useKernel();
  const today = localDate();
  const periods = useLiveQuery(async () => {
    const r = await kernel.runTool<{ seasons: PeriodInfo[]; current: PeriodInfo[] }>("goals_periods", {}).catch(() => ({ seasons: [], current: [] }));
    return [...r.seasons, ...r.current];
  }, [kernel]);
  const [d, setD] = useState(() => ({
    name: habit?.name ?? from?.name ?? "",
    description: habit?.description ?? "",
    icon: habit?.icon ?? from?.icon ?? "habits",
    color: habit?.color ?? null,
    areaId: habit?.areaId ?? null,
    measure: habit?.measure ?? from?.measure ?? ("binary" as Measure),
    target: habit ? targetOn(habit, today) : from?.target ?? 1,
    targetFrom: today,
    unit: habit?.unit ?? from?.unit ?? "",
    schedule: habit?.schedule ?? from?.schedule ?? ({ kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } } as HabitSchedule),
    startDate: habit?.startDate ?? today,
    endDate: habit?.endDate ?? "",
    periodId: habit?.periodId ?? "",
    planned: habit ? habit.status === "planned" : false,
    priority: habit?.priority ?? false,
    timeOfDay: habit?.timeOfDay ?? from?.timeOfDay ?? ("anytime" as TimeOfDay),
    preferredAt: habit?.preferredAt ?? null,
    place: habit?.place ?? "",
    triggers: (habit?.triggers ?? []).join("\n"),
    after: habit?.after ?? "",
    why: habit?.why ?? from?.why ?? "",
    benefit: habit?.benefit ?? "",
    identity: habit?.identity ?? "",
    obstacles: habit?.obstacles ?? [],
    notes: habit?.notes ?? "",
    reminder: habit?.reminder?.at ?? null,
    showStreak: habit?.showStreak ?? true,
  }));
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const hasRecords = !!habit; // the measure of an existing habit is kept (its records would lose meaning)

  const save = async () => {
    setError("");
    try {
      const input: HabitInput & { id?: string } = {
        id: habit?.id, name: d.name, description: d.description, icon: d.icon, color: d.color, areaId: d.areaId,
        measure: d.measure, unit: d.measure === "binary" ? "" : d.unit || (d.measure === "duration" ? "دقيقة" : ""),
        target: d.measure === "binary" ? undefined : d.target, targetFrom: d.targetFrom,
        schedule: d.schedule, startDate: d.startDate, endDate: d.endDate || null, periodId: d.periodId || null,
        priority: d.priority, timeOfDay: d.timeOfDay, preferredAt: d.preferredAt, place: d.place,
        triggers: d.triggers.split("\n").map((t) => t.trim()).filter(Boolean), after: d.after || null,
        why: d.why, benefit: d.benefit, identity: d.identity, obstacles: d.obstacles.filter((o) => o.text.trim()), notes: d.notes,
        reminder: d.reminder === null ? null : { at: d.reminder }, showStreak: d.showStreak,
        ...(habit ? {} : { status: d.planned ? "planned" : undefined }),
      };
      const saved = await service.saveHabit(input);
      onSaved?.(saved.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const rule = d.schedule.kind === "rule" ? d.schedule.rule : null;
  const weekdays = [WEEK_START, ...[1, 2, 3, 4, 5, 6].map((i) => (WEEK_START + i) % 7)];
  const scheduleMode = d.schedule.kind === "quota" ? `quota-${d.schedule.per}` : rule!.freq === "weekly" ? "weekdays" : rule!.interval > 1 ? "everyN" : "daily";

  return (
    <Dialog open wide onClose={onClose} title={habit ? "تعديل العادة" : "عادة جديدة"} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save} disabled={!d.name.trim()}>حفظ</Button></>}>
      <Field label="اسم العادة"><Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="أذكار الصباح، المطالعة، تعلم الفرنسية…" /></Field>

      <Group label="الأيقونة">
        <div className="flex flex-wrap gap-1">
          {ICONS.map((i) => <button key={i} type="button" aria-pressed={d.icon === i} aria-label={i} onClick={() => set({ icon: i })} className={cn("grid size-8 place-items-center rounded-lg", d.icon === i ? "bg-accent text-on-accent" : "bg-surface-2 text-muted hover:text-ink")}><Icon name={i} className="size-4" /></button>)}
        </div>
      </Group>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="مجال الحياة">
          <Select value={d.areaId ?? ""} onChange={(e) => set({ areaId: e.target.value || null })}><option value="">بدون</option><AreaOptions value={d.areaId} /></Select>
        </Field>
        <Field label="اللون">
          <Select value={d.color ?? ""} onChange={(e) => set({ color: e.target.value || null })}>
            <option value="">لون المجال</option>
            {Object.entries(AREA_COLORS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}
          </Select>
        </Field>
      </div>

      <Group label="طريقة المتابعة" hint={hasRecords ? "لا تتغير طريقة المتابعة بعد الإنشاء حفاظاً على معنى السجلات السابقة." : undefined}>
        <ChoiceChips value={d.measure} onChange={(measure: Measure) => !hasRecords && set({ measure, target: measure === "binary" ? 1 : measure === "duration" ? 20 : 5, unit: measure === "duration" ? "دقيقة" : d.unit })} items={(["binary", "quantity", "duration"] as Measure[]).map((m) => ({ value: m, label: MEASURE_LABEL[m] }))} />
      </Group>
      {d.measure !== "binary" && (
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label={d.measure === "duration" ? "المدة المطلوبة (دقائق)" : "المعيار"}><Input type="number" min={1} value={d.target} onChange={(e) => set({ target: Math.max(0, Number(e.target.value) || 0) })} /></Field>
          {d.measure === "quantity" && <Field label="الوحدة"><Input value={d.unit} onChange={(e) => set({ unit: e.target.value })} placeholder="صفحات، أكواب، مرات…" /></Field>}
          {habit && d.target !== targetOn(habit, today) && <Field label="يُطبق المعيار الجديد من"><Input type="date" value={d.targetFrom} onChange={(e) => set({ targetFrom: e.target.value || today })} /></Field>}
        </div>
      )}
      {habit && d.measure !== "binary" && d.target !== targetOn(habit, today) && <p className="text-[11px] text-muted">النتائج قبل هذا التاريخ تبقى محسوبة بالمعيار السابق.</p>}

      <Group label="التكرار" hint={d.schedule.kind === "quota" ? "مرنة: تمارسها في أي يوم؛ لا يُعد اليوم فائتاً ما دام العدد ممكناً قبل نهاية الفترة." : undefined}>
        <select
          aria-label="نوع التكرار"
          value={scheduleMode}
          onChange={(e) => {
            const v = e.target.value;
            set({ schedule: v === "daily" ? { kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } } : v === "weekdays" ? { kind: "rule", rule: { ...NO_REPEAT, freq: "weekly", days: [new Date().getDay()] } } : v === "everyN" ? { kind: "rule", rule: { ...NO_REPEAT, freq: "daily", interval: 2 } } : { kind: "quota", times: 3, per: v === "quota-month" ? "month" : "week" } });
          }}
          className="h-11 w-full rounded-xl border border-line bg-panel px-3 text-sm"
        >
          <option value="daily">يومياً</option>
          <option value="weekdays">أيام محددة من الأسبوع</option>
          <option value="everyN">كل عدد من الأيام</option>
          <option value="quota-week">عدد مرات في الأسبوع (أي يوم)</option>
          <option value="quota-month">عدد مرات في الشهر (أي يوم)</option>
        </select>
        {scheduleMode === "weekdays" && rule && (
          <div className="flex flex-wrap gap-1">
            {weekdays.map((wd) => {
              const on = rule.days.includes(wd);
              return <button key={wd} type="button" aria-pressed={on} onClick={() => set({ schedule: { kind: "rule", rule: { ...rule, days: on ? rule.days.filter((x) => x !== wd) : [...rule.days, wd] } } })} className={cn("rounded-lg px-2.5 py-1 text-xs", on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>{WEEKDAY_NAMES[wd]}</button>;
            })}
          </div>
        )}
        {scheduleMode === "everyN" && rule && <label className="flex items-center gap-2 text-sm">كل <Input type="number" min={2} max={30} value={rule.interval} onChange={(e) => set({ schedule: { kind: "rule", rule: { ...rule, interval: Math.max(2, Number(e.target.value) || 2) } } })} className="h-8 w-16" aria-label="كل كم يوماً" /> أيام</label>}
        {d.schedule.kind === "quota" && <label className="flex items-center gap-2 text-sm"><Input type="number" min={1} max={d.schedule.per === "week" ? 7 : 31} value={d.schedule.times} onChange={(e) => set({ schedule: { ...(d.schedule as { kind: "quota"; per: "week" | "month"; times: number }), times: Math.max(1, Number(e.target.value) || 1) } })} className="h-8 w-16" aria-label="عدد المرات" /> مرات في {d.schedule.per === "week" ? "الأسبوع" : "الشهر"}</label>}
      </Group>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="تاريخ البداية"><Input type="date" value={d.startDate} onChange={(e) => e.target.value && set({ startDate: e.target.value })} /></Field>
        <Field label="وقت الممارسة"><Select value={d.timeOfDay} onChange={(e) => set({ timeOfDay: e.target.value as TimeOfDay })}>{(Object.keys(TIME_OF_DAY_LABEL) as TimeOfDay[]).map((t) => <option key={t} value={t}>{TIME_OF_DAY_LABEL[t]}</option>)}</Select></Field>
      </div>
      {!habit && <SwitchField checked={d.planned} onChange={(planned) => set({ planned })} label="مخطط لها (لا تبدأ متابعتها بعد)" />}

      <button type="button" onClick={() => setMore(!more)} className="flex items-center gap-2 text-sm text-accent">
        <Icon name={more ? "arrow-up" : "arrow-down"} className="size-4" />{more ? "إخفاء الخيارات المتقدمة" : "خيارات متقدمة: السبب، المحفزات، الربط بعادة، الموسم، العقبات، التذكير…"}
      </button>

      {more && (
        <div className="space-y-4">
          <Field label="وصف مختصر"><Input value={d.description} onChange={(e) => set({ description: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="لماذا أبني هذه العادة؟"><Textarea rows={2} value={d.why} onChange={(e) => set({ why: e.target.value })} /></Field>
            <Field label="الفائدة المرجوة"><Textarea rows={2} value={d.benefit} onChange={(e) => set({ benefit: e.target.value })} /></Field>
            <Field label="الهوية أو القيمة التي تعبّر عنها"><Textarea rows={2} value={d.identity} onChange={(e) => set({ identity: e.target.value })} placeholder="أنا شخص يتعلم كل يوم" /></Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="الوقت المفضل"><Input type="time" value={d.preferredAt === null ? "" : hhmm(d.preferredAt)} onChange={(e) => set({ preferredAt: minutesOf(e.target.value) })} /></Field>
            <Field label="المكان"><Input value={d.place} onChange={(e) => set({ place: e.target.value })} /></Field>
            <Field label="بعد عادة (تكديس العادات)">
              <Select value={d.after} onChange={(e) => set({ after: e.target.value })}>
                <option value="">لا شيء</option>
                {habits.filter((x) => x.id !== habit?.id && !stackCycle(habits, habit?.id ?? "__new__", x.id)).map((x) => <option key={x.id} value={x.id}>بعد: {x.name}</option>)}
              </Select>
            </Field>
          </div>
          <Field label="المحفزات (سطر لكل محفز)"><Textarea rows={2} value={d.triggers} onChange={(e) => set({ triggers: e.target.value })} placeholder={"بعد صلاة الفجر\nعند الجلوس إلى المكتب"} /></Field>
          <Field label="فترة تخطيطية (عادة موسمية)">
            <Select value={d.periodId} onChange={(e) => { const p = periods?.find((x) => x.id === e.target.value); set(p ? { periodId: p.id, startDate: p.start, endDate: p.end } : { periodId: "", endDate: "" }); }}>
              <option value="">ليست مرتبطة بفترة</option>
              {(periods ?? []).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
          </Field>
          <Field label="تاريخ النهاية (اختياري)"><Input type="date" value={d.endDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
          <Group label="العقبات المحتملة وخطة التعامل معها">
            <div className="space-y-2">
              {d.obstacles.map((o, i) => (
                <div key={o.id} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Input aria-label="العقبة" value={o.text} placeholder="العقبة" onChange={(e) => set({ obstacles: d.obstacles.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} />
                  <Button variant="ghost" size="icon" aria-label="حذف العقبة" className="sm:order-last" onClick={() => set({ obstacles: d.obstacles.filter((_, j) => j !== i) })}><Icon name="close" className="size-4" /></Button>
                  <Input aria-label="الخطة" value={o.plan} placeholder="إن حدث ذلك سأفعل…" onChange={(e) => set({ obstacles: d.obstacles.map((x, j) => (j === i ? { ...x, plan: e.target.value } : x)) })} />
                </div>
              ))}
              <Button size="sm" variant="subtle" onClick={() => set({ obstacles: [...d.obstacles, { id: crypto.randomUUID(), text: "", plan: "" }] })}><Icon name="plus" className="size-3.5" />عقبة</Button>
            </div>
          </Group>
          <div className="grid gap-3 sm:grid-cols-2">
            <Group label="تذكير بالممارسة">
              <SwitchField checked={d.reminder !== null} onChange={(v) => set({ reminder: v ? d.preferredAt ?? 8 * 60 : null })} label="تذكير يومي في وقت محدد" />
              {d.reminder !== null && <Input type="time" aria-label="وقت التذكير" value={hhmm(d.reminder)} onChange={(e) => set({ reminder: minutesOf(e.target.value) ?? d.reminder })} />}
            </Group>
            <div className="space-y-2 pt-5">
              <SwitchField checked={d.priority} onChange={(priority) => set({ priority })} label="عادة ذات أولوية" />
              <SwitchField checked={d.showStreak} onChange={(showStreak) => set({ showStreak })} label="إظهار سلسلة الاستمرار" />
            </div>
          </div>
          <Field label="ملاحظات"><Textarea rows={2} value={d.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
