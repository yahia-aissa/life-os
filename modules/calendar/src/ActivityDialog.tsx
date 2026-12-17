import { addDays, formatTime, localDate, WEEKDAY_NAMES } from "@life-os/kernel";
import { AppLink, AreaOptions, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Button, ChoiceChips, cn, Dialog, EntityPicker, Field, Icon, Input, Select, SwitchField, Textarea, type PickableItem } from "@life-os/ui";
import { useState } from "react";
import { useCalendarService, useSettings } from "./hooks";
import { DAY, findConflicts, freeSlots, hm, parseTime, toTimeInput } from "./schedule";
import type { Scope } from "./service";
import { BLOCK_STATUS_LABEL, CATEGORIES, EVENT_ENTITY, FLEX_LABEL, NO_REPEAT, type BlockStatus, type CalendarEvent, type Category, type Flex, type Occurrence, type Recurrence, type Ref } from "./types";
import { Group } from "./ui";

export interface ActivityDraft {
  title: string;
  date: string;
  start: number | null;
  end: number | null;
  kind: CalendarEvent["kind"];
  category: Category;
  flex: Flex;
  ref: Ref | null;
  refTitle?: string;
  areaId: string | null;
  rule: Recurrence;
  buffer: number;
  allowOverlap: boolean;
  notes: string;
}

export function newDraft(date: string, start: number | null, kind: CalendarEvent["kind"] = "event", extra: Partial<ActivityDraft> = {}): ActivityDraft {
  return {
    title: "", date, start, end: start === null ? null : start + 60, kind,
    category: kind === "event" ? "appointment" : "focus", flex: kind === "event" ? "fixed" : "flexible",
    ref: null, areaId: null, rule: NO_REPEAT, buffer: 0, allowOverlap: false, notes: "", ...extra,
  };
}

/** Anything a module registers as an entity can be linked, except pages and calendar items themselves. */
const NOT_LINKABLE = ["page", EVENT_ENTITY, "schedule-template"];

/**
 * Create or edit an event / time block. A repeating one asks how far an edit
 * reaches. Conflicts are shown with ways out; nothing is changed without the
 * person choosing it.
 */
export function ActivityDialog({ occurrence, draft: initial, onClose }: { occurrence?: Occurrence; draft?: ActivityDraft; onClose: () => void }) {
  const service = useCalendarService();
  const kernel = useKernel();
  const settings = useSettings();
  const e = occurrence?.event;
  const [d, setD] = useState<ActivityDraft>(() =>
    occurrence && e
      ? { title: occurrence.title, date: occurrence.date, start: occurrence.start, end: occurrence.end, kind: e.kind, category: e.category, flex: e.flex, ref: e.ref, areaId: e.areaId, rule: e.rule, buffer: e.buffer, allowOverlap: e.allowOverlap, notes: e.notes }
      : initial ?? newDraft(localDate(), 540),
  );
  const [more, setMore] = useState(!!occurrence && (e!.rule.freq !== "none" || !!e!.notes));
  const [picking, setPicking] = useState(false);
  const [askScope, setAskScope] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [habitLogged, setHabitLogged] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<ActivityDraft>) => setD((x) => ({ ...x, ...p }));
  const repeating = !!e && e.rule.freq !== "none";
  const continued = occurrence?.continued;

  const refInfo = useLiveQuery(async () => (d.ref ? kernel.entities.resolve(d.ref) : undefined), [kernel, d.ref?.type, d.ref?.id]);
  const around = useLiveQuery(async () => (await service.load(addDays(d.date, -1), addDays(d.date, 1))).occ, [service, d.date]);
  // the task's due date comes from the tasks module (its owner), through its public tool
  const due = useLiveQuery(async () => {
    if (d.ref?.type !== "task") return null;
    const list = await kernel.runTool<{ id: string; dueDate: string | null }[]>("planning_list_tasks", { view: "all" }).catch(() => []);
    return list.find((t) => t.id === d.ref!.id)?.dueDate ?? null;
  }, [kernel, d.ref?.type, d.ref?.id]) ?? null;
  const ownKey = occurrence ? occurrence.key.replace(/:next$/, "") : undefined;
  const conflicts = around && d.start !== null && d.end !== null
    ? findConflicts(around, { key: ownKey, date: d.date, start: d.start, end: d.end <= d.start ? d.end + DAY : d.end, flex: d.flex, allowOverlap: d.allowOverlap, buffer: d.buffer }, {
      buffer: settings.bufferMinutes,
      capacity: settings.overloadAlerts ? settings.capacity[new Date(`${d.date}T12:00:00`).getDay()] : undefined,
      dueDate: due,
      sleep: settings.sleep,
    })
    : [];
  const len = d.start !== null && d.end !== null ? (d.end <= d.start ? d.end + DAY : d.end) - d.start : 60;
  const slots = around && d.start !== null ? freeSlots(around.filter((o) => !ownKey || !o.key.startsWith(ownKey)), d.date, settings.dayStart, settings.dayEnd, len).slice(0, 4) : [];

  const write = async (scope: Scope) => {
    setError("");
    try {
      const payload = { title: d.title || refInfo?.title || "", date: d.date, start: d.start, end: d.end, kind: d.kind, category: d.category, flex: d.flex, ref: d.ref, areaId: d.areaId, rule: d.rule, buffer: d.buffer, allowOverlap: d.allowOverlap, notes: d.notes };
      if (!e) await service.save(payload);
      else await service.editOccurrence({ eventId: e.id, origin: occurrence!.origin }, { ...payload, ...(scope === "this" ? { rule: undefined } : {}) }, scope);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  const save = () => (repeating ? setAskScope(true) : void write("all"));
  const setStatus = async (status: BlockStatus) => {
    if (!occurrence) return;
    await service.setStatus({ ...occurrence, eventId: occurrence.event.id }, status, status === "done" || status === "partial" ? (d.ref ? [d.ref] : []) : undefined);
    onClose();
  };
  const startTimer = async () => {
    try {
      await service.startTimer({ title: d.title || refInfo?.title || "نشاط", ref: d.ref, areaId: d.areaId, category: d.category, blockKey: occurrence?.key ?? null });
    } catch {
      await service.startTimer({ title: d.title || refInfo?.title || "نشاط", ref: d.ref, areaId: d.areaId, category: d.category, blockKey: occurrence?.key ?? null }, { stopOthers: window.confirm("مؤقت آخر يعمل. إيقافه وبدء هذا؟") });
    }
    onClose();
  };

  const weekdays = [settings.weekStart, ...[1, 2, 3, 4, 5, 6].map((i) => (settings.weekStart + i) % 7)];

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={e ? (d.kind === "block" ? "وقت مخصص" : "موعد") : d.kind === "block" ? "تخصيص وقت" : "موعد جديد"}
      footer={
        askScope ? (
          <div className="flex w-full flex-wrap items-center justify-end gap-2" role="group" aria-label="نطاق التعديل">
            <span className="me-auto text-sm text-muted">نشاط متكرر — طبّق التعديل على:</span>
            <Button variant="subtle" onClick={() => write("this")}>هذه المرة فقط</Button>
            <Button variant="subtle" onClick={() => write("following")}>هذه والقادمة</Button>
            <Button onClick={() => write("all")}>كل السلسلة</Button>
          </div>
        ) : (
          <>
            {e && (confirmDelete ? (
              <span className="me-auto flex flex-wrap gap-2">
                {repeating && <Button variant="subtle" onClick={async () => { await service.cancelOccurrence({ eventId: e.id, origin: occurrence!.origin }); onClose(); }}>إلغاء هذه المرة فقط</Button>}
                <Button variant="danger" onClick={async () => { await service.remove(e.id); onClose(); }}>{repeating ? "حذف السلسلة كلها" : "تأكيد الحذف"}</Button>
              </span>
            ) : (
              <Button variant="ghost" className="me-auto text-danger" onClick={() => setConfirmDelete(true)}><Icon name="trash" className="size-4" />حذف…</Button>
            ))}
            <Button variant="ghost" onClick={onClose}>إلغاء</Button>
            <Button onClick={save} disabled={continued}>حفظ</Button>
          </>
        )
      }
    >
      {continued && <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">هذا الجزء امتداد لنشاط بدأ في اليوم السابق؛ عدّله من يومه الأول.</p>}

      <ChoiceChips value={d.kind} onChange={(kind) => set({ kind, flex: kind === "event" ? "fixed" : d.flex === "fixed" ? "flexible" : d.flex, category: kind === "event" ? "appointment" : d.category === "appointment" ? "focus" : d.category })} items={[{ value: "event", label: "موعد / حدث" }, { value: "block", label: "وقت مخصص لنشاط" }]} />

      <Field label="العنوان">
        <Input autoFocus value={d.title} onChange={(x) => set({ title: x.target.value })} placeholder={d.ref ? refInfo?.title : d.kind === "block" ? "العمل على…" : "اجتماع، موعد…"} />
      </Field>

      <Group label="مرتبط بـ" hint="الربط يشير إلى العنصر الأصلي دون نسخه. انتهاء الوقت لا يعني إنجاز المهمة.">
        {d.ref ? (
          <span className="inline-flex items-center gap-2 rounded-xl bg-accent/10 px-3 py-1.5 text-sm text-accent">
            <Icon name={refInfo?.icon ?? "link"} className="size-4" />{refInfo?.title ?? "عنصر غير متاح"}
            <button type="button" aria-label="إزالة الربط" onClick={() => set({ ref: null })}><Icon name="close" className="size-3.5" /></button>
          </span>
        ) : (
          <Button variant="subtle" size="sm" onClick={() => setPicking(true)}><Icon name="link" className="size-3.5" />مهمة، مشروع، هدف، عادة، مجال…</Button>
        )}
      </Group>

      <div className="grid gap-3 sm:grid-cols-[1.2fr_1fr_1fr]">
        <Field label="التاريخ"><Input type="date" value={d.date} onChange={(x) => x.target.value && set({ date: x.target.value })} disabled={continued} /></Field>
        {d.start !== null && (
          <>
            <Field label="من"><Input type="time" value={toTimeInput(d.start)} onChange={(x) => { const v = parseTime(x.target.value); if (v !== null) set({ start: v, end: v + len }); }} /></Field>
            <Field label={d.end !== null && d.end <= d.start ? "إلى (اليوم التالي)" : d.end !== null && d.end > DAY ? "إلى (اليوم التالي)" : "إلى"}>
              <Input type="time" value={toTimeInput(d.end ?? d.start + 60)} onChange={(x) => { const v = parseTime(x.target.value); if (v !== null) set({ end: v <= d.start! ? v + DAY : v }); }} />
            </Field>
          </>
        )}
      </div>
      {d.kind === "event" && <SwitchField checked={d.start === null} onChange={(v) => set(v ? { start: null, end: null } : { start: 540, end: 600 })} label="طوال اليوم" />}

      {conflicts.length > 0 && (
        <div role="alert" className="space-y-2 rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm">
          <ul className="space-y-1">{conflicts.map((c, i) => <li key={i} className="flex gap-2"><Icon name="clock" className="mt-0.5 size-3.5 shrink-0 text-warn" />{c.message}</li>)}</ul>
          <div className="flex flex-wrap gap-1.5">
            {conflicts.some((c) => c.kind === "overlap" || c.kind === "fixed") && <Button size="sm" variant="subtle" onClick={() => set({ allowOverlap: true })}>إبقاء التداخل (مقصود)</Button>}
            {conflicts.find((c) => c.with && c.with.date === d.date && c.with.start! > d.start!) && (
              <Button size="sm" variant="subtle" onClick={() => { const w = conflicts.find((c) => c.with && c.with.date === d.date && c.with.start! > d.start!)!.with!; set({ end: w.start! - (settings.bufferMinutes || 0) }); }}>تقصير المدة</Button>
            )}
            {slots.map((s) => <Button key={s.start} size="sm" variant="ghost" onClick={() => set({ start: s.start, end: s.start + len })}>{formatTime(s.start)} متاح</Button>)}
          </div>
          <p className="text-[11px] text-muted">لن يُعدَّل أي موعد آخر تلقائياً.</p>
        </div>
      )}

      <button type="button" onClick={() => setMore(!more)} className="flex items-center gap-2 text-sm text-accent">
        <Icon name={more ? "arrow-up" : "arrow-down"} className="size-4" />{more ? "إخفاء الخيارات" : "خيارات: النوع، المرونة، المجال، التكرار، الوقت الانتقالي…"}
      </button>

      {more && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="نوع النشاط">
              <Select value={d.category} onChange={(x) => set({ category: x.target.value as Category })}>
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
              </Select>
            </Field>
            <Field label="مجال الحياة (للّون والتصفية)">
              <Select value={d.areaId ?? ""} onChange={(x) => set({ areaId: x.target.value || null })}>
                <option value="">بدون</option>
                <AreaOptions value={d.areaId} />
              </Select>
            </Field>
          </div>
          <Group label="المرونة" hint="الثابت لا يُنقل تلقائياً أبداً. المرن يمكن نقله. المفتوح وقت متاح بلا نشاط محدد.">
            <ChoiceChips value={d.flex} onChange={(flex) => set({ flex })} items={(["fixed", "flexible", "open"] as Flex[]).map((f) => ({ value: f, label: FLEX_LABEL[f] }))} />
          </Group>
          <RecurrenceEditor rule={d.rule} date={d.date} weekdays={weekdays} onChange={(rule) => set({ rule })} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="وقت انتقالي بعده (دقائق)"><Input type="number" min={0} max={120} value={d.buffer} onChange={(x) => set({ buffer: Math.max(0, Number(x.target.value) || 0) })} /></Field>
            <div className="pt-6"><SwitchField checked={d.allowOverlap} onChange={(allowOverlap) => set({ allowOverlap })} label="يمكن أن يتزامن مع غيره" /></div>
          </div>
          <Field label="ملاحظات"><Textarea rows={2} value={d.notes} onChange={(x) => set({ notes: x.target.value })} /></Field>
        </div>
      )}

      {occurrence && d.kind === "block" && !continued && (
        <Group label="كيف سار هذا الوقت؟" hint="الحالة لهذه المرة فقط. لا تُكمل المهمة المرتبطة تلقائياً.">
          <div className="flex flex-wrap gap-1.5">
            {(["done", "partial", "skipped"] as BlockStatus[]).map((s) => (
              <Button key={s} size="sm" variant={occurrence.status === s ? "primary" : "subtle"} onClick={() => setStatus(s)}>{BLOCK_STATUS_LABEL[s]}</Button>
            ))}
            {occurrence.status !== "planned" && <Button size="sm" variant="ghost" onClick={() => setStatus("planned")}>إعادة إلى «مخطط»</Button>}
            {d.ref?.type === "habit" && refInfo && (
              <Button size="sm" variant="ghost" onClick={async () => { await kernel.runTool("habits_log", { habitId: d.ref!.id, date: occurrence.date, status: "done" }); setHabitLogged(true); }} disabled={habitLogged}>
                <Icon name="check" className="size-3.5" />{habitLogged ? "سُجّلت الممارسة" : "تسجيل ممارسة العادة"}
              </Button>
            )}
            {d.ref?.type === "routine" && refInfo && (
              <AppLink to={`/habits?tab=routines&routine=${d.ref.id}`} className="inline-flex h-8 items-center gap-1 rounded-xl px-3 text-xs text-accent hover:bg-surface-2"><Icon name="play" className="size-3.5" />فتح الروتين وبدء جلسته</AppLink>
            )}
            {d.ref?.type === "task" && refInfo && !refInfo.done && (
              <Button size="sm" variant="ghost" onClick={async () => { await kernel.runTool("planning_set_done", { taskId: d.ref!.id, done: true }); }}><Icon name="check" className="size-3.5" />تحديد المهمة منجزة</Button>
            )}
          </div>
        </Group>
      )}

      {occurrence && !continued && (
        <div className="flex flex-wrap gap-2 border-t border-line pt-3">
          <Button size="sm" variant="subtle" onClick={startTimer}><Icon name="clock" className="size-3.5" />بدء المؤقت</Button>
          {occurrence.status !== "done" && (
            <Button size="sm" variant="ghost" onClick={async () => { await service.reschedule(occurrence, addDays(occurrence.date, 1), occurrence.start, occurrence.end); onClose(); }}>نقل إلى الغد</Button>
          )}
          {occurrence.start !== null && <span className="ms-auto self-center text-[11px] text-faint">{hm((occurrence.end ?? occurrence.start) - occurrence.start)}</span>}
        </div>
      )}

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {picking && (
        <EntityPicker
          title="ربط بعنصر"
          onClose={() => setPicking(false)}
          search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => !NOT_LINKABLE.includes(x.type))}
          onPick={(item) => set({ ref: { type: item.type, id: item.id }, ...(!d.title.trim() ? { title: item.title } : {}), ...(d.kind === "block" ? { category: ({ task: "task", project: "project", habit: "habit", routine: "routine", "learning-resource": "learning", skill: "learning" } as Record<string, Category>)[item.type] ?? d.category } : {}) })}
        />
      )}
    </Dialog>
  );
}

export function RecurrenceEditor({ rule, date, weekdays, onChange }: { rule: Recurrence; date: string; weekdays: number[]; onChange: (r: Recurrence) => void }) {
  const set = (p: Partial<Recurrence>) => onChange({ ...rule, ...p });
  const endMode = rule.count ? "count" : rule.until ? "until" : "never";
  const unit = { daily: "يوم", weekly: "أسبوع", monthly: "شهر", yearly: "سنة", none: "" }[rule.freq];
  return (
    <Group label="التكرار">
      <ChoiceChips
        value={rule.freq}
        onChange={(freq) => set({ freq, days: freq === "weekly" && !rule.days.length ? [new Date(`${date}T12:00:00`).getDay()] : rule.days })}
        items={[{ value: "none", label: "مرة واحدة" }, { value: "daily", label: "يومي" }, { value: "weekly", label: "أسبوعي" }, { value: "monthly", label: "شهري" }, { value: "yearly", label: "سنوي" }]}
      />
      {rule.freq !== "none" && (
        <div className="mt-2 space-y-2 rounded-xl bg-surface-2 p-3">
          <label className="flex items-center gap-2 text-sm">كل
            <Input type="number" min={1} max={52} value={rule.interval} onChange={(x) => set({ interval: Math.max(1, Number(x.target.value) || 1) })} className="h-8 w-16" aria-label="كل كم" />
            {unit}
          </label>
          {rule.freq === "weekly" && (
            <div className="flex flex-wrap gap-1" role="group" aria-label="أيام التكرار">
              {weekdays.map((day) => {
                const on = rule.days.includes(day);
                return <button key={day} type="button" aria-pressed={on} onClick={() => set({ days: on ? rule.days.filter((x) => x !== day) : [...rule.days, day] })} className={cn("rounded-lg px-2.5 py-1 text-xs", on ? "bg-accent text-on-accent" : "bg-surface text-muted")}>{WEEKDAY_NAMES[day]}</button>;
              })}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>ينتهي:</span>
            <select aria-label="نهاية التكرار" value={endMode} onChange={(x) => set(x.target.value === "never" ? { until: null, count: null } : x.target.value === "until" ? { until: addDays(date, 30), count: null } : { count: 10, until: null })} className="rounded-lg border border-line bg-panel px-2 py-1 text-xs">
              <option value="never">أبداً</option>
              <option value="until">في تاريخ</option>
              <option value="count">بعد عدد مرات</option>
            </select>
            {endMode === "until" && <Input type="date" value={rule.until ?? ""} onChange={(x) => set({ until: x.target.value || null })} className="h-8 w-40" aria-label="تاريخ الانتهاء" />}
            {endMode === "count" && <Input type="number" min={1} value={rule.count ?? 1} onChange={(x) => set({ count: Math.max(1, Number(x.target.value) || 1) })} className="h-8 w-20" aria-label="عدد المرات" />}
          </div>
        </div>
      )}
    </Group>
  );
}
