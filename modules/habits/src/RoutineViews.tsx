import { addDays, formatDay, localDate, startOfWeek, weekdayOf } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { BarChart, Button, Card, CardHeader, ChoiceChips, cn, Dialog, EmptyState, Icon, LineChart, Select, Stat, SwitchField } from "@life-os/ui";
import { useState } from "react";
import { useRoutineList, useRoutineService, useRoutinesData } from "./hooks";
import { progress, routineDay, routineOverlaps, routineStats, stepsFor, totalMinutes, variantsOn, weeklySessions, type FullRoutine, type FullSession } from "./routine";
import { SessionSummary } from "./RoutineRunner";
import { fmtMin, RoutineIcon, SessionBadge, toHHMM } from "./routineUi";
import { FLOW_LABEL } from "./types";

/* Routine views shared by the routine page, a routine's detail and Today. */

export function RecentSessions({ sessions, onRun }: { sessions: FullSession[]; onRun: (id: string) => void }) {
  if (!sessions.length) return null;
  return (
    <Card>
      <CardHeader title="آخر الجلسات" icon="history" />
      <ul className="divide-y divide-line/60">
        {sessions.map((s) => {
          const p = progress(s);
          return (
            <li key={s.id}>
              <button type="button" onClick={() => onRun(s.id)} className="flex w-full flex-wrap items-center gap-2 py-2 text-start text-sm hover:text-accent">
                <span className="w-28 text-xs text-muted">{formatDay(s.date, { weekday: true })}</span>
                <span className="flex-1">{s.snapshot.name}{s.snapshot.variant ? ` · ${s.snapshot.variant}` : ""}</span>
                <span className="text-xs text-muted">{p.done + p.partial}/{p.total}{s.endedAt ? ` · ${fmtMin(p.actualMin)}` : ""}</span>
                <SessionBadge status={s.status} />
              </button>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/* --------------------------------- today --------------------------------- */
/** Routines of a day: start, resume, "not today". Used on this page and on Today. */
export function TodayRoutines({ onRun, onOpen, compact }: { onRun: (id: string) => void; onOpen: (id: string) => void; compact?: boolean }) {
  const { data, service } = useRoutineList();
  const [start, setStart] = useState<FullRoutine | null>(null);
  if (!data) return null;
  const today = localDate();
  const items = data.routines
    .map((r) => ({ r, info: routineDay(r, data.sessions, today) }))
    .filter(({ info }) => info.due || info.sessions.length > 0 || (info.quota && info.quota.done < info.quota.times))
    .sort((a, b) => (a.r.preferredAt ?? (a.r.timeOfDay === "morning" ? 360 : a.r.timeOfDay === "evening" ? 1200 : 720)) - (b.r.preferredAt ?? (b.r.timeOfDay === "morning" ? 360 : b.r.timeOfDay === "evening" ? 1200 : 720)));
  const clashes = routineOverlaps(data.routines, data.sessions, today);
  const now = new Date().getHours() * 60 + new Date().getMinutes();
  const currentId = items.find(({ r, info }) => r.preferredAt != null && now >= r.preferredAt && now < r.preferredAt + totalMinutes(r.steps) && !info.sessions.some((s) => s.endedAt))?.r.id;

  const body = items.length === 0 ? (
    <p className="text-sm text-muted">لا روتين مجدول اليوم.{data.routines.some((r) => r.schedule.kind === "manual") ? " روتينات «عند الحاجة» تبدأها من صفحتها." : ""}</p>
  ) : (
    <ul className="space-y-2">
      {items.map(({ r, info }) => {
        const open = info.sessions.find((s) => s.status === "running" || s.status === "paused");
        const done = info.sessions.find((s) => s.endedAt || s.status === "skipped");
        const p = open ? progress(open) : done ? progress(done) : null;
        return (
          <li key={r.id} className={cn("flex flex-wrap items-center gap-3 rounded-2xl border border-line p-2.5", r.id === currentId && "border-accent/50 bg-accent/5")}>
            <RoutineIcon routine={r} size="sm" />
            <button type="button" onClick={() => onOpen(r.id)} className="min-w-0 flex-1 text-start">
              <span className="block text-sm font-medium">{r.name}{r.id === currentId && <span className="ms-1.5 text-[11px] text-accent">الآن</span>}</span>
              <span className="block text-[11px] text-muted">
                {r.preferredAt != null ? `${toHHMM(r.preferredAt)} · ` : ""}{fmtMin(totalMinutes(r.steps))}
                {info.quota ? ` · مرن ${info.quota.done}/${info.quota.times}` : ""}
                {p ? ` · ${p.done + p.partial} من ${p.total} خطوات` : ""}
              </span>
            </button>
            {open ? <Button size="sm" onClick={() => onRun(open.id)}><Icon name="play" className="size-3.5" />استئناف</Button>
              : done ? <button type="button" onClick={() => onRun(done.id)}><SessionBadge status={done.status} /></button>
              : (
                <span className="flex gap-1">
                  <Button size="sm" onClick={() => setStart(r)}><Icon name="play" className="size-3.5" />ابدأ</Button>
                  {!compact && info.due && <Button size="sm" variant="ghost" onClick={() => service.skipDay(r.id, today)}>ليس اليوم</Button>}
                </span>
              )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <Card>
      <CardHeader title="روتين اليوم" icon="sun" />
      {clashes.length > 0 && <p className="mb-2 rounded-xl bg-warn/10 px-3 py-2 text-xs">يتداخل وقت {clashes.map(([a, b]) => `«${a.name}» و«${b.name}»`).join("، ")}. اختر ما يناسبك؛ لن يُغيَّر شيء تلقائياً.</p>}
      {body}
      {start && <StartDialog routine={start} onClose={() => setStart(null)} onStarted={onRun} />}
    </Card>
  );
}

/** Starting a session: which version (when several apply, the person chooses) and whether to track time. */
export function StartDialog({ routine, onClose, onStarted }: { routine: FullRoutine; onClose: () => void; onStarted: (sessionId: string) => void }) {
  const service = useRoutineService();
  const today = localDate();
  const applying = variantsOn(routine, today);
  const [variantId, setVariantId] = useState<string>(applying.length === 1 ? applying[0]!.id : "");
  const [timer, setTimer] = useState(true);
  const [error, setError] = useState("");
  const [warn, setWarn] = useState<{ id: string; msg: string } | null>(null);
  const steps = stepsFor(routine, routine.variants.find((v) => v.id === variantId));
  const go = async () => {
    setError("");
    try {
      const { session, timerError } = await service.startSession(routine.id, { variantId: variantId || null, timer });
      if (timerError) setWarn({ id: session.id, msg: timerError });
      else { onClose(); onStarted(session.id); }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open onClose={onClose} title={`بدء «${routine.name}»`} footer={warn ? <Button onClick={() => { onClose(); onStarted(warn.id); }}>متابعة دون مؤقت</Button> : <><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={go} disabled={!steps.length}><Icon name="play" className="size-4" />ابدأ</Button></>}>
      {warn ? (
        <p className="text-sm">بدأت الجلسة، لكن لم يُشغَّل مؤقت تتبع الوقت: {warn.msg}. يمكنك إضافة مدتها إلى تتبع الوقت عند الانتهاء.</p>
      ) : (
        <div className="space-y-3">
          {routine.conditions && <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs">شروط البدء: {routine.conditions}</p>}
          {routine.variants.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-semibold">النسخة</p>
              {applying.length > 1 && <p className="mb-1 text-[11px] text-muted">تنطبق اليوم أكثر من نسخة؛ اختر ما يناسبك.</p>}
              <ChoiceChips value={variantId} onChange={setVariantId} items={[{ value: "", label: "الأساسية" }, ...routine.variants.map((v) => ({ value: v.id, label: `${v.name}${applying.some((a) => a.id === v.id) ? " ★" : ""}` }))]} />
            </div>
          )}
          <p className="text-sm">{steps.length} خطوات · {fmtMin(totalMinutes(steps))} · {FLOW_LABEL[routine.flow]}</p>
          <SwitchField checked={timer} onChange={setTimer} label="سجّل مدة الجلسة في تتبع الوقت (مؤقت واحد للجلسة كلها)" />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
      )}
    </Dialog>
  );
}

/* -------------------------------- history -------------------------------- */
export function HistoryView({ onRun, routineId }: { onRun: (id: string) => void; routineId?: string }) {
  const { data, idx } = useRoutinesData();
  const [picked, setRoutine] = useState("");
  const routine = routineId ?? picked;
  const [open, setOpen] = useState<string | null>(null);
  if (!data) return null;
  const list = data.sessions.filter((s) => !routine || s.routineId === routine);
  if (!list.length) return <Card><EmptyState icon="history" title="لا جلسات بعد" hint="كل جلسة تبدأها تُحفظ هنا بخطواتها كما كانت، ولا تتغير عند تعديل الروتين لاحقاً." /></Card>;
  return (
    <div className="space-y-3">
      {!routineId && <Select aria-label="الروتين" value={routine} onChange={(e) => setRoutine(e.target.value)} className="w-56">
        <option value="">كل الروتينات</option>
        {data.all.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
      </Select>}
      <p className="text-[11px] text-muted">اليوم الذي لا جلسة فيه لا يُعد فشلاً؛ يظهر هنا فقط ما سجلته.</p>
      <ul className="space-y-2">
        {list.slice(0, 200).map((s) => {
          const p = progress(s);
          return (
            <li key={s.id}>
              <Card className="p-3">
                <button type="button" onClick={() => setOpen(open === s.id ? null : s.id)} aria-expanded={open === s.id} className="flex w-full flex-wrap items-center gap-2 text-start text-sm">
                  <span className="w-28 text-xs text-muted">{formatDay(s.date, { weekday: true })}</span>
                  <span className="flex-1 font-medium">{s.snapshot.name}{s.snapshot.variant ? <span className="text-xs text-muted"> · {s.snapshot.variant}</span> : ""}</span>
                  <span className="text-xs text-muted">{p.done} مكتملة{p.partial ? ` · ${p.partial} جزئية` : ""}{p.skipped ? ` · ${p.skipped} متخطاة` : ""}{s.endedAt ? ` · ${fmtMin(p.actualMin)}` : ""}</span>
                  <SessionBadge status={s.status} />
                </button>
                {open === s.id && (
                  <div className="mt-3">
                    {s.endedAt || s.status === "skipped" ? <SessionSummary session={s} habits={data.habits} idx={idx} /> : <Button size="sm" onClick={() => onRun(s.id)}>فتح الجلسة</Button>}
                    {s.note && <p className="mt-2 text-xs text-muted">{s.note}</p>}
                  </div>
                )}
              </Card>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ------------------------------- analytics ------------------------------- */
export function RoutinesAnalytics({ onOpen, routineId }: { onOpen?: (id: string) => void; routineId?: string }) {
  const { data } = useRoutinesData();
  if (!data) return null;
  const today = localDate();
  const sessions = data.sessions.filter((s) => !routineId || s.routineId === routineId);
  const st = routineStats(sessions);
  if (!st.sessions) return <Card><EmptyState icon="chart" title="لا بيانات كافية بعد" hint="تظهر التحليلات بعد تسجيل جلسات فعلية. لا أرقام تقديرية ولا استنتاجات لم تسجلها." /></Card>;
  const from = addDays(startOfWeek(today), -7 * 11);
  const weekly = weeklySessions(sessions, from, 12, startOfWeek);
  const byWeekday = [0, 1, 2, 3, 4, 5, 6].map((wd) => sessions.filter((s) => s.startedAt && weekdayOf(s.date) === wd).length);
  const per = routineId ? [] : data.all.map((r) => ({ r, st: routineStats(sessions.filter((s) => s.routineId === r.id)) })).filter((x) => x.st.sessions);
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat tone="violet" icon="clock" label="جلسات مسجلة" value={st.sessions} delta={`${st.byStatus.completed} مكتملة · ${st.byStatus.partial + st.byStatus.ended} جزئية أو مبكرة`} />
        <Stat icon="check" label="الخطوات المطلوبة المنجزة" value={st.requiredRate === null ? "—" : `${st.requiredRate}%`} delta="من الجلسات المسجلة فقط" />
        <Stat icon="hourglass" label="متوسط المدة الفعلية" value={st.avgActual === null ? "—" : fmtMin(st.avgActual)} delta={st.avgPlanned === null ? "" : `مقابل ${fmtMin(st.avgPlanned)} مخططة`} />
        <Stat icon="history" label="الفرق عن المخطط" value={st.avgActual === null || st.avgPlanned === null ? "—" : `${st.avgActual - st.avgPlanned > 0 ? "+" : ""}${st.avgActual - st.avgPlanned} د`} delta="متوسط لكل جلسة" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="الجلسات أسبوعياً (12 أسبوعاً)" icon="chart" />
          <BarChart ariaLabel="عدد الجلسات في كل أسبوع" data={weekly.map((w) => ({ label: formatDay(w.week), value: w.sessions }))} />
        </Card>
        <Card>
          <CardHeader title="إنجاز الخطوات المطلوبة أسبوعياً" icon="trend" />
          <LineChart ariaLabel="نسبة الخطوات المطلوبة المنجزة أسبوعياً" min={0} max={100} data={weekly.filter((w) => w.requiredRate !== null).map((w) => ({ label: formatDay(w.week), value: w.requiredRate! }))} />
        </Card>
        <Card>
          <CardHeader title="الخطوات التي يتكرر تخطيها" icon="skip" />
          {st.skippedSteps.length ? (
            <ul className="space-y-1 text-sm">{st.skippedSteps.slice(0, 8).map((x) => <li key={x.title} className="flex justify-between gap-2"><span>{x.title}</span><span className="text-xs text-muted">{x.skipped} من {x.of}</span></li>)}</ul>
          ) : <p className="text-xs text-muted">لم تتخطَّ أي خطوة في الجلسات المسجلة.</p>}
          <p className="mt-2 text-[11px] text-muted">قد تحتاج خطوة يتكرر تخطيها إلى نقلها أو تقصيرها أو جعلها اختيارية — القرار لك.</p>
        </Card>
        <Card>
          <CardHeader title="أيام التنفيذ" icon="calendar" />
          <BarChart ariaLabel="الجلسات حسب يوم الأسبوع" data={[6, 0, 1, 2, 3, 4, 5].map((wd) => ({ label: ["أحد", "إثنين", "ثلاثاء", "أربعاء", "خميس", "جمعة", "سبت"][wd]!, value: byWeekday[wd]! }))} />
        </Card>
        {st.byVariant.length > 1 && (
          <Card>
            <CardHeader title="مقارنة النسخ" icon="layers" />
            <ul className="space-y-1 text-sm">{st.byVariant.map((v) => <li key={v.name} className="flex flex-wrap justify-between gap-2"><span>{v.name}</span><span className="text-xs text-muted">{v.sessions} جلسات · {v.avgActual === null ? "—" : fmtMin(v.avgActual)} · {v.requiredRate ?? "—"}%</span></li>)}</ul>
          </Card>
        )}
        {per.length > 1 && (
          <Card>
            <CardHeader title="حسب الروتين" icon="list" />
            <ul className="space-y-1 text-sm">{per.map(({ r, st: x }) => <li key={r.id} className="flex flex-wrap justify-between gap-2"><button type="button" className="hover:text-accent" onClick={() => onOpen?.(r.id)}>{r.name}</button><span className="text-xs text-muted">{x.sessions} جلسات · {x.requiredRate ?? "—"}% · {x.avgActual === null ? "—" : fmtMin(x.avgActual)}</span></li>)}</ul>
          </Card>
        )}
      </div>
      <p className="text-center text-[11px] text-muted">هذه الأرقام وصف لما سجلته، لا حكم عليك. أسباب عدم التنفيذ لا تُستنتج ما لم تكتبها في ملاحظاتك. <AppLink to="/reviews" className="text-accent">المراجعات</AppLink></p>
    </div>
  );
}
