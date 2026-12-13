import { addDays, formatDay, localDate, startOfWeek } from "@life-os/kernel";
import { useQueryParam } from "@life-os/kernel/react";
import { Button, Card, ChoiceChips, cn, EmptyState, Icon, Input, Select, Stat, useSortable } from "@life-os/ui";
import { useState } from "react";
import { useRoutinesData } from "./hooks";
import { ROUTINE_LIBRARY } from "./library";
import { progress, routineDay, scheduleText, totalMinutes, type FullRoutine } from "./routine";
import { RoutineBuilder, StepsPreview, type BuilderSource } from "./RoutineBuilder";
import { RoutineDetail } from "./RoutineDetail";
import { RoutineRunner } from "./RoutineRunner";
import { fmtMin, RoutineIcon, toHHMM } from "./routineUi";
import { HistoryView, RecentSessions, RoutinesAnalytics, TodayRoutines } from "./RoutineViews";
import { FLOW_LABEL, ROUTINE_STATUS_LABEL, TIME_OF_DAY_LABEL, type RoutineStatus } from "./types";

type RoutinesSub = "mine" | "today" | "templates" | "history" | "analytics";
const SUBS: { value: RoutinesSub; label: string }[] = [
  { value: "mine", label: "روتيناتي" },
  { value: "today", label: "روتين اليوم" },
  { value: "templates", label: "القوالب" },
  { value: "history", label: "سجل التنفيذ" },
  { value: "analytics", label: "التحليلات" },
];

/**
 * The routine section of «العادات والروتين» (ADR-0013). Sub-views and the
 * detail, builder and execution screens are query parameters of the same page,
 * so links from Today, the calendar and reminders land on the same session.
 */
export function RoutinesView() {
  const [view, setView] = useQueryParam("view");
  const [routineId, setRoutineId] = useQueryParam("routine");
  const [edit, setEdit] = useQueryParam("edit");
  const [from, setFrom] = useQueryParam("from");
  const [run, setRun] = useQueryParam("run");
  const { data } = useRoutinesData();
  if (!data) return <div className="h-40 animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;

  if (run) return <RoutineRunner sessionId={run} onExit={() => setRun(null)} />;
  if (edit) {
    const routine = edit === "new" ? undefined : data.all.find((r) => r.id === edit);
    const tpl = from?.startsWith("tpl:") ? data.templates.find((t) => t.id === from.slice(4)) : undefined;
    const lib = from?.startsWith("lib:") ? ROUTINE_LIBRARY.find((t) => t.id === from.slice(4)) : undefined;
    const source: BuilderSource = tpl ? { template: tpl } : lib ? { library: lib } : null;
    return <RoutineBuilder key={`${edit}:${from ?? ""}`} routine={routine} source={source} onCancel={() => { setEdit(null); setFrom(null); }} onDone={(id) => { setFrom(null); setEdit(null); setRoutineId(id); }} />;
  }
  if (routineId) return <RoutineDetail routineId={routineId} onBack={() => setRoutineId(null)} onEdit={() => setEdit(routineId)} onRun={setRun} />;

  const sub: RoutinesSub = SUBS.some((s) => s.value === view) ? (view as RoutinesSub) : "mine";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceChips value={sub} onChange={(v: RoutinesSub) => setView(v === "mine" ? null : v)} items={SUBS} />
        <Button size="sm" className="ms-auto" onClick={() => setEdit("new")}><Icon name="plus" className="size-4" />مصمم الروتين</Button>
      </div>
      {sub === "mine" && <Dashboard onOpen={setRoutineId} onRun={setRun} onNew={() => setEdit("new")} onTemplates={() => setView("templates")} />}
      {sub === "today" && <TodayRoutines onRun={setRun} onOpen={setRoutineId} />}
      {sub === "templates" && <TemplatesView onUse={(src) => { setFrom(src); setEdit("new"); }} />}
      {sub === "history" && <HistoryView onRun={setRun} />}
      {sub === "analytics" && <RoutinesAnalytics onOpen={setRoutineId} />}
    </div>
  );
}

/* ------------------------------- dashboard ------------------------------- */
function Dashboard({ onOpen, onRun, onNew, onTemplates }: { onOpen: (id: string) => void; onRun: (id: string) => void; onNew: () => void; onTemplates: () => void }) {
  const { data, service } = useRoutinesData();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"current" | RoutineStatus>("current");
  const sort = useSortable(data?.routines.map((r) => r.id) ?? [], (ids) => void service.reorderRoutines(ids), "routines");
  if (!data) return null;
  const today = localDate();
  const open = data.sessions.filter((s) => s.status === "running" || s.status === "paused");
  const weekFrom = startOfWeek(today);
  const week = data.sessions.filter((s) => s.date >= weekFrom && s.date <= today && s.startedAt);
  const plannedWeek = data.routines.reduce((t, r) => {
    let m = 0;
    for (let d = weekFrom; d <= today; d = addDays(d, 1)) if (routineDay(r, data.sessions, d).due) m += totalMinutes(r.steps);
    return t + m;
  }, 0);
  const actualWeek = week.reduce((t, s) => t + (s.endedAt ? progress(s).actualMin : 0), 0);
  const list = (status === "current" ? data.routines : data.all.filter((r) => r.status === status)).filter((r) => !q || `${r.name} ${r.kind} ${r.description}`.includes(q));
  const byId = new Map(list.map((r) => [r.id, r]));
  const ordered = status === "current" && !q ? sort.order.map((id) => byId.get(id)).filter((r): r is FullRoutine => !!r) : list;
  const favorites = data.routines.filter((r) => r.favorite);
  const seasonal = data.routines.filter((r) => r.periodId || r.endDate);

  if (!data.all.length) {
    return (
      <Card>
        <EmptyState icon="clock" title="صمّم روتينك الأول" hint="الروتين مجموعة مرتبة من عاداتك ومهامك وأنشطتك. ابدأ من الصفر، أو من قالب جاهز تعدّله كما تشاء — لا يُضاف شيء دون اختيارك." />
        <div className="flex justify-center gap-2">
          <Button onClick={onNew}><Icon name="plus" className="size-4" />روتين جديد</Button>
          <Button variant="subtle" onClick={onTemplates}>من قالب</Button>
        </div>
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      {open.map((s) => (
        <Card key={s.id} className="flex flex-wrap items-center gap-3 border-accent/40">
          <Icon name={s.status === "paused" ? "pause" : "play"} className="size-5 text-accent" />
          <p className="flex-1 text-sm"><span className="font-semibold">{s.snapshot.name}</span> · {s.status === "paused" ? "متوقفة مؤقتاً" : "قيد التنفيذ"} · {progress(s).done + progress(s).partial} من {s.snapshot.steps.length}{s.date !== today ? ` · بدأت ${formatDay(s.date, { weekday: true })}` : ""}</p>
          <Button size="sm" onClick={() => onRun(s.id)}>استئناف</Button>
        </Card>
      ))}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat tone="violet" icon="clock" label="جلسات هذا الأسبوع" value={week.length} delta={`${data.routines.length} روتين نشط`} />
        <Stat icon="hourglass" label="المدة المخططة للأيام الماضية" value={fmtMin(plannedWeek)} delta="من بداية الأسبوع حتى اليوم" />
        <Stat icon="history" label="المدة المسجلة فعلياً" value={fmtMin(actualWeek)} delta="للجلسات المنتهية" />
      </div>
      <TodayRoutines onRun={onRun} onOpen={onOpen} compact />
      {favorites.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-muted">المفضلة:</span>
          {favorites.map((r) => <button key={r.id} type="button" onClick={() => onOpen(r.id)} className="flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs hover:border-accent"><Icon name="star" className="size-3 text-accent" />{r.name}</button>)}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في الروتينات…" aria-label="بحث في الروتينات" className="min-w-40 flex-1" />
        <Select aria-label="حالة الروتين" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-40">
          <option value="current">الحالية</option>
          {(Object.keys(ROUTINE_STATUS_LABEL) as RoutineStatus[]).map((s) => <option key={s} value={s}>{ROUTINE_STATUS_LABEL[s]}</option>)}
        </Select>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        {ordered.map((r) => {
          const info = routineDay(r, data.sessions, today);
          const last = data.sessions.find((s) => s.routineId === r.id && s.startedAt);
          return (
            <Card key={r.id} {...(status === "current" && !q ? sort.item(r.id) : {})} className={cn("flex items-start gap-3 transition-opacity", sort.draggingId === r.id && "opacity-50")}>
              {status === "current" && !q && <span {...sort.handle(r.id, `اسحب «${r.name}»`)} className="mt-2 text-faint hover:text-ink"><Icon name="grip" className="size-4" /></span>}
              <button type="button" onClick={() => onOpen(r.id)} className="flex min-w-0 flex-1 items-start gap-3 text-start">
                <RoutineIcon routine={r} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 font-semibold">{r.name}{r.favorite && <Icon name="star" className="size-3 text-accent" />}</span>
                  <span className="block text-xs text-muted">{[r.kind, scheduleText(r.schedule), r.preferredAt != null ? toHHMM(r.preferredAt) : TIME_OF_DAY_LABEL[r.timeOfDay], `${r.steps.length} خطوات`, fmtMin(totalMinutes(r.steps))].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 block text-[11px] text-muted">
                    {r.status !== "active" ? ROUTINE_STATUS_LABEL[r.status] : info.due ? "مجدول اليوم" : info.quota ? `${info.quota.done} من ${info.quota.times} ${info.quota.per === "week" ? "هذا الأسبوع" : "هذا الشهر"}` : info.manual ? "عند الحاجة" : "ليس اليوم"}
                    {last ? ` · آخر جلسة ${formatDay(last.date, { weekday: true })}` : ""}
                    {seasonal.includes(r) && r.endDate ? ` · حتى ${formatDay(r.endDate)}` : ""}
                  </span>
                </span>
              </button>
            </Card>
          );
        })}
        {!ordered.length && <p className="text-sm text-muted">لا روتينات بهذه الحالة.</p>}
      </div>
      <RecentSessions sessions={data.sessions.filter((s) => s.startedAt).slice(0, 5)} onRun={onRun} />
    </div>
  );
}

/* ------------------------------- templates ------------------------------- */
function TemplatesView({ onUse }: { onUse: (from: string) => void }) {
  const { data, service } = useRoutinesData();
  const [show, setShow] = useState<string | null>(null);
  if (!data) return null;
  const all = [
    ...data.templates.map((t) => ({ key: `tpl:${t.id}`, own: t.id, name: t.name, description: t.description, kind: t.kind, flow: t.flow, steps: t.steps })),
    ...ROUTINE_LIBRARY.map((t) => ({ key: `lib:${t.id}`, own: null as string | null, name: t.name, description: t.description, kind: t.kind, flow: t.flow, steps: t.steps.map((s, i) => ({ ...s, id: `${t.id}-${i}` })) })),
  ];
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">القالب نقطة بداية: يُفتح في المصمم لتعدّله وتربط خطواته بعاداتك ومهامك الموجودة. لا يُنشأ شيء قبل الحفظ، ولا تُنقل أي سجلات.</p>
      <div className="grid gap-3 md:grid-cols-2">
        {all.map((t) => (
          <Card key={t.key}>
            <div className="mb-2 flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{t.name}{t.own && <span className="ms-1.5 text-[11px] text-accent">قالبي</span>}</p>
                <p className="text-xs text-muted">{[t.kind, FLOW_LABEL[t.flow], `${t.steps.length} خطوات`, fmtMin(totalMinutes(t.steps))].filter(Boolean).join(" · ")}</p>
                {t.description && <p className="mt-1 text-xs">{t.description}</p>}
              </div>
            </div>
            {show === t.key && <div className="mb-2"><StepsPreview steps={t.steps} /></div>}
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => onUse(t.key)}>استخدمه</Button>
              <Button size="sm" variant="ghost" aria-expanded={show === t.key} onClick={() => setShow(show === t.key ? null : t.key)}>{show === t.key ? "إخفاء الخطوات" : "عرض الخطوات"}</Button>
              {t.own && <Button size="sm" variant="ghost" onClick={() => service.copyRoutineTemplate(t.own!)}><Icon name="copy" className="size-3.5" />نسخ</Button>}
              {t.own && <Button size="sm" variant="ghost" onClick={() => service.archiveRoutineTemplate(t.own!)}><Icon name="archive" className="size-3.5" />أرشفة</Button>}
            </div>
          </Card>
        ))}
      </div>
      <p className="text-xs text-muted">لتعديل قالبك: أنشئ منه روتيناً، عدّله، ثم احفظه قالباً من صفحة الروتين («حفظ كقالب»).</p>
    </div>
  );
}

