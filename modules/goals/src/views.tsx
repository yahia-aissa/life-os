import { areaColor, formatDay, localDate } from "@life-os/kernel";
import { useAreas } from "@life-os/kernel/react";
import { Badge, Button, cn, EmptyState, Icon, useSortable } from "@life-os/ui";
import { useState, type DragEvent } from "react";
import { signals, type Engine } from "./engine";
import { useGoalsService } from "./hooks";
import { goalSpan, type Period } from "./periods";
import { timed } from "./query";
import { AreaTag, GoalProgress, goalMeta, PriorityBadge, SignalBadges, StatusBadge } from "./ui";
import { STATUSES, type Goal, type GoalStatus, type PeriodRow } from "./types";

export interface ViewProps {
  goals: Goal[];
  /** every goal (for parents, children and paths) */
  all: Goal[];
  engine: Engine;
  seasons: PeriodRow[];
  onOpen: (id: string) => void;
  onAddChild: (parent: Goal) => void;
  onMove: (goal: Goal) => void;
  onComplete: (goal: Goal) => void;
}

/* --------------------------------- cards ---------------------------------- */
export function GoalCard({ goal, all, engine, seasons, onOpen, compact }: { goal: Goal; all: Goal[]; engine: Engine; seasons: PeriodRow[]; onOpen: (id: string) => void; compact?: boolean }) {
  const area = useAreas().areaOf(goal.areaId);
  const parent = goal.parentId ? all.find((g) => g.id === goal.parentId && !g.deletedAt) : undefined;
  const kids = engine.children(goal.id).filter((k) => !k.archivedAt);
  return (
    <button
      type="button"
      onClick={() => onOpen(goal.id)}
      className="group w-full rounded-2xl border border-line bg-surface p-4 text-start transition-colors hover:border-accent/40"
      style={area ? { borderInlineStartColor: areaColor(area), borderInlineStartWidth: 3 } : undefined}
    >
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <StatusBadge status={goal.status} />
        <PriorityBadge priority={goal.priority} />
        {goal.focus && <Icon name="star" className="size-3.5 fill-warn text-warn" />}
        <SignalBadges s={signals(goal)} compact />
        {goal.archivedAt && <Badge><Icon name="archive" className="size-3" />مؤرشف</Badge>}
      </div>
      {parent && <p className="mb-0.5 truncate text-[11px] text-faint">↖ {parent.title}</p>}
      <p className="font-semibold leading-snug group-hover:text-accent">{goal.title}</p>
      {!compact && <p className="mt-1 text-[11px] text-muted">{goalMeta(goal, seasons)}</p>}
      <GoalProgress result={engine.progress(goal)} className="mt-3" />
      {!compact && (kids.length > 0 || area) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-2 text-[11px] text-faint">
          <AreaTag areaId={goal.areaId} />
          {kids.length > 0 && <span>{kids.length} أهداف فرعية</span>}
        </div>
      )}
    </button>
  );
}

export function GridView(p: ViewProps) {
  if (!p.goals.length) return <NoGoals />;
  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {p.goals.map((g) => <GoalCard key={g.id} goal={g} all={p.all} engine={p.engine} seasons={p.seasons} onOpen={p.onOpen} />)}
    </div>
  );
}

export function ListView(p: ViewProps) {
  if (!p.goals.length) return <NoGoals />;
  return (
    <ul className="divide-y divide-line/60 rounded-2xl border border-line bg-surface">
      {p.goals.map((g) => (
        <li key={g.id}>
          <button type="button" onClick={() => p.onOpen(g.id)} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 px-4 py-3 text-start hover:bg-surface-2 sm:grid-cols-[1fr_180px_auto]">
            <span className="min-w-0">
              <span className="flex items-center gap-1.5">
                {g.focus && <Icon name="star" className="size-3.5 fill-warn text-warn" />}
                <span className="truncate font-medium">{g.title}</span>
              </span>
              <span className="block truncate text-[11px] text-muted">{g.archivedAt ? "مؤرشف · " : ""}{goalMeta(g, p.seasons)}</span>
            </span>
            <GoalProgress result={p.engine.progress(g)} className="hidden sm:flex" />
            <span className="flex items-center gap-1"><SignalBadges s={signals(g)} compact /><StatusBadge status={g.status} /></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

function NoGoals() {
  return <EmptyState icon="goals" title="لا أهداف هنا" hint="غيّر الفترة أو المرشحات، أو أضف هدفاً جديداً." />;
}

/* ---------------------------------- tree ---------------------------------- */
/**
 * The goals tree. Shows the visible goals with their place in the hierarchy;
 * a parent hidden by the filters still appears (dimmed) to keep the path readable.
 */
export function TreeView(p: ViewProps & { rootId: string | null; onFocusBranch: (id: string | null) => void }) {
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const visible = new Set(p.goals.map((g) => g.id));
  const byId = new Map(p.all.filter((g) => !g.deletedAt).map((g) => [g.id, g]));
  // keep ancestors of visible goals so the tree has no gaps
  const shown = new Set(visible);
  for (const g of p.goals) {
    let cur = g.parentId ? byId.get(g.parentId) : undefined;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      shown.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : undefined;
    }
  }
  const kidsOf = (id: string) => p.engine.children(id).filter((k) => shown.has(k.id));
  const roots = p.rootId
    ? [byId.get(p.rootId)].filter((g): g is Goal => !!g)
    : [...shown].map((id) => byId.get(id)!).filter((g) => !g.parentId || !shown.has(g.parentId)).sort((a, b) => a.order - b.order);
  const toggle = (id: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (!roots.length) return <NoGoals />;
  return (
    <div className="rounded-2xl border border-line bg-surface p-2 sm:p-3">
      {p.rootId && (
        <div className="mb-2 flex items-center justify-between rounded-xl bg-accent/8 px-3 py-2 text-xs">
          <span>عرض فرع واحد فقط</span>
          <button type="button" className="text-accent" onClick={() => p.onFocusBranch(null)}>عرض الشجرة كاملة</button>
        </div>
      )}
      <Branch list={roots} depth={0} parentKey="root" kidsOf={kidsOf} collapsed={collapsed} toggle={toggle} dimmed={(id) => !visible.has(id)} p={p} />
    </div>
  );
}

function Branch({ list, depth, parentKey, kidsOf, collapsed, toggle, dimmed, p }: { list: Goal[]; depth: number; parentKey: string; kidsOf: (id: string) => Goal[]; collapsed: Set<string>; toggle: (id: string) => void; dimmed: (id: string) => boolean; p: ViewProps & { onFocusBranch: (id: string | null) => void } }) {
  const service = useGoalsService();
  const { areaOf } = useAreas();
  const sort = useSortable(list.map((g) => g.id), (ids) => service.reorder(ids), `tree-${parentKey}`);
  const byId = new Map(list.map((g) => [g.id, g]));
  return (
    <ul role={depth === 0 ? "tree" : "group"} aria-label={depth === 0 ? "شجرة الأهداف" : undefined}>
      {sort.order.map((id) => {
        const g = byId.get(id);
        if (!g) return null;
        const kids = kidsOf(g.id);
        const open = !collapsed.has(g.id);
        const area = areaOf(g.areaId);
        const result = p.engine.progress(g);
        return (
          <li key={g.id} role="treeitem" aria-expanded={kids.length ? open : undefined} aria-selected={false} {...sort.item(g.id)} className={cn(sort.draggingId === g.id && "opacity-50")}>
            <div className={cn("group flex items-center gap-1.5 rounded-xl py-1.5 pe-1 hover:bg-surface-2", dimmed(g.id) && "opacity-55")} style={{ paddingInlineStart: `${depth * 18 + 4}px` }}>
              <span {...sort.handle(g.id, `إعادة ترتيب ${g.title}`)} className="hidden cursor-grab touch-none text-faint sm:block"><Icon name="grip" className="size-4" /></span>
              {kids.length ? (
                <button type="button" aria-label={open ? "طي" : "توسيع"} onClick={() => toggle(g.id)} className="grid size-6 place-items-center rounded-md text-muted hover:text-ink">
                  <Icon name={open ? "arrow-down" : "chevron-end"} className="size-3.5" />
                </button>
              ) : (
                <span className="size-6" />
              )}
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: area ? areaColor(area) : "var(--color-line)" }} />
              <button type="button" onClick={() => p.onOpen(g.id)} className={cn("min-w-0 flex-1 truncate text-start text-sm hover:text-accent", g.status === "done" && "text-muted line-through", g.status === "cancelled" && "text-faint line-through")}>
                {g.title}
              </button>
              <span className={cn("w-14 shrink-0 text-end text-[11px] tabular-nums", result.value === null ? "text-faint" : "text-muted")} title={result.explanation}>{result.value === null ? "—" : `${Math.round(result.value)}%`}</span>
              <span className="flex shrink-0 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                <Button variant="ghost" size="icon" className="size-7" aria-label={`هدف فرعي لـ${g.title}`} onClick={() => p.onAddChild(g)}><Icon name="plus" className="size-3.5" /></Button>
                <Button variant="ghost" size="icon" className="size-7" aria-label={`نقل ${g.title}`} onClick={() => p.onMove(g)}><Icon name="share" className="size-3.5" /></Button>
                <Button variant="ghost" size="icon" className="hidden size-7 sm:inline-flex" aria-label={`التركيز على فرع ${g.title}`} onClick={() => p.onFocusBranch(g.id)}><Icon name="maximize" className="size-3.5" /></Button>
              </span>
            </div>
            {kids.length > 0 && open && <Branch list={kids} depth={depth + 1} parentKey={g.id} kidsOf={kidsOf} collapsed={collapsed} toggle={toggle} dimmed={dimmed} p={p} />}
          </li>
        );
      })}
    </ul>
  );
}

/* --------------------------------- kanban --------------------------------- */
export function KanbanView(p: ViewProps & { showCancelled?: boolean }) {
  const service = useGoalsService();
  const [over, setOver] = useState<GoalStatus | null>(null);
  const columns = STATUSES.filter((s) => s.value !== "cancelled" || p.showCancelled);
  const move = async (goal: Goal, status: GoalStatus) => {
    if (goal.status === status) return;
    if (status === "done") p.onComplete(goal);
    else await service.setStatus(goal.id, status);
  };
  const onDrop = (e: DragEvent, status: GoalStatus) => {
    e.preventDefault();
    setOver(null);
    const goal = p.goals.find((g) => g.id === e.dataTransfer.getData("text/goal"));
    if (goal) void move(goal, status);
  };
  return (
    <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
      {columns.map((col) => {
        const list = p.goals.filter((g) => g.status === col.value);
        return (
          <section
            key={col.value}
            aria-label={col.label}
            onDragOver={(e) => { e.preventDefault(); setOver(col.value); }}
            onDragLeave={() => setOver(null)}
            onDrop={(e) => onDrop(e, col.value)}
            className={cn("w-64 shrink-0 snap-start rounded-2xl border border-line bg-surface-2/60 p-2", over === col.value && "border-accent ring-2 ring-accent/20")}
          >
            <h3 className="mb-2 flex items-center justify-between px-1 text-xs font-semibold">{col.label}<span className="text-faint">{list.length}</span></h3>
            <div className="space-y-2">
              {list.map((g) => (
                <div key={g.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/goal", g.id)} className="cursor-grab">
                  <GoalCard goal={g} all={p.all} engine={p.engine} seasons={p.seasons} onOpen={p.onOpen} compact />
                  <select
                    aria-label={`نقل ${g.title} إلى حالة`}
                    value={g.status}
                    onChange={(e) => void move(g, e.target.value as GoalStatus)}
                    className="mt-1 w-full rounded-lg border border-line bg-panel px-2 py-1 text-[11px] text-muted sm:hidden"
                  >
                    {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                </div>
              ))}
              {list.length === 0 && <p className="rounded-xl border border-dashed border-line p-3 text-center text-[11px] text-faint">اسحب هدفاً إلى هنا</p>}
            </div>
          </section>
        );
      })}
    </div>
  );
}

/* -------------------------------- timeline -------------------------------- */
export function TimelineView(p: ViewProps & { period?: Period }) {
  const byId = new Map(p.all.map((g) => [g.id, g]));
  // a goal without its own time uses its parent's (as in the period views)
  const spans = p.goals.map((g) => ({ g, span: goalSpan(timed(g, byId, p.seasons), p.seasons) }));
  const dated = spans.filter((x): x is { g: Goal; span: { start: string; end: string } } => !!x.span);
  const undated = spans.filter((x) => !x.span).map((x) => x.g);
  if (!p.goals.length) return <NoGoals />;
  const from = p.period?.start ?? dated.map((x) => x.span.start).sort()[0] ?? localDate();
  const to = p.period?.end ?? dated.map((x) => x.span.end).sort().at(-1) ?? localDate();
  const t = (d: string) => new Date(`${d}T00:00:00Z`).getTime();
  const total = Math.max(1, t(to) - t(from) + 86400000);
  const pos = (d: string) => Math.max(0, Math.min(100, ((t(d) - t(from)) / total) * 100));
  const today = localDate();
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-3">
        <div className="mb-2 flex justify-between text-[11px] text-faint">
          <span>{formatDay(from, { year: true })}</span>
          <span>{formatDay(to, { year: true })}</span>
        </div>
        <div className="relative space-y-1.5">
          {today >= from && today <= to && <div className="pointer-events-none absolute inset-y-0 w-px bg-accent/50" style={{ insetInlineStart: `${pos(today)}%` }} title="اليوم" />}
          {dated.sort((a, b) => a.span.start.localeCompare(b.span.start)).map(({ g, span }) => {
            const s = pos(span.start < from ? from : span.start);
            const e = pos(span.end > to ? to : span.end) + (100 / total) * 86400000;
            const v = p.engine.progress(g).value;
            const late = signals(g).overdue;
            return (
              <button key={g.id} type="button" onClick={() => p.onOpen(g.id)} className="relative block h-8 w-full rounded-lg hover:bg-surface-2" title={`${g.title} · ${formatDay(span.start)} – ${formatDay(span.end)}`}>
                <span className={cn("absolute inset-y-1 overflow-hidden rounded-md border text-start", late ? "border-danger/50 bg-danger/10" : g.status === "done" ? "border-accent/40 bg-accent/20" : "border-accent/30 bg-accent/10")} style={{ insetInlineStart: `${s}%`, width: `${Math.max(2, e - s)}%` }}>
                  {v !== null && <span className="absolute inset-y-0 start-0 bg-accent/25" style={{ width: `${v}%` }} />}
                  <span className="relative block truncate px-2 text-[11px] leading-6">{g.title}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>
      {undated.length > 0 && (
        <div>
          <p className="mb-2 text-xs text-muted">بلا فترة أو تواريخ ({undated.length})</p>
          <div className="flex flex-wrap gap-2">
            {undated.map((g) => <button key={g.id} type="button" onClick={() => p.onOpen(g.id)} className="rounded-full border border-line px-3 py-1 text-xs hover:border-accent/40">{g.title}</button>)}
          </div>
        </div>
      )}
    </div>
  );
}
