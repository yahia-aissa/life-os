import { addDays, formatDay, localDate, startOfWeek } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery, usePin } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, cn, Dialog, EntityPicker, Field, Icon, Input, PinToggle, Select, Stat, Textarea, type PickableItem } from "@life-os/ui";
import { useState } from "react";
import { bestStreak, criterionLabel, dayInfo, planSuggestion, scheduleLabel, seasonOverlaps, stackChain, stats, streak, targetOn } from "./engine";
import { HabitDialog } from "./HabitDialog";
import { useHabitsData, useHabitsService } from "./hooks";
import { HABIT_ENTITY, LOG_STATUS_LABEL, MEASURE_LABEL, type Habit, type HabitPlan, type LogStatus, type SeasonOverride } from "./types";
import { dayLabel, Group, HabitIcon, Heatmap, LogControl, QuotaLine, STATE_LABEL, StateDot, StatusBadge } from "./ui";

type PeriodInfo = { id: string; kind: string; label: string; start: string; end: string };
const LINK_TYPES = ["goal", "project", "core-value", "vision", "life-role"];

export function HabitDetail({ habitId, onBack }: { habitId: string; onBack: () => void }) {
  const { service, data, idx } = useHabitsData();
  const kernel = useKernel();
  const today = localDate();
  const [date, setDate] = useState(today);
  const [dialog, setDialog] = useState<"edit" | "pause" | "season" | "plan" | "link" | "template" | null>(null);
  const [season, setSeason] = useState<SeasonOverride | null>(null);
  const [notice, setNotice] = useState("");
  const pin = usePin({ type: HABIT_ENTITY, id: habitId });
  const links = useLiveQuery(async () => {
    const out = await kernel.links.from({ type: HABIT_ENTITY, id: habitId });
    return (await Promise.all(out.map(async (l) => ({ linkId: l.id, info: await kernel.entities.resolve({ type: l.targetType, id: l.targetId }) })))).filter((x) => x.info);
  }, [kernel, habitId]);
  const blocks = useLiveQuery(() => kernel.runTool<{ date: string; start: string | null; title: string; repeating: boolean }[]>("calendar_blocks_for", { type: HABIT_ENTITY, id: habitId, days: 14 }).catch(() => []), [kernel, habitId]);
  if (!data) return null;
  const h = data.all.find((x) => x.id === habitId);
  if (!h) return <Card><p className="mb-3 text-sm">العادة غير موجودة أو حُذفت.</p><Button size="sm" variant="ghost" onClick={onBack}>العودة</Button></Card>;

  const s4 = stats(h, idx, addDays(startOfWeek(today), -21), today, today);
  const all = stats(h, idx, h.startDate, today, today);
  const info = dayInfo(h, idx, date, today);
  const suggestion = planSuggestion(h, idx, today);
  const chain = stackChain(data.all, h.id);
  const recent = [...data.logs].filter((l) => l.habitId === h.id && !l.deletedAt).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 30);
  const act = async (fn: () => Promise<unknown>, msg?: string) => {
    try {
      await fn();
      if (msg) setNotice(msg);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };
  const quotaWeek = h.schedule.kind === "quota";

  return (
    <div className="space-y-4">
      <nav aria-label="مسار العادة" className="flex items-center gap-1 text-xs text-muted">
        <button type="button" onClick={onBack} className="hover:text-accent">العادات</button>
        <Icon name="chevron-end" className="size-3" /><span className="text-ink">{h.name}</span>
      </nav>

      <Card>
        <div className="flex flex-wrap items-start gap-4">
          <HabitIcon habit={h} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge habit={h} />
              {h.priority && <Badge tone="warn"><Icon name="flag" className="size-3" />أولوية</Badge>}
              <Badge>{MEASURE_LABEL[h.measure]}</Badge>
              <Badge>{scheduleLabel(h.schedule)}</Badge>
              {h.periodId && <Badge><Icon name="sun" className="size-3" />موسمية</Badge>}
            </div>
            <h1 className="mt-2 font-display text-2xl font-semibold">{h.name}</h1>
            {h.description && <p className="text-sm text-muted">{h.description}</p>}
            <p className="mt-1 text-xs text-muted">المعيار الحالي: {criterionLabel(h, targetOn(h, today))} · منذ {formatDay(h.startDate, { year: true })}{h.endDate ? ` حتى ${formatDay(h.endDate, { year: true })}` : ""}</p>
          </div>
        </div>
        {(h.why || h.identity) && <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2 text-sm leading-relaxed">{h.why && <>«لماذا؟» {h.why}</>}{h.identity && <span className="block text-muted">{h.identity}</span>}</p>}

        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-2xl border border-line p-3">
          <span className="text-sm">{dayLabel(date, today)}:</span>
          <LogControl habit={h} idx={idx} date={date} />
          <span className="flex items-center gap-1.5 text-xs text-muted"><StateDot state={info.state} />{STATE_LABEL[info.state]}</span>
          {quotaWeek && <QuotaLine habit={h} idx={idx} date={date} />}
          <span className="ms-auto flex flex-wrap items-center gap-1">
            <Input type="date" aria-label="يوم التسجيل" max={today} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-8 w-36" />
            <MarkMenu habitId={h.id} date={date} today={today} onDone={setNotice} />
            {h.measure === "duration" && date === today && (
              <Button size="sm" variant="subtle" onClick={() => act(() => kernel.runTool("calendar_start_timer", { title: h.name, refType: HABIT_ENTITY, refId: h.id, category: "habit" }), "بدأ المؤقت في «التقويم ← تتبع الوقت»؛ عند إنهائه تُضاف دقائقه إلى هذا اليوم.")}>
                <Icon name="clock" className="size-3.5" />مؤقت
              </Button>
            )}
          </span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant="subtle" onClick={() => setDialog("edit")}><Icon name="edit" className="size-3.5" />تعديل</Button>
          {h.status === "paused" ? <Button size="sm" variant="subtle" onClick={() => act(() => service.setStatus(h.id, "active"), "استؤنفت العادة.")}>استئناف</Button> : h.status === "active" && <Button size="sm" variant="ghost" onClick={() => setDialog("pause")}>توقف مؤقت…</Button>}
          {h.status === "planned" && <Button size="sm" variant="subtle" onClick={() => act(() => service.setStatus(h.id, "active"))}>بدء المتابعة</Button>}
          <PinToggle {...pin} label={h.name} />
          <Button size="sm" variant="ghost" onClick={() => act(async () => { await service.copyHabit(h.id); }, "أُنشئت نسخة تبدأ من اليوم دون سجلات.")}>نسخ</Button>
          <Button size="sm" variant="ghost" onClick={() => setDialog("template")}>حفظ كقالب</Button>
          {h.status === "archived" || h.status === "stopped"
            ? <Button size="sm" variant="ghost" onClick={() => act(() => service.setStatus(h.id, "active"), "أُعيدت العادة؛ سجلها كما هو.")}><Icon name="restore" className="size-3.5" />استعادة</Button>
            : <>
                <Button size="sm" variant="ghost" onClick={() => act(() => service.setStatus(h.id, "archived"), "أُرشفت العادة؛ سجلها محفوظ.")}><Icon name="archive" className="size-3.5" />أرشفة</Button>
                <Button size="sm" variant="ghost" onClick={() => act(() => service.setStatus(h.id, "stopped"), "أُوقفت العادة نهائياً؛ سجلها محفوظ.")}>إيقاف نهائي</Button>
              </>}
        </div>
        {notice && <p role="status" className="mt-3 rounded-xl bg-accent/10 px-3 py-2 text-xs">{notice}</p>}
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="gauge" label={quotaWeek ? "أسابيع حققت العدد (4 أسابيع)" : "التحقيق في 4 أسابيع"} value={s4.rate === null ? "—" : `${s4.rate}%`} delta={quotaWeek ? undefined : s4.unrecorded ? `${s4.unrecorded} أيام بلا تسجيل` : "كل الأيام مسجلة"} tone="violet" />
        <Stat icon="check" label="ممارسات مكتملة" value={all.done} delta={all.partial ? `${all.partial} جزئية` : undefined} />
        {h.measure !== "binary" ? <Stat icon="chart" label={`المجموع (${h.unit || "دقيقة"})`} value={Math.round(all.total)} /> : <Stat icon="calendar" label="أيام الراحة والتأجيل" value={all.rest + all.postponed} />}
        {h.showStreak ? <Stat icon="flame" label="الاستمرار الحالي" value={streak(h, idx, today)} delta={`الأطول: ${bestStreak(h, idx, today)}`} /> : <Stat icon="history" label="منذ البداية" value={`${Math.max(0, Math.round((Date.parse(today) - Date.parse(h.startDate)) / 864e5))} يوماً`} />}
      </div>
      <p className="text-[11px] text-muted">{s4.explanation}</p>

      <Card>
        <CardHeader title="خريطة الممارسة" icon="grid" />
        <Heatmap habit={h} idx={idx} days={182} />
        <p className="mt-2 flex flex-wrap gap-3 text-[11px] text-muted">
          {(["done", "partial", "missed", "unrecorded", "rest"] as const).map((s) => <span key={s} className="flex items-center gap-1"><StateDot state={s} />{STATE_LABEL[s]}</span>)}
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="خطة البناء التدريجي" icon="growth" action={<Button size="sm" variant="ghost" onClick={() => setDialog("plan")}>{h.plan ? "تعديل" : "إنشاء خطة"}</Button>} />
          {!h.plan ? <p className="text-xs text-muted">اختيارية: مراحل ترفع المعيار تدريجياً بقرارك أنت، لا تلقائياً.</p> : (
            <div className="space-y-2 text-sm">
              {(h.plan.current || h.plan.goal) && <p className="text-muted">من «{h.plan.current}» إلى «{h.plan.goal}»{h.plan.minimum ? ` · الحد الأدنى في الأيام الصعبة: ${h.plan.minimum} ${h.unit}` : ""}</p>}
              <ol className="space-y-1">
                {h.plan.stages.map((st, i) => (
                  <li key={st.id} className={cn("flex items-center gap-2 rounded-lg px-2 py-1", i === h.plan!.stage && "bg-accent/10")}>
                    <span className="grid size-6 place-items-center rounded-full bg-surface-2 text-[11px]">{i + 1}</span>
                    <span className="flex-1">{criterionLabel(h, st.target)} · {st.weeks} أسابيع{st.criterion ? ` · ${st.criterion}` : ""}</span>
                    {i !== h.plan!.stage && <Button size="sm" variant="ghost" onClick={() => act(() => service.goToStage(h.id, i), `انتقلت إلى المرحلة ${i + 1}؛ السجلات السابقة محسوبة بمعاييرها.`)}>اعتمادها</Button>}
                  </li>
                ))}
              </ol>
              {suggestion && <p className="rounded-xl bg-accent/10 px-3 py-2 text-xs">{suggestion.reason}</p>}
              {h.plan.paused && <Badge>الخطة معلقة</Badge>}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader title="الإعدادات الموسمية" icon="sun" action={<Button size="sm" variant="ghost" onClick={() => { setSeason(null); setDialog("season"); }}><Icon name="plus" className="size-3.5" />موسم</Button>} />
          {h.seasons.length === 0 ? <p className="text-xs text-muted">معيار أو تكرار مختلف خلال موسم (رمضان مثلاً) دون نسخ العادة؛ تعود الإعدادات الأصلية بعد انتهائه.</p> : (
            <ul className="space-y-1.5 text-sm">
              {h.seasons.map((s) => (
                <li key={s.id} className="flex items-center gap-2">
                  <span className="flex-1">{s.label} · {formatDay(s.from)} – {formatDay(s.to)}{s.target ? ` · ${criterionLabel(h, s.target)}` : ""}{s.schedule ? ` · ${scheduleLabel(s.schedule)}` : ""}</span>
                  <Button size="sm" variant="ghost" onClick={() => { setSeason(s); setDialog("season"); }}>تعديل</Button>
                </li>
              ))}
            </ul>
          )}
          {seasonOverlaps(h).map(({ a, b }) => (
            <div key={a.id + b.id} role="alert" className="mt-2 flex flex-wrap items-center gap-2 rounded-xl bg-warn/10 px-3 py-2 text-xs">
              «{a.label}» و«{b.label}» يتداخلان. اعتمد:
              <Button size="sm" variant="ghost" onClick={() => act(() => service.saveSeason(h.id, { ...a, rank: b.rank + 1 }))}>{a.label}</Button>
              <Button size="sm" variant="ghost" onClick={() => act(() => service.saveSeason(h.id, { ...b, rank: a.rank + 1 }))}>{b.label}</Button>
            </div>
          ))}
        </Card>

        <Card>
          <CardHeader title="السياق والمحفزات" icon="zap" />
          {chain.length > 1 && (
            <p className="mb-2 flex flex-wrap items-center gap-1 text-sm">
              {chain.map((c, i) => <span key={c.id} className="flex items-center gap-1">{i > 0 && <Icon name="chevron-end" className="size-3 text-faint" />}<span className={cn(c.id === h.id && "font-semibold text-accent")}>{c.name}</span></span>)}
            </p>
          )}
          <ul className="space-y-1 text-sm">
            {h.preferredAt !== null && <li><span className="text-muted">الوقت المفضل: </span>{String(Math.floor(h.preferredAt / 60)).padStart(2, "0")}:{String(h.preferredAt % 60).padStart(2, "0")}</li>}
            {h.place && <li><span className="text-muted">المكان: </span>{h.place}</li>}
            {h.triggers.map((t) => <li key={t}>• {t}</li>)}
          </ul>
          {h.obstacles.length > 0 && (
            <div className="mt-3 border-t border-line pt-2">
              <p className="mb-1 text-xs font-semibold text-muted">العقبات والخطة</p>
              <ul className="space-y-1 text-sm">{h.obstacles.map((o) => <li key={o.id}>{o.text}{o.plan && <span className="block text-xs text-muted">← {o.plan}</span>}</li>)}</ul>
            </div>
          )}
          {!h.triggers.length && !h.obstacles.length && chain.length < 2 && h.preferredAt === null && !h.place && <p className="text-xs text-muted">أضف المحفزات والعقبات من «تعديل ← خيارات متقدمة».</p>}
        </Card>

        <Card>
          <CardHeader title="الجدولة والروابط" icon="link" action={<Button size="sm" variant="ghost" onClick={() => setDialog("link")}><Icon name="link" className="size-3.5" />ربط</Button>} />
          <p className="mb-1 text-xs font-semibold text-muted">في البرنامج (14 يوماً)</p>
          {blocks?.length ? (
            <ul className="mb-3 space-y-0.5 text-sm">{blocks.slice(0, 5).map((b, i) => <li key={i}>{dayLabel(b.date, today)}{b.start ? ` · ${b.start}` : ""}{b.repeating ? " · متكرر" : ""}</li>)}</ul>
          ) : (
            <p className="mb-3 text-xs text-muted">غير مجدولة. <AppLink to="/calendar?tab=planner" className="text-accent">جدولتها في البرنامج الأسبوعي</AppLink> تشير إليها دون نسخها.</p>
          )}
          <p className="mb-1 text-xs font-semibold text-muted">تخدم</p>
          {links?.length ? (
            <ul className="flex flex-wrap gap-1.5">
              {links.map(({ linkId, info }) => (
                <li key={linkId} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs">
                  <Icon name={info!.icon} className="size-3.5 text-muted" /><AppLink to={info!.path} className="hover:text-accent">{info!.title}</AppLink>
                  <button type="button" aria-label={`إزالة ربط ${info!.title}`} className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(linkId)}><Icon name="close" className="size-3" /></button>
                </li>
              ))}
            </ul>
          ) : <p className="text-xs text-muted">اربطها بهدف أو مشروع أو قيمة. الربط وحده لا يغيّر نسبة الهدف؛ لقياس الهدف بها اختر «من عادة» في هدفك.</p>}
        </Card>
      </div>

      <Card>
        <CardHeader title="سجل الممارسات" icon="list" />
        {recent.length === 0 ? <p className="text-xs text-muted">لا سجلات بعد.</p> : (
          <ul className="divide-y divide-line/60">
            {recent.map((l) => {
              const i = dayInfo(h, idx, l.date, today);
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="w-28 text-xs text-muted">{formatDay(l.date, { weekday: true })}</span>
                  <StateDot state={i.state} /><span className="flex-1">{STATE_LABEL[i.state]}{h.measure !== "binary" && l.value ? ` · ${l.value} ${h.unit}` : ""}{l.note ? ` · ${l.note}` : ""}{l.via === "timer" ? " · من المؤقت" : l.via === "routine" ? " · من الروتين" : ""}</span>
                  <Button size="sm" variant="ghost" onClick={() => setDate(l.date)}>تصحيح</Button>
                  <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف سجل ${l.date}`} onClick={() => act(() => service.clear(h.id, l.date))}><Icon name="trash" className="size-3.5" /></Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {h.history.length > 0 && (
        <Card>
          <CardHeader title="سجل التغييرات والمراجعات" icon="history" />
          <ul className="space-y-1 text-sm">{[...h.history].reverse().map((x, i) => <li key={i}><span className="text-xs text-muted">{formatDay(x.date, { year: true })} · </span>{x.note}</li>)}</ul>
        </Card>
      )}
      {h.notes && <Card><CardHeader title="ملاحظات" icon="notebook" /><p className="whitespace-pre-wrap text-sm">{h.notes}</p></Card>}

      {dialog === "edit" && <HabitDialog habit={h} habits={data.all} onClose={() => setDialog(null)} />}
      {dialog === "pause" && <PauseDialog habit={h} onClose={() => setDialog(null)} />}
      {dialog === "season" && <SeasonDialog habit={h} season={season} onClose={() => setDialog(null)} />}
      {dialog === "plan" && <PlanDialog habit={h} onClose={() => setDialog(null)} />}
      {dialog === "template" && <TemplateDialog habit={h} onClose={() => setDialog(null)} />}
      {dialog === "link" && (
        <EntityPicker
          title="ربط العادة بهدف أو مشروع أو قيمة"
          onClose={() => setDialog(null)}
          search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => LINK_TYPES.includes(x.type))}
          onPick={(item) => kernel.links.link({ type: HABIT_ENTITY, id: h.id }, { type: item.type, id: item.id }, "serves")}
        />
      )}
    </div>
  );
}

/** Explicit day statuses (rest, skipped, missed, postponed) and clearing a record. */
function MarkMenu({ habitId, date, today, onDone }: { habitId: string; date: string; today: string; onDone: (m: string) => void }) {
  const service = useHabitsService();
  const set = async (status: LogStatus | "clear" | "postpone") => {
    if (status === "clear") await service.clear(habitId, date);
    else if (status === "postpone") await service.postpone(habitId, date, addDays(date, 1));
    else await service.log(habitId, date, { status, value: 0 });
    onDone(status === "clear" ? "حُذف تسجيل هذا اليوم." : status === "postpone" ? "أُجلت الممارسة إلى اليوم التالي." : `سُجّل: ${LOG_STATUS_LABEL[status]}`);
  };
  return (
    <select aria-label="حالة اليوم" value="" onChange={(e) => e.target.value && void set(e.target.value as LogStatus)} className="h-8 rounded-lg border border-line bg-panel px-2 text-xs">
      <option value="">حالة أخرى…</option>
      <option value="rest">يوم راحة</option>
      <option value="skipped">تخطيتها</option>
      <option value="missed">فائتة</option>
      {date >= today && <option value="postpone">تأجيل للغد</option>}
      <option value="clear">حذف التسجيل</option>
    </select>
  );
}

function PauseDialog({ habit, onClose }: { habit: Habit; onClose: () => void }) {
  const service = useHabitsService();
  const [from, setFrom] = useState(localDate());
  const [to, setTo] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title={`توقف مؤقت: ${habit.name}`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { try { if (!to && from <= localDate()) await service.setStatus(habit.id, "paused", reason); else await service.addPause(habit.id, { from, to: to || null, reason }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <p className="text-sm text-muted">أيام التوقف لا تُحسب فائتة، وسجلك يبقى كما هو.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="من"><Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="إلى (اختياري)"><Input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
      </div>
      <Field label="السبب (عطلة، مرض، تغير البرنامج…)"><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      {habit.pauses.length > 0 && (
        <ul className="space-y-1 text-xs text-muted">{habit.pauses.map((p) => <li key={p.id} className="flex items-center gap-2">{p.from} – {p.to ?? "مفتوح"} {p.reason && `· ${p.reason}`}<button type="button" className="text-danger" onClick={() => service.removePause(habit.id, p.id)}>حذف</button></li>)}</ul>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}

function SeasonDialog({ habit, season, onClose }: { habit: Habit; season: SeasonOverride | null; onClose: () => void }) {
  const service = useHabitsService();
  const kernel = useKernel();
  const periods = useLiveQuery(async () => (await kernel.runTool<{ seasons: PeriodInfo[] }>("goals_periods", {}).catch(() => ({ seasons: [] }))).seasons, [kernel]);
  const [s, setS] = useState({ periodId: season?.periodId ?? "", label: season?.label ?? "", from: season?.from ?? localDate(), to: season?.to ?? addDays(localDate(), 29), target: season?.target ?? (habit.measure === "binary" ? null : targetOn(habit, localDate())), quota: season?.schedule?.kind === "quota" ? season.schedule.times : 0, rank: season?.rank ?? 1 });
  const [error, setError] = useState("");
  const save = async () => {
    try {
      await service.saveSeason(habit.id, { id: season?.id, periodId: s.periodId || null, label: s.label || "موسم", from: s.from, to: s.to, target: habit.measure === "binary" ? null : s.target, schedule: s.quota ? { kind: "quota", times: s.quota, per: "week" } : null, rank: s.rank });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open onClose={onClose} title="إعداد موسمي" footer={<>{season && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeSeason(habit.id, season.id); onClose(); }}>حذف</Button>}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ</Button></>}>
      <Field label="الموسم (من الأهداف ← الفترات)">
        <Select value={s.periodId} onChange={(e) => { const p = periods?.find((x) => x.id === e.target.value); setS(p ? { ...s, periodId: p.id, label: p.label, from: p.start, to: p.end } : { ...s, periodId: "" }); }}>
          <option value="">تواريخ مخصصة</option>
          {(periods ?? []).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
      </Field>
      <Field label="الاسم"><Input value={s.label} onChange={(e) => setS({ ...s, label: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="من"><Input type="date" value={s.from} onChange={(e) => setS({ ...s, from: e.target.value })} /></Field>
        <Field label="إلى"><Input type="date" value={s.to} onChange={(e) => setS({ ...s, to: e.target.value })} /></Field>
      </div>
      {habit.measure !== "binary" && <Field label={`المعيار خلال الموسم (${habit.unit || "دقيقة"})`}><Input type="number" min={1} value={s.target ?? ""} onChange={(e) => setS({ ...s, target: Number(e.target.value) || null })} /></Field>}
      <Field label="مرات أسبوعياً خلال الموسم (0 = التكرار المعتاد)"><Input type="number" min={0} max={7} value={s.quota} onChange={(e) => setS({ ...s, quota: Math.max(0, Math.min(7, Number(e.target.value) || 0)) })} /></Field>
      <Field label="الأولوية عند التداخل"><Input type="number" value={s.rank} onChange={(e) => setS({ ...s, rank: Number(e.target.value) || 0 })} /></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}

function PlanDialog({ habit, onClose }: { habit: Habit; onClose: () => void }) {
  const service = useHabitsService();
  const [p, setP] = useState<HabitPlan>(habit.plan ?? { current: "", goal: "", minimum: null, stages: [{ id: "", target: targetOn(habit, localDate()), weeks: 2, criterion: "" }], stage: -1, stageSince: null, aids: "", reviewOn: null, paused: false });
  const [error, setError] = useState("");
  return (
    <Dialog open wide onClose={onClose} title="خطة البناء التدريجي" footer={<>{habit.plan && <Button variant="danger" className="me-auto" onClick={async () => { await service.savePlan(habit.id, null); onClose(); }}>حذف الخطة</Button>}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { try { await service.savePlan(habit.id, p); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="المستوى الحالي"><Input value={p.current} onChange={(e) => setP({ ...p, current: e.target.value })} /></Field>
        <Field label="المستوى المستهدف"><Input value={p.goal} onChange={(e) => setP({ ...p, goal: e.target.value })} /></Field>
        {habit.measure !== "binary" && <Field label="الحد الأدنى في الأيام الصعبة"><Input type="number" min={0} value={p.minimum ?? ""} onChange={(e) => setP({ ...p, minimum: Number(e.target.value) || null })} /></Field>}
      </div>
      <Group label="المراحل" hint="الانتقال بين المراحل بقرارك فقط. يظهر اقتراح عند استيفاء المدة بنسبة 80% على الأقل مع تسجيل كافٍ.">
        <div className="space-y-2">
          {p.stages.map((st, i) => (
            <div key={i} className="grid grid-cols-[auto_1fr_1fr_auto] items-center gap-2 sm:grid-cols-[auto_90px_90px_1fr_auto]">
              <span className="text-xs text-muted">{i + 1}</span>
              <Input type="number" min={1} aria-label={`معيار المرحلة ${i + 1}`} value={st.target} onChange={(e) => setP({ ...p, stages: p.stages.map((x, j) => (j === i ? { ...x, target: Number(e.target.value) || 0 } : x)) })} />
              <Input type="number" min={1} aria-label={`أسابيع المرحلة ${i + 1}`} value={st.weeks} onChange={(e) => setP({ ...p, stages: p.stages.map((x, j) => (j === i ? { ...x, weeks: Number(e.target.value) || 0 } : x)) })} />
              <Input aria-label={`معيار الانتقال ${i + 1}`} placeholder="متى تنتقل؟" className="col-span-3 sm:col-span-1" value={st.criterion} onChange={(e) => setP({ ...p, stages: p.stages.map((x, j) => (j === i ? { ...x, criterion: e.target.value } : x)) })} />
              <Button variant="ghost" size="icon" aria-label="حذف المرحلة" onClick={() => setP({ ...p, stages: p.stages.filter((_, j) => j !== i) })}><Icon name="close" className="size-4" /></Button>
            </div>
          ))}
          <Button size="sm" variant="subtle" onClick={() => setP({ ...p, stages: [...p.stages, { id: "", target: (p.stages.at(-1)?.target ?? 1) + (habit.measure === "duration" ? 10 : 5), weeks: 2, criterion: "" }] })}><Icon name="plus" className="size-3.5" />مرحلة</Button>
        </div>
      </Group>
      <Field label="طرق تسهيل الممارسة"><Textarea rows={2} value={p.aids} onChange={(e) => setP({ ...p, aids: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="مراجعة الخطة في"><Input type="date" value={p.reviewOn ?? ""} onChange={(e) => setP({ ...p, reviewOn: e.target.value || null })} /></Field>
        <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={p.paused} onChange={(e) => setP({ ...p, paused: e.target.checked })} />تعليق الخطة</label>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}

function TemplateDialog({ habit, onClose }: { habit: Habit; onClose: () => void }) {
  const service = useHabitsService();
  const [cat, setCat] = useState("self");
  const [done, setDone] = useState(false);
  return (
    <Dialog open onClose={onClose} title="حفظ كقالب" footer={done ? <Button onClick={onClose}>تم</Button> : <><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.saveAsTemplate(habit.id, cat); setDone(true); }}>حفظ</Button></>}>
      {done ? <p className="text-sm">حُفظ تعريف العادة كقالب. سجلات ممارستك لم تُنقل.</p> : (
        <Field label="التصنيف">
          <Select value={cat} onChange={(e) => setCat(e.target.value)}>
            {[["spirit", "الجانب الروحي"], ["learning", "التعلم والمعرفة"], ["self", "التطوير الشخصي"], ["health", "الصحة والنشاط"], ["talents", "المواهب والهوايات"], ["work", "العمل والتنظيم"], ["family", "العائلة والعلاقات"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </Select>
        </Field>
      )}
    </Dialog>
  );
}
