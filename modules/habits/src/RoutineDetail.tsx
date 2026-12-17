import { addDays, formatDay, localDate, WEEKDAY_NAMES, WEEK_START } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery, usePin } from "@life-os/kernel/react";
import { Button, Card, CardHeader, cn, Dialog, EntityPicker, Field, Icon, Input, PinToggle, Select, Tabs, Textarea, type PickableItem } from "@life-os/ui";
import { useState } from "react";
import { HistoryView, RoutinesAnalytics, StartDialog } from "./RoutineViews";
import { useRoutineService, useRoutinesData } from "./hooks";
import { routineDay, scheduleText, stepsFor, totalMinutes, variantsOn, type FullRoutine } from "./routine";
import { StepsPreview } from "./RoutineBuilder";
import { fmtMin, fromHHMM, RoutineIcon, toHHMM, usePeriods } from "./routineUi";
import { FLOW_LABEL, ROUTINE_ENTITY, ROUTINE_STATUS_LABEL, TIME_OF_DAY_LABEL, type RoutineVariant } from "./types";

const LINK_TYPES = ["goal", "project", "core-value", "vision", "life-role"];
type Section = "overview" | "steps" | "schedule" | "variants" | "links" | "history" | "analytics" | "settings";
const SECTIONS: { value: Section; label: string }[] = [
  { value: "overview", label: "النظرة العامة" },
  { value: "steps", label: "الخطوات" },
  { value: "schedule", label: "الجدولة" },
  { value: "variants", label: "النسخ البديلة" },
  { value: "links", label: "الارتباطات" },
  { value: "history", label: "سجل التنفيذ" },
  { value: "analytics", label: "تحليلات الروتين" },
  { value: "settings", label: "الإعدادات" },
];

export function RoutineDetail({ routineId, onBack, onEdit, onRun }: { routineId: string; onBack: () => void; onEdit: () => void; onRun: (sessionId: string) => void }) {
  const { data, service } = useRoutinesData();
  const kernel = useKernel();
  const pin = usePin({ type: ROUTINE_ENTITY, id: routineId });
  const [section, setSection] = useState<Section>("overview");
  const [dialog, setDialog] = useState<"start" | "template" | "delete" | null>(null);
  const [notice, setNotice] = useState("");
  const links = useLiveQuery(async () => {
    const out = await kernel.links.from({ type: ROUTINE_ENTITY, id: routineId });
    return (await Promise.all(out.map(async (l) => ({ linkId: l.id, info: await kernel.entities.resolve({ type: l.targetType, id: l.targetId }) })))).filter((x) => x.info);
  }, [kernel, routineId]);
  if (!data) return null;
  const r = data.all.find((x) => x.id === routineId);
  if (!r) return <Card><p className="mb-3 text-sm">الروتين غير موجود أو حُذف. جلساته السابقة تبقى في «سجل التنفيذ».</p><Button size="sm" variant="ghost" onClick={onBack}>العودة</Button></Card>;
  const today = localDate();
  const info = routineDay(r, data.sessions, today);
  const open = data.sessions.find((s) => s.routineId === r.id && (s.status === "running" || s.status === "paused"));
  const act = async (fn: () => Promise<unknown>, msg?: string) => {
    setNotice("");
    try { await fn(); if (msg) setNotice(msg); } catch (e) { setNotice(e instanceof Error ? e.message : String(e)); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />الروتين</Button>
      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <RoutineIcon routine={r} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="flex items-center gap-2 text-xl font-semibold">{r.name}{r.favorite && <Icon name="star" className="size-4 text-accent" />}</h2>
            <p className="text-xs text-muted">{[r.kind, ROUTINE_STATUS_LABEL[r.status], scheduleText(r.schedule), r.preferredAt != null ? `يبدأ ${toHHMM(r.preferredAt)}` : TIME_OF_DAY_LABEL[r.timeOfDay], FLOW_LABEL[r.flow], `${r.steps.length} خطوات`, fmtMin(totalMinutes(r.steps))].filter(Boolean).join(" · ")}</p>
            {r.description && <p className="mt-1 text-sm">{r.description}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            {open ? <Button onClick={() => onRun(open.id)}><Icon name="play" className="size-4" />استئناف الجلسة</Button>
              : r.status !== "archived" && <Button onClick={() => setDialog("start")} disabled={!r.steps.length}><Icon name="play" className="size-4" />ابدأ الآن</Button>}
            <Button variant="subtle" onClick={onEdit}><Icon name="edit" className="size-4" />تعديل</Button>
            <PinToggle pinned={pin.pinned} toggle={pin.toggle} label={r.name} />
          </div>
        </div>
        {notice && <p role="status" className="mt-3 text-sm text-muted">{notice}</p>}
      </Card>

      <div className="overflow-x-auto pb-1"><Tabs value={section} onChange={setSection} items={SECTIONS} /></div>

      {section === "overview" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <CardHeader title="اليوم" icon="sun" />
            <p className="text-sm">{r.status !== "active" ? ROUTINE_STATUS_LABEL[r.status] : info.due ? "مجدول اليوم" : info.quota ? `مرن: ${info.quota.done} من ${info.quota.times} ${info.quota.per === "week" ? "هذا الأسبوع" : "هذا الشهر"}` : info.manual ? "يُبدأ عند الحاجة" : "غير مجدول اليوم"}</p>
            {info.sessions.map((s) => <p key={s.id} className="mt-1 text-xs text-muted">جلسة اليوم: <button type="button" className="text-accent" onClick={() => onRun(s.id)}>{s.status === "running" ? "قيد التنفيذ" : s.status === "paused" ? "متوقفة مؤقتاً" : "عرض الملخص"}</button></p>)}
            {r.conditions && <p className="mt-2 text-xs"><span className="text-muted">شروط البدء: </span>{r.conditions}</p>}
          </Card>
          <Card>
            <CardHeader title="الغرض" icon="compass" />
            {r.purpose ? <p className="whitespace-pre-wrap text-sm">{r.purpose}</p> : <p className="text-xs text-muted">لم تكتب الهدف من هذا الروتين بعد. <button type="button" className="text-accent" onClick={onEdit}>أضفه</button></p>}
          </Card>
          <Card className="md:col-span-2">
            <CardHeader title="الخطوات" icon="list" />
            <StepsPreview steps={r.steps} />
          </Card>
        </div>
      )}
      {section === "steps" && (
        <Card>
          <CardHeader title={`${r.steps.length} خطوات · ${fmtMin(totalMinutes(r.steps))}`} icon="list" action={<Button size="sm" variant="ghost" onClick={onEdit}><Icon name="edit" className="size-3.5" />تعديل في المصمم</Button>} />
          <StepsPreview steps={r.steps} />
          <p className="mt-3 text-[11px] text-muted">العادات والمهام في الخطوات إشارات إلى عناصرها الأصلية؛ لا تُنسخ.</p>
        </Card>
      )}
      {section === "schedule" && <ScheduleSection routine={r} />}
      {section === "variants" && <VariantsSection routine={r} />}
      {section === "links" && (
        <Card>
          <CardHeader title="يخدم" icon="link" action={<LinkButton routine={r} />} />
          {r.areaId && <p className="mb-2 text-xs text-muted">مجال الحياة محدد في إعدادات الروتين.</p>}
          {links?.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {links.map(({ linkId, info: x }) => (
                <li key={linkId} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs">
                  <Icon name={x!.icon} className="size-3.5 text-muted" /><AppLink to={x!.path} className="hover:text-accent">{x!.title}</AppLink>
                  <button type="button" aria-label={`إزالة ربط ${x!.title}`} className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(linkId)}><Icon name="close" className="size-3" /></button>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-muted">اربطه بهدف أو مشروع أو قيمة. الربط إشارة فقط: إكمال الروتين لا يغيّر تقدم هدف ولا حالة مشروع.</p>}
        </Card>
      )}
      {section === "history" && <HistoryView onRun={onRun} routineId={r.id} />}
      {section === "analytics" && <RoutinesAnalytics routineId={r.id} />}
      {section === "settings" && (
        <div className="space-y-4">
          <Card>
            <CardHeader title="إجراءات" icon="settings" />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="subtle" onClick={() => act(() => service.toggleFavorite(r.id))}><Icon name="star" className="size-3.5" />{r.favorite ? "إزالة من المفضلة" : "إضافة للمفضلة"}</Button>
              <Button size="sm" variant="subtle" onClick={() => act(() => service.copyRoutine(r.id), "أُنشئت نسخة باسم «(نسخة)»")}><Icon name="copy" className="size-3.5" />نسخ الروتين</Button>
              <Button size="sm" variant="subtle" onClick={() => setDialog("template")}><Icon name="grid" className="size-3.5" />حفظ كقالب</Button>
              {r.status === "active" && <Button size="sm" variant="ghost" onClick={() => act(() => service.setRoutineStatus(r.id, "paused"), "أُوقف مؤقتاً؛ لن يظهر مجدولاً حتى تستأنفه")}><Icon name="pause" className="size-3.5" />إيقاف مؤقت</Button>}
              {(r.status === "paused" || r.status === "planned") && <Button size="sm" variant="ghost" onClick={() => act(() => service.setRoutineStatus(r.id, "active"))}><Icon name="play" className="size-3.5" />تفعيل</Button>}
              {r.status !== "archived" ? <Button size="sm" variant="ghost" onClick={() => act(() => service.setRoutineStatus(r.id, "archived"), "أُرشف الروتين؛ سجله محفوظ")}><Icon name="archive" className="size-3.5" />أرشفة</Button>
                : <Button size="sm" variant="ghost" onClick={() => act(() => service.setRoutineStatus(r.id, "active"))}><Icon name="restore" className="size-3.5" />استعادة</Button>}
              <Button size="sm" variant="ghost" className="text-danger" onClick={() => setDialog("delete")}><Icon name="trash" className="size-3.5" />حذف</Button>
            </div>
          </Card>
          <ReviewCard routine={r} />
          {r.history.length > 0 && (
            <Card>
              <CardHeader title="سجل التغييرات والمراجعات" icon="history" />
              <ul className="space-y-1 text-sm">{[...r.history].reverse().map((x, i) => <li key={i}><span className="text-xs text-muted">{formatDay(x.date, { year: true })} · </span>{({ created: "أُنشئ", steps: "تعديل الخطوات", status: "تغيير الحالة", schedule: "تغيير الجدولة", review: "مراجعة" } as const)[x.kind]}{x.note ? `: ${x.kind === "status" ? ROUTINE_STATUS_LABEL[x.note as keyof typeof ROUTINE_STATUS_LABEL] ?? x.note : x.note}` : ""}</li>)}</ul>
            </Card>
          )}
          {r.notes && <Card><CardHeader title="ملاحظات" icon="notebook" /><p className="whitespace-pre-wrap text-sm">{r.notes}</p></Card>}
        </div>
      )}

      {dialog === "start" && <StartDialog routine={r} onClose={() => setDialog(null)} onStarted={onRun} />}
      {dialog === "template" && <TemplateDialog routine={r} onClose={() => setDialog(null)} onSaved={() => setNotice("حُفظ القالب في «القوالب» — دون روابطك الشخصية أو سجلاتك")} />}
      {dialog === "delete" && (
        <Dialog open onClose={() => setDialog(null)} title={`حذف «${r.name}»؟`} footer={<><Button variant="ghost" onClick={() => setDialog(null)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removeRoutine(r.id); onBack(); }}>حذف</Button></>}>
          <p className="text-sm">يُحذف تعريف الروتين. جلساته السابقة تبقى في سجل التنفيذ، وممارسات العادات والمهام المرتبطة لا تتأثر. الأرشفة بديل يبقي الروتين قابلاً للاستعادة.</p>
        </Dialog>
      )}
    </div>
  );
}

function LinkButton({ routine }: { routine: FullRoutine }) {
  const kernel = useKernel();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}><Icon name="link" className="size-3.5" />ربط</Button>
      {open && <EntityPicker title="ربط الروتين بهدف أو مشروع أو قيمة" onClose={() => setOpen(false)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => LINK_TYPES.includes(x.type))} onPick={(item) => kernel.links.link({ type: ROUTINE_ENTITY, id: routine.id }, { type: item.type, id: item.id }, "serves")} />}
    </>
  );
}

/** The calendar owns time: the routine is placed there as one block (its steps live inside it). */
function ScheduleSection({ routine: r }: { routine: FullRoutine }) {
  const kernel = useKernel();
  const [adding, setAdding] = useState(false);
  const blocks = useLiveQuery(() => kernel.runTool<{ date: string; start: string | null; end: string | null; title: string; repeating: boolean }[]>("calendar_blocks_for", { type: ROUTINE_ENTITY, id: r.id, days: 14 }).catch(() => []), [kernel, r.id]);
  const today = localDate();
  const next = Array.from({ length: 14 }, (_, i) => addDays(today, i)).filter((d) => routineDay(r, [], d).due);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHeader title="قاعدة التكرار" icon="clock" />
        <ul className="space-y-1 text-sm">
          <li>{scheduleText(r.schedule)}{r.preferredAt != null ? ` · ${toHHMM(r.preferredAt)}` : ` · ${TIME_OF_DAY_LABEL[r.timeOfDay]}`}</li>
          {r.startDate && <li className="text-xs text-muted">من {formatDay(r.startDate, { year: true })}{r.endDate ? ` إلى ${formatDay(r.endDate, { year: true })}` : ""}</li>}
          {r.periodId && <li className="text-xs text-muted">روتين موسمي مرتبط بفترة تخطيطية</li>}
        </ul>
        {next.length > 0 && <p className="mt-2 text-xs text-muted">الأيام القادمة: {next.slice(0, 7).map((d) => formatDay(d, { weekday: true })).join("، ")}</p>}
      </Card>
      <Card>
        <CardHeader title="في البرنامج (14 يوماً)" icon="calendar" action={<Button size="sm" variant="ghost" onClick={() => setAdding(true)}><Icon name="plus" className="size-3.5" />أضف إلى البرنامج</Button>} />
        {blocks?.length ? (
          <ul className="space-y-0.5 text-sm">{blocks.slice(0, 7).map((b, i) => <li key={i}>{formatDay(b.date, { weekday: true })}{b.start ? ` · ${b.start}–${b.end ?? ""}` : ""}{b.repeating ? " · متكرر" : ""}</li>)}</ul>
        ) : <p className="text-xs text-muted">لا وقت محجوز له في التقويم. يظهر في التقويم بوصفه عنصراً بلا وقت في أيامه المجدولة؛ احجز له وقتاً ليظهر ضمن برنامج يومك.</p>}
        <p className="mt-2 text-[11px] text-muted">يُحجز للروتين وقت واحد بمدته الإجمالية؛ خطواته داخله ولا تُنشأ لها أوقات إضافية. تعديل موعد يوم واحد من التقويم لا يغيّر القاعدة.</p>
      </Card>
      {adding && <AddToCalendar routine={r} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddToCalendar({ routine: r, onClose }: { routine: FullRoutine; onClose: () => void }) {
  const kernel = useKernel();
  const total = Math.max(5, totalMinutes(r.steps));
  const rule = r.schedule.kind === "rule" ? r.schedule.rule : null;
  const canRepeat = !!rule && (rule.freq === "weekly" || (rule.freq === "daily" && rule.interval === 1));
  const [d, setD] = useState({ date: localDate(), start: r.preferredAt ?? (r.timeOfDay === "evening" ? 20 * 60 : 6 * 60), repeat: canRepeat });
  const [msg, setMsg] = useState("");
  const save = async () => {
    try {
      await kernel.runTool("calendar_add", {
        title: r.name, date: d.date, start: toHHMM(d.start), end: toHHMM(Math.min(1439, d.start + total)), kind: "block", flex: "flexible", linkType: ROUTINE_ENTITY, linkId: r.id, category: "routine",
        ...(d.repeat && rule ? { repeat: rule.freq === "weekly" ? rule.days : "daily", ...(r.endDate ? { until: r.endDate } : {}) } : {}),
      });
      onClose();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open onClose={onClose} title="حجز وقت للروتين في التقويم" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حجز</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="اليوم الأول"><Input type="date" value={d.date} onChange={(e) => setD({ ...d, date: e.target.value || localDate() })} /></Field>
          <Field label="يبدأ"><Input type="time" value={toHHMM(d.start)} onChange={(e) => setD({ ...d, start: fromHHMM(e.target.value) ?? d.start })} /></Field>
        </div>
        <p className="text-sm">المدة: {fmtMin(total)} (مجموع الخطوات) · ينتهي {toHHMM(Math.min(1439, d.start + total))}</p>
        {canRepeat ? (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={d.repeat} onChange={(e) => setD({ ...d, repeat: e.target.checked })} />كرّره حسب قاعدة الروتين ({scheduleText(r.schedule)})</label>
        ) : <p className="text-xs text-muted">هذه الجدولة ({scheduleText(r.schedule)}) تُحجز يوماً بيوم من التقويم.</p>}
        {msg && <p role="alert" className="text-sm text-danger">{msg}</p>}
      </div>
    </Dialog>
  );
}

/** Versions of the routine: a choice and order of its own steps, for chosen days or dates. */
function VariantsSection({ routine: r }: { routine: FullRoutine }) {
  const service = useRoutineService();
  const [edit, setEdit] = useState<RoutineVariant | "new" | null>(null);
  const today = localDate();
  const clashes = Array.from({ length: 60 }, (_, i) => addDays(today, i)).filter((d) => variantsOn(r, d).length > 1);
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">نسخة مختصرة، أو لعطلة نهاية الأسبوع، أو لموسم… تستخدم خطوات الروتين نفسها (دون تكرار العادات أو المهام). عند البدء تختار النسخة؛ لا يُستبدل شيء دون اختيارك.</p>
      {clashes.length > 0 && <p className="rounded-xl bg-warn/10 px-3 py-2 text-xs">تنطبق أكثر من نسخة في {clashes.length} يوماً خلال الشهرين القادمين (أولها {formatDay(clashes[0]!, { weekday: true })}). ستختار عند البدء.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {r.variants.map((v) => {
          const steps = stepsFor(r, v);
          return (
            <Card key={v.id}>
              <p className="font-semibold">{v.name}</p>
              <p className="text-xs text-muted">{steps.length} خطوات · {fmtMin(totalMinutes(steps))}{v.weekdays.length ? ` · ${v.weekdays.map((w) => WEEKDAY_NAMES[w]).join("، ")}` : ""}{v.from || v.to ? ` · ${v.from ? formatDay(v.from) : "…"} – ${v.to ? formatDay(v.to) : "…"}` : ""}{!v.weekdays.length && !v.from && !v.to ? " · تُختار يدوياً" : ""}</p>
              <div className="mt-2 flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setEdit(v)}><Icon name="edit" className="size-3.5" />تعديل</Button>
                <Button size="sm" variant="ghost" className="text-danger" onClick={() => service.removeVariant(r.id, v.id)}><Icon name="trash" className="size-3.5" />حذف</Button>
              </div>
            </Card>
          );
        })}
        <Card className="flex items-center justify-center"><Button variant="subtle" onClick={() => setEdit("new")} disabled={!r.steps.length}><Icon name="plus" className="size-4" />نسخة بديلة</Button></Card>
      </div>
      {edit && <VariantDialog routine={r} variant={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

function VariantDialog({ routine: r, variant, onClose }: { routine: FullRoutine; variant?: RoutineVariant; onClose: () => void }) {
  const service = useRoutineService();
  const periods = usePeriods();
  const [v, setV] = useState({ name: variant?.name ?? "النسخة المختصرة", stepIds: variant?.stepIds ?? r.steps.map((s) => s.id), minutes: variant?.minutes ?? {}, weekdays: variant?.weekdays ?? [], from: variant?.from ?? "", to: variant?.to ?? "", periodId: variant?.periodId ?? "" });
  const [error, setError] = useState("");
  const weekdays = [WEEK_START, ...[1, 2, 3, 4, 5, 6].map((i) => (WEEK_START + i) % 7)];
  const chosen = v.stepIds.map((id) => r.steps.find((s) => s.id === id)).filter((s): s is FullRoutine["steps"][number] => !!s);
  const rest = r.steps.filter((s) => !v.stepIds.includes(s.id));
  const move = (i: number, j: number) => { const ids = [...v.stepIds]; [ids[i], ids[j]] = [ids[j]!, ids[i]!]; setV({ ...v, stepIds: ids }); };
  const save = async () => {
    try {
      await service.saveVariant(r.id, { id: variant?.id, name: v.name, stepIds: v.stepIds, minutes: v.minutes, weekdays: v.weekdays, from: v.from || null, to: v.to || null, periodId: v.periodId || null });
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Dialog open wide onClose={onClose} title={variant ? "تعديل النسخة" : "نسخة بديلة"} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="اسم النسخة"><Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} placeholder="المختصرة، العطلة، رمضان، يوم مزدحم…" /></Field>
        <div>
          <p className="mb-1 text-xs font-semibold">الخطوات في هذه النسخة · {fmtMin(chosen.reduce((t, s) => t + (v.minutes[s.id] ?? s.minutes), 0))}</p>
          <ol className="space-y-1">
            {chosen.map((s, i) => (
              <li key={s.id} className="flex items-center gap-2 text-sm">
                <span className="w-5 text-center text-xs text-muted">{i + 1}</span>
                <span className="flex-1">{s.title}</span>
                <Input type="number" min={0} value={v.minutes[s.id] ?? s.minutes} onChange={(e) => setV({ ...v, minutes: { ...v.minutes, [s.id]: Math.max(0, Number(e.target.value) || 0) } })} className="h-8 w-16" aria-label={`مدة ${s.title} في النسخة`} />
                <Button size="icon" variant="ghost" className="size-7" disabled={i === 0} aria-label={`تحريك ${s.title} للأعلى`} onClick={() => move(i, i - 1)}><Icon name="chevron-up" className="size-3.5" /></Button>
                <Button size="icon" variant="ghost" className="size-7" disabled={i === chosen.length - 1} aria-label={`تحريك ${s.title} للأسفل`} onClick={() => move(i, i + 1)}><Icon name="chevron-down" className="size-3.5" /></Button>
                <Button size="icon" variant="ghost" className="size-7" aria-label={`إخراج ${s.title} من النسخة`} onClick={() => setV({ ...v, stepIds: v.stepIds.filter((x) => x !== s.id) })}><Icon name="close" className="size-3.5" /></Button>
              </li>
            ))}
          </ol>
          {rest.length > 0 && <div className="mt-2 flex flex-wrap gap-1">{rest.map((s) => <button key={s.id} type="button" onClick={() => setV({ ...v, stepIds: [...v.stepIds, s.id] })} className="rounded-full border border-dashed border-line px-2 py-0.5 text-xs text-muted hover:text-ink">+ {s.title}</button>)}</div>}
        </div>
        <div>
          <p className="mb-1 text-xs font-semibold">تنطبق في أيام (اختياري)</p>
          <div className="flex flex-wrap gap-1">
            {weekdays.map((wd) => {
              const on = v.weekdays.includes(wd);
              return <button key={wd} type="button" aria-pressed={on} onClick={() => setV({ ...v, weekdays: on ? v.weekdays.filter((x) => x !== wd) : [...v.weekdays, wd] })} className={cn("rounded-lg px-2.5 py-1 text-xs", on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>{WEEKDAY_NAMES[wd]}</button>;
            })}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="الفترة التخطيطية"><Select value={v.periodId} onChange={(e) => { const p = periods?.find((x) => x.id === e.target.value); setV({ ...v, periodId: e.target.value, ...(p ? { from: p.start, to: p.end } : {}) }); }}><option value="">بدون</option>{periods?.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select></Field>
          <Field label="من"><Input type="date" value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} /></Field>
          <Field label="إلى"><Input type="date" value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })} /></Field>
        </div>
        <p className="text-[11px] text-muted">دون أيام أو تواريخ تُختار النسخة يدوياً عند البدء فقط.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function TemplateDialog({ routine, onClose, onSaved }: { routine: FullRoutine; onClose: () => void; onSaved: () => void }) {
  const service = useRoutineService();
  const [name, setName] = useState(routine.name);
  return (
    <Dialog open onClose={onClose} title="حفظ كقالب" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.routineToTemplate(routine.id, name); onSaved(); onClose(); }}>حفظ</Button></>}>
      <Field label="اسم القالب"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
      <p className="mt-2 text-xs text-muted">يحفظ الخطوات ومدتها وطريقة التنفيذ. لا يحفظ روابطك بعاداتك أو مهامك ولا أي جلسة.</p>
    </Dialog>
  );
}

/** Review decisions recorded in the routine's history (the review itself lives in «المراجعات»). */
function ReviewCard({ routine }: { routine: FullRoutine }) {
  const service = useRoutineService();
  const [text, setText] = useState("");
  return (
    <Card>
      <CardHeader title="مراجعة الروتين" icon="history" />
      <ul className="mb-2 list-disc space-y-0.5 ps-5 text-xs text-muted">
        <li>هل مدة الروتين مناسبة؟</li><li>هل ترتيب الأنشطة عملي؟</li><li>ما الخطوات التي تحتاج إلى تعديل؟</li><li>هل أحتاج إلى نسخة مختصرة؟</li>
      </ul>
      <Textarea rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="ما التغييرات التي تريد اعتمادها مستقبلاً؟ (تُحفظ في سجل الروتين)" aria-label="قرار المراجعة" />
      <div className="mt-2 flex gap-2">
        <Button size="sm" disabled={!text.trim()} onClick={async () => { await service.decide(routine.id, text); setText(""); }}>حفظ القرار</Button>
        <AppLink to="/reviews" className="self-center text-xs text-accent">المراجعة الأسبوعية</AppLink>
      </div>
    </Card>
  );
}
