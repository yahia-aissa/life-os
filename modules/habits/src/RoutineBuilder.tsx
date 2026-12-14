import { AREA_COLORS, localDate, uuidv7 } from "@life-os/kernel";
import { AreaOptions, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Button, Card, CardHeader, ChoiceChips, cn, Dialog, EntityPicker, Field, Icon, Input, Select, SwitchField, Textarea, type PickableItem, useSortable } from "@life-os/ui";
import { useMemo, useState } from "react";
import { useRoutinesData } from "./hooks";
import type { LibraryRoutine } from "./library";
import { DAILY, groupSteps, moveItem, normalizeStep, totalMinutes, type FullRoutine } from "./routine";
import { fmtMin, fromHHMM, KIND_SUGGESTIONS, RoutineIcon, ROUTINE_ICONS, ScheduleEditor, StepGlyph, toHHMM, usePeriods } from "./routineUi";
import { FLOW_LABEL, STEP_KIND_LABEL, TIME_OF_DAY_LABEL, type RoutineFlow, type RoutineSchedule, type RoutineStep, type RoutineTemplate, type StepKind, type TimeOfDay } from "./types";
import { Group } from "./ui";

type Draft = RoutineStep & { id: string };
/** "Linked item" steps accept any entity a module registers (habits and tasks have their own step kinds). */
const NOT_ITEMS = ["habit", "task", "page", "routine", "event", "schedule-template"];

/** Where a new routine starts from: empty, one of the person's templates, or a built-in example. */
export type BuilderSource = { template: Pick<RoutineTemplate, "name" | "description" | "kind" | "timeOfDay" | "flow" | "steps"> } | { library: LibraryRoutine } | null;

/**
 * The routine builder: settings (basic first, advanced on demand) and the
 * steps — dragged or moved with buttons, linked to existing habits, tasks or
 * items by reference, previewed before saving.
 */
export function RoutineBuilder({ routine, source, onDone, onCancel }: { routine?: FullRoutine; source?: BuilderSource; onDone: (id: string) => void; onCancel: () => void }) {
  const { service, habitsService, data } = useRoutinesData();
  const kernel = useKernel();
  const periods = usePeriods();
  const base = source && "template" in source ? source.template : source && "library" in source ? source.library : null;
  const [d, setD] = useState(() => ({
    name: routine?.name ?? base?.name ?? "",
    kind: routine?.kind ?? base?.kind ?? "",
    description: routine?.description ?? base?.description ?? "",
    purpose: routine?.purpose ?? "",
    icon: routine?.icon ?? (base?.timeOfDay === "evening" ? "moon" : "sun"),
    color: routine?.color ?? null,
    areaId: routine?.areaId ?? null,
    timeOfDay: (routine?.timeOfDay ?? base?.timeOfDay ?? "morning") as TimeOfDay,
    preferredAt: routine?.preferredAt ?? null,
    schedule: (routine?.schedule ?? DAILY) as RoutineSchedule,
    startDate: routine?.startDate ?? localDate(),
    endDate: routine?.endDate ?? "",
    periodId: routine?.periodId ?? "",
    planned: routine?.status === "planned",
    flow: (routine?.flow ?? base?.flow ?? "sequential") as RoutineFlow,
    conditions: routine?.conditions ?? "",
    notes: routine?.notes ?? "",
    reminder: routine?.reminder?.at ?? null,
    favorite: routine?.favorite ?? false,
  }));
  const [steps, setSteps] = useState<Draft[]>(() =>
    routine ? routine.steps.map((s) => ({ ...s })) : (base?.steps ?? []).map((s) => normalizeStep({ ...s, id: uuidv7(), ref: null }) as Draft),
  );
  const [open, setOpen] = useState<string | null>(null);
  const [more, setMore] = useState(!!routine && !!(routine.purpose || routine.periodId || routine.conditions || routine.endDate));
  const [preview, setPreview] = useState(false);
  const [pick, setPick] = useState<{ kind: "habit" | "task" | "item"; stepId?: string } | null>(null);
  const [create, setCreate] = useState<Draft | null>(null);
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const upd = (id: string, p: Partial<Draft>) => setSteps((x) => x.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const sort = useSortable(steps.map((s) => s.id), (ids) => setSteps((x) => ids.map((id) => x.find((s) => s.id === id)!)), "steps");
  const ordered = sort.order.map((id) => steps.find((s) => s.id === id)).filter((s): s is Draft => !!s);

  const refs = useMemo(() => steps.filter((s) => s.ref).map((s) => s.ref!), [steps]);
  const names = useLiveQuery(async () => {
    const out = new Map<string, string>();
    await Promise.all(refs.map(async (r) => { const info = await kernel.entities.resolve(r); out.set(`${r.type}:${r.id}`, info?.title ?? "(لم يعد موجوداً)"); }));
    return out;
  }, [kernel, JSON.stringify(refs)]);

  const add = (kind: StepKind, extra: Partial<Draft> = {}) => {
    const s: Draft = { id: uuidv7(), title: kind === "break" ? "استراحة" : kind === "focus" ? "فترة تركيز" : "", minutes: kind === "focus" ? 25 : kind === "break" ? 5 : 5, kind, ref: null, optional: false, skippable: true, group: null, ...extra };
    setSteps((x) => [...x, s]);
    setOpen(s.id);
  };
  const onPick = (item: PickableItem) => {
    if (!pick) return;
    const kind: StepKind = item.type === "habit" ? "habit" : item.type === "task" ? "task" : "item";
    if (pick.stepId) upd(pick.stepId, { ref: { type: item.type, id: item.id }, kind, ...(steps.find((s) => s.id === pick.stepId)?.title ? {} : { title: item.title }) });
    else add(kind, { ref: { type: item.type, id: item.id }, title: item.title, minutes: kind === "task" ? 25 : 10 });
    setPick(null);
  };

  const save = async () => {
    setError("");
    try {
      const saved = await service.saveRoutine({
        id: routine?.id, name: d.name, kind: d.kind.trim(), description: d.description, purpose: d.purpose, icon: d.icon, color: d.color, areaId: d.areaId,
        timeOfDay: d.timeOfDay, preferredAt: d.preferredAt, schedule: d.schedule, startDate: d.startDate || null, endDate: d.endDate || null, periodId: d.periodId || null,
        flow: d.flow, conditions: d.conditions, notes: d.notes, reminder: d.reminder === null ? null : { at: d.reminder }, favorite: d.favorite,
        ...(routine ? {} : { status: d.planned ? "planned" : "active" }),
        steps: ordered.map((s) => ({ ...s })),
        ...(routine ? { variants: routine.variants } : {}),
      });
      onDone(saved.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const total = totalMinutes(ordered);
  const unlinked = ordered.filter((s) => (s.kind === "habit" || s.kind === "task") && !s.ref);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}><Icon name="chevron-start" className="size-4" />رجوع</Button>
        <h2 className="text-lg font-semibold">{routine ? `تعديل «${routine.name}»` : "مصمم الروتين"}</h2>
        <div className="ms-auto flex gap-2">
          <Button variant="subtle" size="sm" aria-pressed={preview} onClick={() => setPreview((p) => !p)}><Icon name="eye" className="size-4" />{preview ? "العودة للتصميم" : "معاينة"}</Button>
          <Button size="sm" onClick={save} disabled={!d.name.trim() || !ordered.length}><Icon name="check" className="size-4" />حفظ الروتين</Button>
        </div>
      </div>
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      {preview ? (
        <Card>
          <div className="mb-4 flex items-center gap-3">
            <RoutineIcon routine={{ icon: d.icon, color: d.color, areaId: d.areaId }} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold">{d.name || "روتين بلا اسم"}</p>
              <p className="text-xs text-muted">{[d.kind, FLOW_LABEL[d.flow], `${ordered.length} خطوات`, fmtMin(total), d.preferredAt != null ? `يبدأ ${toHHMM(d.preferredAt)}` : TIME_OF_DAY_LABEL[d.timeOfDay]].filter(Boolean).join(" · ")}</p>
            </div>
          </div>
          {d.purpose && <p className="mb-3 rounded-xl bg-surface-2 px-3 py-2 text-sm">{d.purpose}</p>}
          <StepsPreview steps={ordered} names={names} />
        </Card>
      ) : (
        <>
          <Card>
            <CardHeader title="الأساسيات" icon="edit" />
            <div className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="اسم الروتين"><Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="روتين الصباح، بداية العمل…" /></Field>
                <Field label="النوع (اختياري)">
                  <Input list="routine-kinds" value={d.kind} onChange={(e) => set({ kind: e.target.value })} placeholder="اكتب نوعاً أو اختر مثالاً" />
                  <datalist id="routine-kinds">{KIND_SUGGESTIONS.map((k) => <option key={k} value={k} />)}</datalist>
                </Field>
              </div>
              <Field label="الوصف"><Input value={d.description} onChange={(e) => set({ description: e.target.value })} placeholder="سطر يصف الروتين" /></Field>
              <Group label="الأيقونة">
                <div className="flex flex-wrap gap-1.5">
                  {ROUTINE_ICONS.map((i) => <button key={i} type="button" aria-pressed={d.icon === i} aria-label={`أيقونة ${i}`} onClick={() => set({ icon: i })} className={cn("grid size-8 place-items-center rounded-lg", d.icon === i ? "bg-accent text-on-accent" : "bg-surface-2 text-muted hover:text-ink")}><Icon name={i} className="size-4" /></button>)}
                </div>
              </Group>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="اللون"><Select value={d.color ?? ""} onChange={(e) => set({ color: e.target.value || null })}><option value="">لون المجال</option>{Object.entries(AREA_COLORS).map(([k, c]) => <option key={k} value={k}>{c.label}</option>)}</Select></Field>
                <Field label="مجال الحياة"><Select value={d.areaId ?? ""} onChange={(e) => set({ areaId: e.target.value || null })}><option value="">بدون</option><AreaOptions value={d.areaId} /></Select></Field>
                <Field label="وقت اليوم"><Select value={d.timeOfDay} onChange={(e) => set({ timeOfDay: e.target.value as TimeOfDay })}>{(Object.keys(TIME_OF_DAY_LABEL) as TimeOfDay[]).map((t) => <option key={t} value={t}>{TIME_OF_DAY_LABEL[t]}</option>)}</Select></Field>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Group label="التكرار"><ScheduleEditor value={d.schedule} onChange={(schedule) => set({ schedule })} /></Group>
                <div className="space-y-3">
                  <Field label="الوقت المفضل للبدء (اختياري)"><Input type="time" value={toHHMM(d.preferredAt)} onChange={(e) => set({ preferredAt: fromHHMM(e.target.value) })} /></Field>
                  <Group label="طريقة التنفيذ" hint={d.flow === "mixed" ? "حدد في كل خطوة «ثابتة في مكانها»؛ الباقي بأي ترتيب." : undefined}>
                    <ChoiceChips value={d.flow} onChange={(flow: RoutineFlow) => set({ flow })} items={(Object.keys(FLOW_LABEL) as RoutineFlow[]).map((f) => ({ value: f, label: FLOW_LABEL[f] }))} />
                  </Group>
                </div>
              </div>
              {!routine && <SwitchField checked={d.planned} onChange={(planned) => set({ planned })} label="مخطط له (لا يبدأ بعد)" />}
              <button type="button" className="flex items-center gap-1 text-xs font-semibold text-accent" aria-expanded={more} onClick={() => setMore((m) => !m)}>
                <Icon name={more ? "chevron-up" : "chevron-down"} className="size-3.5" />إعدادات متقدمة
              </button>
              {more && (
                <div className="space-y-3 border-s-2 border-line ps-3">
                  <Field label="الهدف من الروتين"><Textarea rows={2} value={d.purpose} onChange={(e) => set({ purpose: e.target.value })} placeholder="لماذا هذا الروتين؟ ماذا يخدم؟" /></Field>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="يبدأ من"><Input type="date" value={d.startDate ?? ""} onChange={(e) => set({ startDate: e.target.value })} /></Field>
                    <Field label="ينتهي في (اختياري)"><Input type="date" value={d.endDate} onChange={(e) => set({ endDate: e.target.value })} /></Field>
                    <Field label="الفترة التخطيطية (موسمي)">
                      <Select value={d.periodId} onChange={(e) => { const p = periods?.find((x) => x.id === e.target.value); set({ periodId: e.target.value, ...(p ? { startDate: p.start, endDate: p.end } : {}) }); }}>
                        <option value="">بدون</option>
                        {periods?.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                      </Select>
                    </Field>
                  </div>
                  <Field label="شروط البدء"><Input value={d.conditions} onChange={(e) => set({ conditions: e.target.value })} placeholder="بعد صلاة الفجر، عند الوصول للمكتب…" /></Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label="تذكير بالبدء (اختياري)"><Input type="time" value={toHHMM(d.reminder)} onChange={(e) => set({ reminder: fromHHMM(e.target.value) })} /></Field>
                    <div className="flex items-end pb-2"><SwitchField checked={d.favorite} onChange={(favorite) => set({ favorite })} label="مفضل" /></div>
                  </div>
                  <Field label="ملاحظات"><Textarea rows={2} value={d.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
                  <p className="text-[11px] text-muted">الربط بالأهداف والمشاريع يتم من صفحة الروتين بعد الحفظ، بالإشارة إليها دون نسخها.</p>
                </div>
              )}
            </div>
          </Card>

          <Card>
            <CardHeader title={`الخطوات · ${ordered.length} · ${fmtMin(total)}`} icon="list" />
            {unlinked.length > 0 && (
              <p className="mb-3 rounded-xl bg-warn/10 px-3 py-2 text-xs">
                {unlinked.length} {unlinked.length === 1 ? "خطوة تقترح" : "خطوات تقترح"} ربطاً بعادة أو مهمة. اربطها بعنصر موجود، أو أنشئ واحداً جديداً بموافقتك، أو اتركها نشاطاً مستقلاً.
              </p>
            )}
            {ordered.length === 0 && <p className="mb-3 text-sm text-muted">ابدأ بإضافة خطوة: عادة موجودة، مهمة، نشاط، أو فترة تركيز.</p>}
            <ol className="space-y-2">
              {ordered.map((s, i) => {
                const expanded = open === s.id;
                const linkName = s.ref ? names?.get(`${s.ref.type}:${s.ref.id}`) : null;
                const prevGroup = i > 0 ? ordered[i - 1]!.group : null;
                return (
                  <li key={s.id} {...sort.item(s.id)} className={cn("rounded-2xl border border-line bg-surface-2/40 transition-opacity", sort.draggingId === s.id && "opacity-50")}>
                    {s.group && s.group !== prevGroup && <p className="px-3 pt-2 text-[11px] font-semibold text-accent">{s.group}</p>}
                    <div className="flex items-center gap-2 p-2">
                      <span {...sort.handle(s.id, `اسحب الخطوة ${i + 1}`)} className="grid size-8 shrink-0 place-items-center rounded-lg text-faint hover:text-ink"><Icon name="grip" className="size-4" /></span>
                      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface text-muted"><StepGlyph kind={s.kind} icon={s.icon} /></span>
                      <div className="min-w-0 flex-1">
                        <Input value={s.title} onChange={(e) => upd(s.id, { title: e.target.value })} placeholder={STEP_KIND_LABEL[s.kind ?? "activity"]} aria-label={`اسم الخطوة ${i + 1}`} className="h-9" />
                        <p className="mt-0.5 truncate text-[11px] text-muted">
                          {STEP_KIND_LABEL[s.kind ?? "activity"]}{linkName ? ` · ${linkName}` : ""}{s.optional ? " · اختيارية" : ""}{s.fixed && d.flow === "mixed" ? " · ثابتة" : ""}
                        </p>
                      </div>
                      <Input type="number" min={0} max={600} value={s.minutes} onChange={(e) => upd(s.id, { minutes: Math.max(0, Number(e.target.value) || 0) })} aria-label={`مدة الخطوة ${i + 1} بالدقائق`} className="h-9 w-16 shrink-0 text-center" />
                      <span className="hidden text-xs text-muted sm:inline">د</span>
                      <div className="flex shrink-0">
                        <Button variant="ghost" size="icon" className="size-8" aria-label={`تحريك الخطوة ${i + 1} للأعلى`} disabled={i === 0} onClick={() => setSteps(moveItem(ordered, i, i - 1))}><Icon name="chevron-up" className="size-4" /></Button>
                        <Button variant="ghost" size="icon" className="size-8" aria-label={`تحريك الخطوة ${i + 1} للأسفل`} disabled={i === ordered.length - 1} onClick={() => setSteps(moveItem(ordered, i, i + 1))}><Icon name="chevron-down" className="size-4" /></Button>
                        <Button variant="ghost" size="icon" className="size-8" aria-label={`تفاصيل الخطوة ${i + 1}`} aria-expanded={expanded} onClick={() => setOpen(expanded ? null : s.id)}><Icon name="more" className="size-4" /></Button>
                      </div>
                    </div>
                    {(s.kind === "habit" || s.kind === "task") && !s.ref && (
                      <div className="flex flex-wrap items-center gap-2 px-3 pb-2 text-xs">
                        <Button size="sm" variant="subtle" onClick={() => setPick({ kind: s.kind as "habit" | "task", stepId: s.id })}><Icon name="link" className="size-3.5" />اربط ب{s.kind === "habit" ? "عادة" : "مهمة"} موجودة</Button>
                        <Button size="sm" variant="ghost" onClick={() => setCreate(s)}><Icon name="plus" className="size-3.5" />أنشئ {s.kind === "habit" ? "عادة" : "مهمة"} جديدة</Button>
                        <Button size="sm" variant="ghost" onClick={() => upd(s.id, { kind: "activity" })}>اتركها نشاطاً مستقلاً</Button>
                      </div>
                    )}
                    {expanded && (
                      <div className="space-y-3 border-t border-line/60 p-3">
                        <Field label="التعليمات أو الوصف"><Textarea rows={2} value={s.notes ?? ""} onChange={(e) => upd(s.id, { notes: e.target.value })} placeholder="ما الذي تفعله في هذه الخطوة؟" /></Field>
                        <div className="grid gap-3 sm:grid-cols-3">
                          <Field label="نوع الخطوة">
                            <Select value={s.kind} onChange={(e) => { const kind = e.target.value as StepKind; upd(s.id, { kind, ...(kind === "habit" || kind === "task" || kind === "item" ? {} : { ref: null }) }); }}>
                              {(Object.keys(STEP_KIND_LABEL) as StepKind[]).map((k) => <option key={k} value={k}>{STEP_KIND_LABEL[k]}</option>)}
                            </Select>
                          </Field>
                          <Field label="معيار الإكمال"><Input value={s.criterion ?? ""} onChange={(e) => upd(s.id, { criterion: e.target.value })} placeholder="10 صفحات، حتى أنهي الورد…" /></Field>
                          <Field label="مجموعة (اختياري)"><Input value={s.group ?? ""} onChange={(e) => upd(s.id, { group: e.target.value || null })} placeholder="الورد الصباحي" list="routine-groups" /></Field>
                        </div>
                        <datalist id="routine-groups">{[...new Set(ordered.map((x) => x.group).filter(Boolean))].map((g) => <option key={g!} value={g!} />)}</datalist>
                        <div className="flex flex-wrap gap-4">
                          <SwitchField checked={!!s.optional} onChange={(optional) => upd(s.id, { optional })} label="اختيارية" />
                          <SwitchField checked={s.skippable !== false} onChange={(skippable) => upd(s.id, { skippable })} label="قابلة للتخطي" />
                          {d.flow === "mixed" && <SwitchField checked={!!s.fixed} onChange={(fixed) => upd(s.id, { fixed })} label="ثابتة في مكانها" />}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {(s.kind === "habit" || s.kind === "task" || s.kind === "item") && <Button size="sm" variant="subtle" onClick={() => setPick({ kind: s.kind as "habit" | "task" | "item", stepId: s.id })}><Icon name="link" className="size-3.5" />{s.ref ? "تغيير العنصر المرتبط" : "ربط بعنصر"}</Button>}
                          <Button size="sm" variant="ghost" onClick={() => setSteps((x) => { const j = x.findIndex((y) => y.id === s.id); const copy = { ...s, id: uuidv7() }; return [...x.slice(0, j + 1), copy, ...x.slice(j + 1)]; })}><Icon name="copy" className="size-3.5" />نسخ الخطوة</Button>
                          <Button size="sm" variant="ghost" className="text-danger" onClick={() => setSteps((x) => x.filter((y) => y.id !== s.id))}><Icon name="trash" className="size-3.5" />حذف</Button>
                        </div>
                        {routine && <p className="text-[11px] text-muted">تعديل الخطوات لا يغيّر الجلسات السابقة؛ كل جلسة تحتفظ بنسخة من خطواتها.</p>}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="إضافة خطوة">
              <Button size="sm" variant="subtle" onClick={() => setPick({ kind: "habit" })} disabled={!data?.habits.length}><Icon name="habits" className="size-3.5" />عادة موجودة</Button>
              <Button size="sm" variant="subtle" onClick={() => setPick({ kind: "task" })}><Icon name="tasks" className="size-3.5" />مهمة موجودة</Button>
              <Button size="sm" variant="subtle" onClick={() => add("activity")}><Icon name="plus" className="size-3.5" />نشاط</Button>
              <Button size="sm" variant="ghost" onClick={() => add("guide")}><Icon name="book" className="size-3.5" />تعليمات</Button>
              <Button size="sm" variant="ghost" onClick={() => add("focus")}><Icon name="target" className="size-3.5" />فترة تركيز</Button>
              <Button size="sm" variant="ghost" onClick={() => add("break")}><Icon name="moon" className="size-3.5" />استراحة</Button>
              <Button size="sm" variant="ghost" onClick={() => setPick({ kind: "item" })}><Icon name="link" className="size-3.5" />عنصر مرتبط</Button>
            </div>
          </Card>
          <p className="text-center text-xs text-muted">المدة الإجمالية المخططة: <span className="font-semibold text-ink">{fmtMin(total)}</span></p>
        </>
      )}

      {pick && (
        <EntityPicker
          title={pick.kind === "habit" ? "اختر عادة" : pick.kind === "task" ? "اختر مهمة" : "اختر عنصراً (مشروع، مهارة، مصدر تعلم…)"}
          onClose={() => setPick(null)}
          search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => (pick.kind === "item" ? !NOT_ITEMS.includes(x.type) : x.type === pick.kind))}
          onPick={onPick}
        />
      )}
      {create && (
        <Dialog
          open
          onClose={() => setCreate(null)}
          title={create.kind === "habit" ? "إنشاء عادة جديدة" : "إنشاء مهمة جديدة"}
          footer={<><Button variant="ghost" onClick={() => setCreate(null)}>إلغاء</Button><Button onClick={async () => {
            try {
              const title = create.title.trim() || (create.kind === "habit" ? "عادة" : "مهمة");
              const row = create.kind === "habit" ? await habitsService.saveHabit({ name: title }) : await kernel.runTool<{ id: string }>("planning_create_task", { title });
              upd(create.id, { ref: { type: create.kind === "habit" ? "habit" : "task", id: row.id }, title });
              setCreate(null);
            } catch (e) { setError(e instanceof Error ? e.message : String(e)); setCreate(null); }
          }}>إنشاء وربط</Button></>}
        >
          <p className="text-sm">سيُنشأ{create.kind === "habit" ? "ت عادة يومية (تمّ / لم يتم)" : "ت مهمة"} باسم «{create.title || "بلا اسم"}» في {create.kind === "habit" ? "صفحة العادات" : "قائمة المهام"}، وترتبط بها هذه الخطوة. يمكنك تعديلها لاحقاً من هناك.</p>
        </Dialog>
      )}
    </div>
  );
}

/** How the steps will look while running (grouped, with durations). */
export function StepsPreview({ steps, names }: { steps: RoutineStep[]; names?: Map<string, string> }) {
  return (
    <div className="space-y-3">
      {groupSteps(steps).map((g) => (
        <div key={`${g.start}`} className={cn(g.label && "rounded-2xl border border-line p-2")}>
          {g.label && <p className="mb-1 px-1 text-xs font-semibold text-accent">{g.label} · {fmtMin(totalMinutes(g.steps))}</p>}
          <ol className="space-y-1">
            {g.steps.map((s, i) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl px-2 py-1.5 text-sm">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-2 text-[11px] text-muted">{g.start + i + 1}</span>
                <StepGlyph kind={s.kind} icon={s.icon} className="text-muted" />
                <span className="min-w-0 flex-1">
                  {s.title}
                  {s.ref && names?.get(`${s.ref.type}:${s.ref.id}`) && s.title !== names.get(`${s.ref.type}:${s.ref.id}`) && <span className="ms-1 text-[11px] text-muted">({names.get(`${s.ref.type}:${s.ref.id}`)})</span>}
                  {s.optional && <span className="ms-1 text-[11px] text-faint">اختيارية</span>}
                  {s.criterion && <span className="block text-[11px] text-muted">{s.criterion}</span>}
                </span>
                <span className="text-xs text-muted">{s.minutes ? fmtMin(s.minutes) : "—"}</span>
              </li>
            ))}
          </ol>
        </div>
      ))}
    </div>
  );
}
