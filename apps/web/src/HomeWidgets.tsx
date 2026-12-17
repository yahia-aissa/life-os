import { addDays, formatDay, formatTime, localDate, type Metric, type WidgetProps } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, cn, Icon, Input, Progress, Select, Stat, type Tone } from "@life-os/ui";
import { useState } from "react";

/**
 * The home page's own widgets (ADR-0022). They compute nothing: every number
 * and item comes from the modules through the kernel (metrics, agenda,
 * commands), so a change anywhere shows here at once and vice versa.
 */

/** Modules whose day items already have their own Today widgets. */
const OWN_WIDGETS = new Set(["planning", "calendar", "habits"]);

const fmt = (m: Metric) => (m.value === null ? "—" : m.format === "percent" ? `${m.value}%` : m.format === "hours" ? `${m.value} س` : m.format === "score" ? m.value.toFixed(1).replace(/\.0$/, "") : String(m.value));

/* ---------------------------------- pulse --------------------------------- */
function Tile({ to, tone, icon, label, value, note, progress, loading }: { to: string; tone: Tone; icon: string; label: string; value: React.ReactNode; note: string; progress?: number | null; loading: boolean }) {
  return (
    <AppLink to={to} className="block rounded-3xl transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.99]">
      <Stat tone={tone} icon={icon} label={label} value={loading ? <span aria-label="يحمّل" className="inline-block h-7 w-16 animate-pulse rounded-lg bg-white/25" /> : value} delta={loading ? "\u00a0" : note} className="h-full">
        {progress != null && <Progress value={progress} tone="tile" />}
      </Stat>
    </AppLink>
  );
}

/** The day in four numbers, read from the modules' metrics and agenda. */
export function PulseWidget({ date, isToday }: WidgetProps) {
  const kernel = useKernel();
  const p = useLiveQuery(async () => {
    // same count as the tasks widget: open tasks due that day (and before, for today) plus those finished that day
    const [agenda, report] = await Promise.all([kernel.agenda(isToday ? "0000-01-01" : date, date), kernel.metrics(date, date)]);
    const open = agenda.filter((a) => a.ref?.type === "task" && !a.done).length;
    const metric = (id: string) => report.metrics.find((m) => m.id === id)?.value ?? null;
    const done = metric("tasks-done") ?? 0;
    return { tasksDone: done, tasksTotal: open + done, habits: metric("habits-rate"), goals: metric("goals-progress"), mood: metric("journal-mood") };
  }, [kernel, date, isToday]);
  return (
    <section aria-label="ملخص اليوم" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Tile loading={!p} to="/tasks" tone="amber" icon="tasks" label={isToday ? "مهام اليوم" : "مهام اليوم المختار"} value={p && p.tasksTotal > 0 ? <bdi dir="ltr">{p.tasksDone}/{p.tasksTotal}</bdi> : "—"} note={!p || p.tasksTotal === 0 ? "لا مهام مجدولة" : p.tasksDone === p.tasksTotal ? "أنجزتها كلها" : `بقي ${p.tasksTotal - p.tasksDone}`} progress={p && p.tasksTotal > 0 ? (p.tasksDone / p.tasksTotal) * 100 : null} />
      <Tile loading={!p} to="/habits" tone="violet" icon="habits" label="العادات" value={p?.habits != null ? <bdi dir="ltr">{p.habits}%</bdi> : "—"} note={p?.habits != null ? "التزامك بعادات اليوم" : "لا عادات مستحقة"} progress={p?.habits} />
      <Tile loading={!p} to="/goals" tone="sky" icon="goals" label="الأهداف" value={p?.goals != null ? <bdi dir="ltr">{p.goals}%</bdi> : "—"} note={p?.goals != null ? "متوسط تقدم أهدافك النشطة" : "حدّد هدفك الأول"} progress={p?.goals} />
      <Tile loading={!p} to="/journal" tone="rose" icon="heart" label="المزاج" value={p?.mood != null ? <bdi dir="ltr">{p.mood.toFixed(1).replace(/\.0$/, "")}<span className="text-lg opacity-75"> / 5</span></bdi> : "—"} note={p?.mood != null ? "كما سجّلته في يومياتك" : "سجّل مزاجك في اليوميات"} />
    </section>
  );
}

/* ------------------------------ quick actions ----------------------------- */
/** Quick add through the modules' own commands (the same ones as Ctrl+K). */
export function QuickActionsWidget() {
  const kernel = useKernel();
  const commands = kernel.commands();
  const withText = commands.filter((c) => c.needsText);
  const [cmd, setCmd] = useState(withText[0] ? `${withText[0].moduleId}:${withText[0].id}` : "");
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const chosen = withText.find((c) => `${c.moduleId}:${c.id}` === cmd);
  const run = async () => {
    if (!chosen || !text.trim()) return;
    setMsg("");
    try { const r = await chosen.run({ text: text.trim() }); setText(""); setMsg(typeof r === "string" ? r : `تمت الإضافة: ${chosen.label}`); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Card>
      <CardHeader title="إضافة سريعة" icon="plus" />
      {withText.length ? (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run(); }}>
          <Select aria-label="نوع العنصر" value={cmd} onChange={(e) => setCmd(e.target.value)} className="w-36">{withText.map((c) => <option key={`${c.moduleId}:${c.id}`} value={`${c.moduleId}:${c.id}`}>{c.label}</option>)}</Select>
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب ثم Enter" aria-label="نص العنصر" className="min-w-40 flex-1" />
          <Button type="submit" disabled={!text.trim()}>إضافة</Button>
        </form>
      ) : <p className="text-xs text-muted">لا أوامر سريعة متاحة.</p>}
      {msg && <p role="status" className="mt-2 text-xs text-muted">{msg}</p>}
      <div className="mt-3 flex flex-wrap gap-2 text-xs">
        {commands.filter((c) => !c.needsText).slice(0, 4).map((c) => <Button key={`${c.moduleId}:${c.id}`} size="sm" variant="subtle" onClick={() => void c.run({ text: "" })}><Icon name={c.icon} className="size-3.5" />{c.label}</Button>)}
        <span className="self-center text-muted">تسجيل الإنجاز من بطاقات المهام والعادات والقرآن مباشرة.</span>
      </div>
    </Card>
  );
}

/* ----------------------------- from your modules -------------------------- */
/** What other modules have on the chosen day (occasions, dues, deadlines…), from their agenda. */
export function ElsewhereWidget({ date }: WidgetProps) {
  const kernel = useKernel();
  const items = useLiveQuery(async () => (await kernel.agenda(date, date)).filter((a) => !OWN_WIDGETS.has(a.moduleId ?? "")), [kernel, date]);
  const name = (id?: string) => kernel.modules.find((m) => m.id === id)?.name ?? "";
  return (
    <Card>
      <CardHeader title="من وحداتك" icon="layers" />
      {items === undefined ? <p className="text-xs text-muted">…</p> : items.length ? (
        <ul className="space-y-1.5">{items.map((a) => (
          <li key={a.key} className="flex items-center gap-2 text-sm">
            <Icon name={a.icon} className="size-4 text-muted" />
            <AppLink to={a.path} className={cn("min-w-0 flex-1 truncate hover:text-accent", a.done && "text-muted line-through")}>{a.title}</AppLink>
            {a.start !== undefined && <span className="text-xs tabular-nums text-muted">{formatTime(a.start)}</span>}
            <span className="text-[11px] text-faint">{name(a.moduleId)}</span>
          </li>
        ))}</ul>
      ) : <p className="text-xs text-muted">لا شيء مستحق من الوحدات الأخرى في هذا اليوم.</p>}
    </Card>
  );
}

/* ------------------------------- day summary ------------------------------ */
/** The day's achievements as the modules report them (the same numbers as reviews). */
export function DaySummaryWidget({ date }: WidgetProps) {
  const kernel = useKernel();
  const report = useLiveQuery(() => kernel.metrics(date, date), [kernel, date]);
  const shown = (report?.metrics ?? []).filter((m) => m.value !== null && m.value !== 0);
  return (
    <Card>
      <CardHeader title="حصيلة اليوم" icon="check" />
      {!report ? <p className="text-xs text-muted">…</p> : shown.length || report.highlights.length ? (
        <>
          {report.highlights.length > 0 && <ul className="mb-2 space-y-1 text-sm">{report.highlights.map((h) => <li key={h} className="flex gap-2"><Icon name="sparkles" className="size-4 text-accent" />{h}</li>)}</ul>}
          <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">{shown.map((m) => <li key={`${m.moduleId}:${m.id}`} className="flex justify-between gap-2"><span className="truncate text-muted">{m.label}</span><span className="tabular-nums">{fmt(m)}</span></li>)}</ul>
        </>
      ) : <p className="text-xs text-muted">لم يُسجَّل شيء بعد في هذا اليوم.</p>}
    </Card>
  );
}

/* ----------------------------- overview widgets --------------------------- */
function MetricRows({ list, before }: { list: (Metric & { moduleId: string })[]; before?: (Metric & { moduleId: string })[] }) {
  return (
    <ul className="space-y-1.5 text-sm">{list.map((m) => {
      const prev = before?.find((x) => x.id === m.id && x.moduleId === m.moduleId);
      const d = prev && prev.value !== null && m.value !== null ? Math.round((m.value - prev.value) * 10) / 10 : null;
      return (
        <li key={`${m.moduleId}:${m.id}`} className="flex items-center gap-2">
          <Icon name={m.icon} className="size-4 text-muted" />
          <span className="min-w-0 flex-1 truncate">{m.label}</span>
          <span className="font-semibold tabular-nums">{fmt(m)}</span>
          {d !== null && d !== 0 && <span className="w-14 text-end text-[11px] tabular-nums text-muted"><bdi dir="ltr">{d > 0 ? "+" : ""}{d}</bdi></span>}
        </li>
      );
    })}</ul>
  );
}
const previousOf = (p: WidgetProps["period"]) => {
  const days = Math.round((new Date(`${p.to}T12:00:00Z`).getTime() - new Date(`${p.from}T12:00:00Z`).getTime()) / 86_400_000) + 1;
  return { from: addDays(p.from, -days), to: addDays(p.from, -1) };
};

/** Goals and habits over the chosen period, against the period before — from their modules' metrics. */
export function PeriodProgressWidget({ period }: WidgetProps) {
  const kernel = useKernel();
  const data = useLiveQuery(async () => {
    const [cur, before] = await kernel.metricsMany([period, previousOf(period)]);
    const pick = (r: typeof cur) => r!.metrics.filter((m) => (m.moduleId === "goals" || m.moduleId === "habits") && m.value !== null);
    return { cur: pick(cur), before: pick(before) };
  }, [kernel, period.from, period.to]);
  return (
    <Card>
      <CardHeader title={`تقدم الأهداف والعادات — ${period.label}`} icon="goals" />
      {!data ? <p className="text-xs text-muted">…</p> : data.cur.length ? <><MetricRows list={data.cur} before={data.before} /><p className="mt-2 text-[11px] text-muted">الفرق مقارنة بالفترة السابقة بالطول نفسه.</p></> : <p className="text-xs text-muted">لا أهداف أو عادات تُقاس في هذه الفترة.</p>}
    </Card>
  );
}

/** Every other module's numbers for the period (learning, Quran, finance…), grouped by module. */
export function ModulesSummaryWidget({ period }: WidgetProps) {
  const kernel = useKernel();
  const report = useLiveQuery(() => kernel.metrics(period.from, period.to), [kernel, period.from, period.to]);
  const groups = new Map<string, (Metric & { moduleId: string })[]>();
  for (const m of report?.metrics ?? []) if (!["goals", "habits", "planning"].includes(m.moduleId) && m.value !== null && m.value !== 0) groups.set(m.moduleId, [...(groups.get(m.moduleId) ?? []), m]);
  return (
    <Card>
      <CardHeader title={`نشاط الوحدات — ${period.label}`} icon="chart" />
      {!report ? <p className="text-xs text-muted">…</p> : groups.size ? (
        <div className="grid gap-4 sm:grid-cols-2">{[...groups].map(([id, list]) => (
          <div key={id}><p className="mb-1 text-xs font-semibold text-muted">{kernel.modules.find((m) => m.id === id)?.name ?? id}</p><MetricRows list={list} /></div>
        ))}</div>
      ) : <p className="text-xs text-muted">لا نشاط مسجل في هذه الفترة.</p>}
    </Card>
  );
}

/** Appointments and dated items of the coming two weeks (from every module's agenda; tasks have their own page). */
export function UpcomingWidget() {
  const kernel = useKernel();
  const today = localDate();
  const items = useLiveQuery(async () => (await kernel.agenda(addDays(today, 1), addDays(today, 14))).filter((a) => a.ref?.type !== "task" && !a.done && a.moduleId !== "habits"), [kernel, today]);
  return (
    <Card>
      <CardHeader title="القادم خلال أسبوعين" icon="calendar" action={<AppLink to="/calendar?view=agenda" className="text-xs text-accent">التقويم</AppLink>} />
      {items === undefined ? <p className="text-xs text-muted">…</p> : items.length ? (
        <ul className="space-y-1.5">{items.slice(0, 10).map((a) => (
          <li key={a.key} className="flex items-center gap-2 text-sm">
            <span className="w-24 shrink-0 text-xs text-muted">{formatDay(a.date, { weekday: true })}</span>
            <Icon name={a.icon} className="size-4 text-muted" />
            <AppLink to={a.path} className="min-w-0 flex-1 truncate hover:text-accent">{a.title}</AppLink>
            {a.start !== undefined && <Badge>{formatTime(a.start)}</Badge>}
          </li>
        ))}</ul>
      ) : <p className="text-xs text-muted">لا مواعيد في الأسبوعين القادمين.</p>}
    </Card>
  );
}
