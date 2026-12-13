import { formatDay, localDate } from "@life-os/kernel";
import { AreaOptions, useAreas, useLiveQuery, useQueryParam } from "@life-os/kernel/react";
import { AutoSaveTextarea, Button, Card, cn, EmptyState, Icon, Input, PageHeader, Select, Stat, Tabs, useSortable } from "@life-os/ui";
import { useMemo, useState } from "react";
import { CompleteDialog, GoalDialog, MoveDialog, type GoalDefaults } from "./dialogs";
import { childLevel, descendants } from "./engine";
import { GoalDetail } from "./GoalDetail";
import { DEFAULT_PREFS, useGoalsData, useGoalsService, usePref, type GoalsData, type ViewPrefs } from "./hooks";
import { PeriodsView } from "./PeriodsView";
import { currentPeriod, periodId, resolvePeriod, seasonsIn, shiftPeriod, subPeriods, type Period, type PeriodScope } from "./periods";
import { dashboard, DEFAULT_FILTERS, filterGoals, sortGoals, type SortKey, type ViewMode } from "./query";
import { ReportsView } from "./ReportsView";
import { LEVELS, PRIORITY_LABEL, STATUSES, type Goal, type PeriodKind, type PeriodRow } from "./types";
import { GoalProgress, SectionTitle, StatusBadge } from "./ui";
import { GoalCard, GridView, KanbanView, ListView, TimelineView, TreeView, type ViewProps } from "./views";

type PageTab = "overview" | "goals" | "periods" | "reports";
const PAGE_TABS: { value: PageTab; label: string }[] = [
  { value: "overview", label: "لوحة الأهداف" },
  { value: "goals", label: "كل الأهداف" },
  { value: "periods", label: "الفترات والمراجعات" },
  { value: "reports", label: "التقارير" },
];
const VIEW_MODES: { value: ViewMode; label: string; icon: string }[] = [
  { value: "grid", label: "بطاقات", icon: "grid" },
  { value: "list", label: "قائمة", icon: "list" },
  { value: "tree", label: "شجرة", icon: "layers" },
  { value: "kanban", label: "لوحة الحالات", icon: "tasks" },
  { value: "timeline", label: "خط زمني", icon: "calendar" },
];
const SORTS: { value: SortKey; label: string }[] = [
  { value: "order", label: "الترتيب اليدوي" },
  { value: "priority", label: "الأولوية" },
  { value: "dueDate", label: "الموعد" },
  { value: "progress", label: "التقدم" },
  { value: "title", label: "الاسم" },
  { value: "updated", label: "آخر تعديل" },
];
const KIND_TABS: { value: PeriodKind | "all"; label: string }[] = [
  { value: "all", label: "الكل" },
  { value: "year", label: "سنة" },
  { value: "quarter", label: "فصل" },
  { value: "season", label: "موسم" },
  { value: "month", label: "شهر" },
  { value: "week", label: "أسبوع" },
];

export function GoalsPage() {
  const { data } = useGoalsData();
  const [id, setId] = useQueryParam("id");
  const [tabParam, setTab] = useQueryParam("tab");
  const [periodParam, setPeriod] = useQueryParam("period");
  const [root, setRoot] = useQueryParam("root");
  const [viewParam, setViewParam] = useQueryParam("view");
  const [stored, setPrefs] = usePref<ViewPrefs>("view", DEFAULT_PREFS);
  const linkedView = VIEW_MODES.find((m) => m.value === viewParam)?.value;
  // a link may ask for a view (e.g. the sidebar's "شجرة الأهداف"); choosing another view clears it
  const prefs: ViewPrefs = { ...DEFAULT_PREFS, ...stored, ...(linkedView ? { mode: linkedView } : {}), filters: { ...DEFAULT_FILTERS, ...stored.filters } };
  const savePrefs = (p: ViewPrefs) => {
    setPrefs(p);
    if (viewParam && p.mode !== linkedView) setViewParam(null);
  };
  const [dialog, setDialog] = useState<{ type: "new"; defaults?: GoalDefaults } | { type: "move" | "complete"; goal: Goal } | null>(null);

  if (!data) return null;
  if (id) return <div className="mx-auto max-w-5xl"><GoalDetail key={id} goalId={id} data={data} initialTab={tabParam} onBack={() => { setId(null); setTab(null); }} onOpen={(x) => { setTab(null); setId(x); }} /></div>;

  const tab: PageTab = PAGE_TABS.some((t) => t.value === tabParam) ? (tabParam as PageTab) : "overview";
  const pid = periodParam === "all" ? null : periodParam ?? currentPeriod("year");
  const period = resolvePeriod(pid, data.seasons);
  const open = (goalId: string) => { setTab(null); setId(goalId); };
  const newGoal = (defaults?: GoalDefaults) => setDialog({ type: "new", defaults });
  const defaultsForPeriod = (): GoalDefaults => (period ? { periodId: period.id, level: ({ year: "annual", quarter: "quarterly", season: "seasonal", month: "monthly", week: "weekly" } as const)[period.kind] } : {});

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="الأهداف"
        subtitle="من رؤية الحياة إلى خطوة هذا الأسبوع — شجرة واحدة مترابطة."
        action={<Button onClick={() => newGoal(defaultsForPeriod())}><Icon name="plus" className="size-4" />هدف جديد</Button>}
      />
      <div className="mb-4 overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => setTab(v === "overview" ? null : v)} items={PAGE_TABS} /></div>

      {tab !== "reports" && (
        <PeriodNavigator period={period} seasons={data.seasons} onChange={(x) => setPeriod(x ?? "all")} scope={prefs.filters.scope} onScope={(scope) => savePrefs({ ...prefs, filters: { ...prefs.filters, scope } })} />
      )}

      {tab === "overview" && <Overview data={data} period={period} prefs={prefs} setPrefs={savePrefs} onOpen={open} onNew={() => newGoal(defaultsForPeriod())} onShowAll={(patch) => { savePrefs({ ...prefs, filters: { ...prefs.filters, ...patch } }); setTab("goals"); }} />}
      {tab === "goals" && (
        <GoalsBrowser
          data={data}
          period={period}
          prefs={prefs}
          setPrefs={savePrefs}
          rootId={root}
          onFocusBranch={setRoot}
          onOpen={open}
          onAddChild={(g) => newGoal({ parentId: g.id, areaId: g.areaId, level: childLevel(g) })}
          onMove={(g) => setDialog({ type: "move", goal: g })}
          onComplete={(g) => setDialog({ type: "complete", goal: g })}
        />
      )}
      {tab === "periods" && <PeriodsView data={data} period={period} onOpen={open} onPeriod={(x) => setPeriod(x)} />}
      {tab === "reports" && <ReportsView data={data} onOpen={open} />}

      {dialog?.type === "new" && <GoalDialog defaults={dialog.defaults} goals={data.goals} seasons={data.seasons} onClose={() => setDialog(null)} onSaved={(x) => !dialog.defaults?.parentId && open(x)} />}
      {dialog?.type === "move" && <MoveDialog goal={dialog.goal} goals={data.goals} seasons={data.seasons} onClose={() => setDialog(null)} />}
      {dialog?.type === "complete" && <CompleteDialog goal={dialog.goal} onClose={() => setDialog(null)} />}
    </div>
  );
}

/* ----------------------------- period navigator ----------------------------- */
function parentPeriod(p: Period): string | null {
  if (p.kind === "week") return periodId("month", p.start);
  if (p.kind === "month") return periodId("quarter", p.start);
  if (p.kind === "quarter") return periodId("year", p.start);
  if (p.kind === "season") return periodId("year", p.start);
  return null;
}

function PeriodNavigator({ period, seasons, onChange, scope, onScope }: { period?: Period; seasons: PeriodRow[]; onChange: (id: string | null) => void; scope: PeriodScope; onScope: (s: PeriodScope) => void }) {
  const today = localDate();
  const pickKind = (k: PeriodKind | "all") => {
    if (k === "all") return onChange(null);
    if (k === "season") {
      const s = seasons.find((x) => x.start <= today && x.end >= today) ?? seasons.find((x) => x.end >= today) ?? seasons.at(-1);
      return onChange(s ? s.id : null);
    }
    onChange(currentPeriod(k));
  };
  const up = period ? parentPeriod(period) : null;
  const subs = period ? [...subPeriods(period.id).map((x) => resolvePeriod(x, seasons)!), ...(period.kind !== "season" && period.kind !== "week" ? seasonsIn(period, seasons).map((s) => resolvePeriod(s.id, seasons)!) : [])] : [];
  const seasonIdx = period?.kind === "season" ? seasons.findIndex((s) => s.id === period.id) : -1;
  const step = (n: number) => {
    if (!period) return;
    if (period.kind === "season") {
      const next = seasons[seasonIdx + n];
      if (next) onChange(next.id);
    } else onChange(shiftPeriod(period.id, n));
  };
  const isCurrent = period && period.start <= today && period.end >= today;
  return (
    <Card className="mb-5 p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="نوع الفترة">
          {KIND_TABS.map((k) => {
            const on = (period?.kind ?? "all") === k.value;
            return (
              <button key={k.value} type="button" role="tab" aria-selected={on} onClick={() => pickKind(k.value)} className={cn("shrink-0 rounded-xl px-3 py-1.5 text-xs transition-colors", on ? "bg-accent text-on-accent" : "text-muted hover:bg-surface-2 hover:text-ink")}>
                {k.label}
              </button>
            );
          })}
        </div>
        {period && (
          <div className="ms-auto flex items-center gap-1">
            <Button variant="ghost" size="icon" className="size-8" aria-label="الفترة السابقة" disabled={period.kind === "season" && seasonIdx <= 0} onClick={() => step(-1)}><Icon name="chevron-start" className="size-4" /></Button>
            <span className="min-w-36 text-center text-sm font-semibold">{period.label}</span>
            <Button variant="ghost" size="icon" className="size-8" aria-label="الفترة التالية" disabled={period.kind === "season" && seasonIdx >= seasons.length - 1} onClick={() => step(1)}><Icon name="chevron-end" className="size-4" /></Button>
            {!isCurrent && period.kind !== "season" && <Button size="sm" variant="ghost" onClick={() => onChange(currentPeriod(period.kind as Exclude<PeriodKind, "season">))}>الحالية</Button>}
          </div>
        )}
      </div>
      {period && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3 text-xs">
          {up && <button type="button" onClick={() => onChange(up)} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-muted hover:text-ink"><Icon name="arrow-up" className="size-3" />{resolvePeriod(up, seasons)?.label}</button>}
          {subs.map((s) => (
            <button key={s.id} type="button" onClick={() => onChange(s.id)} className={cn("rounded-full px-2.5 py-1 hover:bg-surface-2", s.start <= today && s.end >= today ? "bg-accent/10 text-accent" : "text-muted", s.kind === "season" && "border border-dashed border-line")}>
              {s.kind === "week" ? `${formatDay(s.start)}` : s.label}
            </button>
          ))}
          <span className="ms-auto flex items-center gap-1 text-muted">
            <span className="hidden sm:inline">يشمل:</span>
            <select aria-label="نطاق الفترة" value={scope} onChange={(e) => onScope(e.target.value as PeriodScope)} className="rounded-lg border border-line bg-panel px-2 py-1 text-xs">
              <option value="own">أهداف هذه الفترة فقط</option>
              <option value="nested">وما بداخلها من فترات</option>
              <option value="overlap">وكل ما يتقاطع معها</option>
            </select>
          </span>
        </div>
      )}
    </Card>
  );
}

/* --------------------------------- overview --------------------------------- */
function Overview({ data, period, prefs, setPrefs, onOpen, onNew, onShowAll }: { data: GoalsData; period?: Period; prefs: ViewPrefs; setPrefs: (p: ViewPrefs) => void; onOpen: (id: string) => void; onNew: () => void; onShowAll: (patch: Partial<ViewPrefs["filters"]>) => void }) {
  const service = useGoalsService();
  const { areaOf } = useAreas();
  const { goals, engine, seasons } = data;
  const inScope = filterGoals(goals, { ...DEFAULT_FILTERS, status: null, scope: prefs.filters.scope }, { period, seasons });
  const d = dashboard(inScope, engine);
  const latest = useLiveQuery(async () => (await service.progressLog.list()).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8), [service, goals]);
  const byId = new Map(goals.map((g) => [g.id, g]));

  if (!goals.some((g) => !g.deletedAt)) {
    return (
      <Card>
        <EmptyState icon="goals" title="ابدأ بهدف واحد واضح" hint="هدف لهذه السنة، ثم قسّمه إلى أهداف شهرية وأسبوعية. كل مستوى اختياري." />
        <div className="flex justify-center"><Button onClick={onNew}><Icon name="plus" className="size-4" />أنشئ هدفك الأول</Button></div>
      </Card>
    );
  }

  const levels = LEVELS.map((l) => ({ ...l, n: inScope.filter((g) => g.level === l.value && g.status !== "cancelled" && !g.archivedAt).length })).filter((l) => l.n);
  const areaRows = Object.entries(d.byArea).sort((a, b) => b[1] - a[1]);
  const maxArea = Math.max(1, ...areaRows.map(([, n]) => n));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="zap" label="قيد التنفيذ" value={d.active.length} tone="sky" />
        <Stat icon="check" label="مكتملة" value={d.done.length} />
        <Stat icon="gauge" label="متوسط تقدم النشطة" value={d.avgActive === null ? "—" : `${d.avgActive}%`} delta={d.avgActive === null ? "لا قيم قابلة للقياس" : undefined} />
        <Stat icon="clock" label="متأخرة" value={d.overdue.length} />
      </div>

      {levels.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {levels.map((l) => (
            <button key={l.value} type="button" onClick={() => onShowAll({ level: l.value, status: "open" })} className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs hover:border-accent/40">
              <Icon name={l.icon} className="size-3.5 text-accent" />{l.label}<span className="text-faint">{l.n}</span>
            </button>
          ))}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="space-y-4">
          <FocusCard data={data} period={period} inScope={inScope} limit={prefs.focusLimit} onLimit={(n) => setPrefs({ ...prefs, focusLimit: n })} onOpen={onOpen} />
          <GoalSection title="أهداف ذات أولوية" icon="flag" list={d.priority.slice(0, 6)} data={data} onOpen={onOpen} empty="لا أهداف بأولوية عالية في هذه الفترة." />
          <GoalSection title="قيد التنفيذ" icon="zap" list={d.active.slice(0, 8)} data={data} onOpen={onOpen} empty="لا أهداف قيد التنفيذ." onMore={d.active.length > 8 ? () => onShowAll({ status: "active" }) : undefined} />
          {d.upcoming.length > 0 && <GoalSection title="قادمة ومخطط لها" icon="calendar" list={d.upcoming.slice(0, 6)} data={data} onOpen={onOpen} />}
        </div>
        <div className="space-y-4">
          {d.pinned.length > 0 && <GoalSection title="مثبّتة في اللوحة" icon="star" list={d.pinned} data={data} onOpen={onOpen} compact />}
          <Card>
            <SectionTitle title="تحتاج انتباهك" hint="متأخرة، متعثرة، تحتاج مراجعة، أو لم تُحدَّث منذ مدة" />
            {[...new Set([...d.overdue, ...d.needsAttention])].length === 0 ? <p className="text-xs text-muted">كل شيء على ما يرام.</p> : (
              <ul className="space-y-2">
                {[...new Set([...d.overdue, ...d.needsAttention])].slice(0, 8).map((g) => {
                  const s = d.signals.get(g.id)!;
                  const why = [s.overdue && "متأخر", s.blocked && "عائق غير محلول", s.needsReview && "يحتاج مراجعة", s.stale && "لم يُحدَّث منذ 3 أسابيع"].filter(Boolean).join(" · ");
                  return (
                    <li key={g.id}><button type="button" onClick={() => onOpen(g.id)} className="w-full text-start text-sm hover:text-accent">{g.title}<span className="block text-[11px] text-warn">{why}</span></button></li>
                  );
                })}
              </ul>
            )}
          </Card>
          <Card>
            <SectionTitle title="مواعيد قريبة" />
            {d.deadlines.length === 0 ? <p className="text-xs text-muted">لا مواعيد قادمة.</p> : (
              <ul className="space-y-2 text-sm">
                {d.deadlines.map((g) => <li key={g.id} className="flex justify-between gap-2"><button type="button" className="truncate text-start hover:text-accent" onClick={() => onOpen(g.id)}>{g.title}</button><span className="shrink-0 text-xs text-muted">{formatDay(g.dueDate!)}</span></li>)}
              </ul>
            )}
          </Card>
          <Card>
            <SectionTitle title="آخر تحديثات التقدم" />
            {!latest?.length ? <p className="text-xs text-muted">لا تحديثات بعد.</p> : (
              <ul className="space-y-2 text-sm">
                {latest.filter((p) => byId.has(p.goalId)).map((p) => (
                  <li key={p.id} className="flex justify-between gap-2">
                    <button type="button" className="min-w-0 text-start hover:text-accent" onClick={() => onOpen(p.goalId)}><span className="block truncate">{byId.get(p.goalId)!.title}</span><span className="block truncate text-[11px] text-muted">{p.detail}</span></button>
                    <span className="shrink-0 text-xs tabular-nums">{p.value === null ? "—" : `${Math.round(p.value)}%`}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {areaRows.length > 0 && (
            <Card>
              <SectionTitle title="التوزيع حسب المجالات" />
              <ul className="space-y-2">
                {areaRows.map(([areaId, n]) => {
                  const a = areaOf(areaId || null);
                  return (
                    <li key={areaId || "none"}>
                      <button type="button" className="w-full text-start" onClick={() => onShowAll({ areaId: areaId || null, status: null })}>
                        <span className="flex justify-between text-xs"><span className="flex items-center gap-1.5">{a && <Icon name={a.icon} className="size-3.5 text-muted" />}{a?.name ?? "بلا مجال"}</span><span className="text-muted">{n}</span></span>
                        <span className="mt-1 block h-1.5 rounded-full bg-track"><span className="block h-full rounded-full bg-accent/70" style={{ width: `${(n / maxArea) * 100}%` }} /></span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {d.done.length > 0 && <GoalSection title="أُنجزت" icon="check" list={d.done.slice(0, 5)} data={data} onOpen={onOpen} compact />}
        </div>
      </div>
    </div>
  );
}

function GoalSection({ title, list, data, onOpen, empty, compact, onMore }: { title: string; icon: string; list: Goal[]; data: GoalsData; onOpen: (id: string) => void; empty?: string; compact?: boolean; onMore?: () => void }) {
  if (!list.length && !empty) return null;
  return (
    <Card>
      <SectionTitle title={title} action={onMore && <button type="button" className="text-xs text-accent" onClick={onMore}>عرض الكل</button>} />
      {!list.length ? <p className="text-xs text-muted">{empty}</p> : compact ? (
        <ul className="space-y-3">
          {list.map((g) => (
            <li key={g.id}><button type="button" onClick={() => onOpen(g.id)} className="w-full text-start"><span className="mb-1 block truncate text-sm hover:text-accent">{g.title}</span><GoalProgress result={data.engine.progress(g)} /></button></li>
          ))}
        </ul>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {list.map((g) => <GoalCard key={g.id} goal={g} all={data.goals} engine={data.engine} seasons={data.seasons} onOpen={onOpen} compact />)}
        </div>
      )}
    </Card>
  );
}

/** The ranked focus list of a period (outside a period: pinned goals). */
function FocusCard({ data, period, inScope, limit, onLimit, onOpen }: { data: GoalsData; period?: Period; inScope: Goal[]; limit: number; onLimit: (n: number) => void; onOpen: (id: string) => void }) {
  const service = useGoalsService();
  const entries = useLiveQuery(async () => (period ? service.focusList(period.id) : []), [service, period?.id, data.goals]);
  const row = data.rows.find((r) => r.id === period?.id);
  const byId = new Map(data.goals.map((g) => [g.id, g]));
  const list = (entries ?? []).map((e) => byId.get(e.goalId)).filter((g): g is Goal => !!g && !g.deletedAt);
  const sort = useSortable(list.map((g) => g.id), (ids) => period && service.reorderFocus(period.id, ids), "focus");
  const [adding, setAdding] = useState(false);
  const [editLimit, setEditLimit] = useState(false);
  const candidates = inScope.filter((g) => !g.archivedAt && ["idea", "planned", "active", "paused"].includes(g.status) && !list.some((x) => x.id === g.id));
  if (!period) return null;
  const over = limit > 0 && list.length > limit;
  return (
    <Card>
      <SectionTitle
        title={`التركيز الحالي · ${period.label}`}
        hint="الأهداف القليلة التي تستحق انتباهك الآن، مرتبة حسب الأهمية"
        action={<Button size="sm" variant="ghost" onClick={() => setEditLimit(!editLimit)} aria-label="إعدادات التركيز"><Icon name="settings" className="size-3.5" /></Button>}
      />
      {editLimit && (
        <label className="mb-3 flex items-center gap-2 text-xs text-muted">
          الحد المقترح لعدد أهداف التركيز
          <Input type="number" min={0} max={20} value={limit} onChange={(e) => onLimit(Math.max(0, Number(e.target.value) || 0))} className="h-8 w-20" />
          <span>(0 = بلا حد)</span>
        </label>
      )}
      <AutoSaveTextarea
        rows={1}
        value={row?.focusText ?? ""}
        onSave={(v) => service.savePeriodNotes(period.id, { focusText: v })}
        placeholder="ما محور هذه الفترة في جملة واحدة؟"
        aria-label="محور الفترة"
        className="mb-3 w-full resize-none rounded-xl border border-dashed border-line bg-transparent px-3 py-2 text-sm"
      />
      {list.length === 0 ? (
        <p className="mb-2 text-xs text-muted">لم تختر أهداف تركيز لهذه الفترة بعد.</p>
      ) : (
        <ol className="mb-2 space-y-2">
          {sort.order.map((id, i) => {
            const g = byId.get(id);
            if (!g) return null;
            return (
              <li key={id} {...sort.item(id)} className={cn("flex items-center gap-2 rounded-xl bg-surface-2 p-2", sort.draggingId === id && "opacity-50")}>
                <span {...sort.handle(id, `إعادة ترتيب ${g.title}`)} className="cursor-grab touch-none text-faint"><Icon name="grip" className="size-4" /></span>
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent/15 text-[11px] font-semibold text-accent">{i + 1}</span>
                <button type="button" onClick={() => onOpen(id)} className="min-w-0 flex-1 text-start">
                  <span className="block truncate text-sm">{g.title}</span>
                  <GoalProgress result={data.engine.progress(g)} />
                </button>
                <StatusBadge status={g.status} />
                <Button variant="ghost" size="icon" className="size-7" aria-label={`إزالة ${g.title} من التركيز`} title="إزالة من التركيز (لا يلغي الهدف)" onClick={() => service.removeFocus(period.id, id)}><Icon name="close" className="size-3.5" /></Button>
              </li>
            );
          })}
        </ol>
      )}
      {over && <p className="mb-2 rounded-xl bg-warn/10 px-3 py-2 text-xs text-warn">لديك {list.length} أهداف في التركيز والحد الذي اخترته {limit}. التركيز على أقل يعني تقدماً أوضح — هذا تنبيه فقط.</p>}
      {adding ? (
        <Select aria-label="أضف هدفاً إلى التركيز" autoFocus defaultValue="" onChange={async (e) => { if (e.target.value) await service.addFocus(period.id, e.target.value); setAdding(false); }} onBlur={() => setAdding(false)}>
          <option value="">اختر هدفاً…</option>
          {candidates.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </Select>
      ) : (
        <Button size="sm" variant="subtle" disabled={!candidates.length} onClick={() => setAdding(true)}><Icon name="plus" className="size-3.5" />أضف إلى التركيز</Button>
      )}
    </Card>
  );
}

/* ---------------------------------- browser --------------------------------- */
function GoalsBrowser({ data, period, prefs, setPrefs, rootId, onFocusBranch, ...actions }: { data: GoalsData; period?: Period; prefs: ViewPrefs; setPrefs: (p: ViewPrefs) => void; rootId: string | null; onFocusBranch: (id: string | null) => void } & Pick<ViewProps, "onOpen" | "onAddChild" | "onMove" | "onComplete">) {
  const service = useGoalsService();
  const { goals, engine, seasons } = data;
  const f = prefs.filters;
  const setF = (patch: Partial<typeof f>) => setPrefs({ ...prefs, filters: { ...f, ...patch } });
  const descendantsOf = useMemo(() => (gid: string) => new Set([gid, ...descendants(goals, gid)]), [goals]);
  const filtered = sortGoals(filterGoals(goals, f, { period, seasons, descendantsOf }), prefs.sort, engine);
  const deleted = useLiveQuery(() => service.deletedGoals(), [service, goals]);
  const [showDeleted, setShowDeleted] = useState(false);
  const active = Object.entries(f).filter(([k, v]) => k !== "scope" && k !== "q" && v !== (DEFAULT_FILTERS as unknown as Record<string, unknown>)[k]).length;
  const props: ViewProps = { goals: filtered, all: goals, engine, seasons, ...actions };
  const parents = goals.filter((g) => !g.deletedAt && engine.children(g.id).length > 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Icon name="search" className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input value={f.q} onChange={(e) => setF({ q: e.target.value })} placeholder="ابحث في الأهداف…" aria-label="بحث" className="ps-9" />
        </div>
        <div className="flex gap-1 rounded-2xl border border-line bg-field p-1" role="radiogroup" aria-label="طريقة العرض">
          {VIEW_MODES.map((m) => (
            <button key={m.value} type="button" role="radio" aria-checked={prefs.mode === m.value} aria-label={m.label} title={m.label} onClick={() => setPrefs({ ...prefs, mode: m.value })} className={cn("grid size-9 place-items-center rounded-xl", prefs.mode === m.value ? "bg-accent text-on-accent" : "text-muted hover:text-ink")}>
              <Icon name={m.icon} className="size-4" />
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Select aria-label="المجال" value={f.areaId ?? ""} onChange={(e) => setF({ areaId: e.target.value || null })}>
          <option value="">كل المجالات</option>
          <AreaOptions value={f.areaId} />
        </Select>
        <Select aria-label="المستوى" value={f.level ?? ""} onChange={(e) => setF({ level: (e.target.value || null) as typeof f.level })}>
          <option value="">كل المستويات</option>
          {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
        </Select>
        <Select aria-label="الحالة" value={f.status ?? ""} onChange={(e) => setF({ status: (e.target.value || null) as typeof f.status })}>
          <option value="open">المفتوحة</option>
          <option value="">كل الحالات</option>
          {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </Select>
        <Select aria-label="الأولوية" value={f.priority ?? ""} onChange={(e) => setF({ priority: (e.target.value || null) as typeof f.priority })}>
          <option value="">كل الأولويات</option>
          {(["high", "medium", "low"] as const).map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
        </Select>
        <Select aria-label="الهدف الرئيسي" value={f.parentId ?? ""} onChange={(e) => setF({ parentId: e.target.value || null })}>
          <option value="">كل الفروع</option>
          {parents.map((g) => <option key={g.id} value={g.id}>فرع: {g.title}</option>)}
        </Select>
        <Select aria-label="الترتيب" value={prefs.sort} onChange={(e) => setPrefs({ ...prefs, sort: e.target.value as SortKey })}>
          {SORTS.map((s) => <option key={s.value} value={s.value}>ترتيب: {s.label}</option>)}
        </Select>
      </div>
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
        <span>عدد الأهداف: {filtered.length}{period ? ` · ${period.label}` : ""}</span>
        <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.showArchived} onChange={(e) => setF({ showArchived: e.target.checked })} />إظهار المؤرشفة</label>
        {active > 0 && <button type="button" className="text-accent" onClick={() => setPrefs({ ...prefs, filters: { ...DEFAULT_FILTERS, scope: f.scope } })}>مسح المرشحات ({active})</button>}
      </div>

      {prefs.mode === "grid" && <GridView {...props} />}
      {prefs.mode === "list" && <ListView {...props} />}
      {prefs.mode === "tree" && <TreeView {...props} rootId={rootId} onFocusBranch={onFocusBranch} />}
      {prefs.mode === "kanban" && <KanbanView {...props} showCancelled={f.status === "cancelled" || f.status === null} />}
      {prefs.mode === "timeline" && <TimelineView {...props} period={period} />}

      {!!deleted?.length && (
        <div className="border-t border-line pt-3">
          <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => setShowDeleted(!showDeleted)}><Icon name="trash" className="me-1 inline size-3.5" />المحذوفة ({deleted.length})</button>
          {showDeleted && (
            <ul className="mt-2 space-y-1">
              {deleted.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-2 rounded-xl bg-surface-2 px-3 py-2 text-sm">
                  <span className="truncate text-muted">{g.title}</span>
                  <Button size="sm" variant="ghost" onClick={() => service.restoreGoal(g.id)}><Icon name="restore" className="size-3.5" />استعادة</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

