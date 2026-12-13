import type { AreaItem, LifeArea } from "@life-os/kernel";
import { AppLink, useAreas, useKernel, useQueryParam } from "@life-os/kernel/react";
import { Button, Card, cn, EmptyState, Icon, PageHeader, Progress, Tabs, useSortable } from "@life-os/ui";
import { useState } from "react";
import { AreaDetail } from "./AreaDetail";
import { AreaDialog } from "./AreaDialog";
import { useAreaItems, useAssessments } from "./hooks";
import { areaStats, itemsOfArea, latestScore } from "./service";
import type { Assessment } from "./types";
import { AreaIcon, areaStyle, Importance, PriorityBadge, Satisfaction, tint } from "./ui";
import { WheelView } from "./WheelView";

type View = "grid" | "list";
const VIEW_KEY = "lifeos.areas.view";

export function AreasPage() {
  const [id] = useQueryParam("id");
  const [tab, setTab] = useQueryParam("tab");
  if (id) return <AreaDetail id={id} />;
  const section = tab === "wheel" ? "wheel" : "areas";
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="مجالات الحياة"
        subtitle="الجوانب التي تتكوّن منها حياتك. منها تتفرع الأهداف والمشاريع، وإليها تعود المهام والعادات."
        action={<Tabs value={section} onChange={(v) => setTab(v === "wheel" ? "wheel" : null)} items={[{ value: "areas", label: "المجالات" }, { value: "wheel", label: "عجلة الحياة" }]} />}
      />
      {section === "wheel" ? <WheelView /> : <AreasOverview />}
    </div>
  );
}

function AreasOverview() {
  const kernel = useKernel();
  const { areas } = useAreas();
  const items = useAreaItems();
  const assessments = useAssessments();
  const [view, setView] = useState<View>(() => (localStorage.getItem(VIEW_KEY) === "list" ? "list" : "grid"));
  const [showHidden, setShowHidden] = useState(false);
  const [editing, setEditing] = useState<LifeArea | "new" | null>(null);

  const roots = areas.filter((a) => !a.parentId);
  const visible = roots.filter((a) => showHidden || !a.hidden);
  const hiddenCount = roots.filter((a) => a.hidden).length;
  const sortable = useSortable(visible.map((a) => a.id), (ids) => void kernel.areas.reorder([...ids, ...roots.filter((a) => !ids.includes(a.id)).map((a) => a.id)]), "areas");
  const byId = new Map(visible.map((a) => [a.id, a]));

  const changeView = (v: View) => {
    setView(v);
    localStorage.setItem(VIEW_KEY, v);
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button onClick={() => setEditing("new")}><Icon name="plus" className="size-4" />مجال جديد</Button>
        <span className="flex-1" />
        {hiddenCount > 0 && (
          <Button variant="ghost" size="sm" onClick={() => setShowHidden((s) => !s)}>
            <Icon name={showHidden ? "eye-off" : "eye"} className="size-4" />{showHidden ? "إخفاء المخفية" : `إظهار المخفية (${hiddenCount})`}
          </Button>
        )}
        <div className="inline-flex rounded-xl border border-line bg-field p-1" role="radiogroup" aria-label="طريقة العرض">
          {([["grid", "grid", "شبكة"], ["list", "list", "قائمة"]] as const).map(([v, icon, label]) => (
            <button key={v} type="button" role="radio" aria-checked={view === v} aria-label={label} title={label} onClick={() => changeView(v)}
              className={cn("grid size-8 place-items-center rounded-lg transition-colors", view === v ? "bg-chip text-ink shadow-[var(--chip-shadow)]" : "text-muted hover:text-ink")}>
              <Icon name={icon} className="size-4" />
            </button>
          ))}
        </div>
      </div>

      {visible.length === 0 ? (
        <Card><EmptyState icon="layers" title="لا مجالات ظاهرة" hint="أضف مجالاً جديداً، أو أظهر المجالات المخفية، أو استعد المجالات المحذوفة من الأسفل." /></Card>
      ) : (
        <div className={view === "grid" ? "grid gap-4 sm:grid-cols-2 xl:grid-cols-3" : "space-y-2"}>
          {sortable.order.map((id) => {
            const area = byId.get(id);
            if (!area) return null;
            const props = { area, areas, items, assessments, dragging: sortable.draggingId === id, sortItem: sortable.item(id), handle: sortable.handle(id, `ترتيب «${area.name}»`) };
            return view === "grid" ? <AreaCard key={id} {...props} /> : <AreaListRow key={id} {...props} />;
          })}
        </div>
      )}

      <p className="mt-3 text-[11px] text-faint">اسحب من المقبض <Icon name="grip" className="inline size-3" /> لإعادة الترتيب. الرضا تقييمك الشخصي من عجلة الحياة، والتقدم يُحسب من أهدافك القابلة للقياس؛ هما مستقلان.</p>

      <ArchiveAndDeleted />
      {editing && <AreaDialog area={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

interface CardProps {
  area: LifeArea;
  areas: LifeArea[];
  items: AreaItem[] | undefined;
  assessments: Assessment[] | undefined;
  dragging: boolean;
  sortItem: Record<string, string>;
  handle: ReturnType<ReturnType<typeof useSortable>["handle"]>;
}

function useCardData({ area, areas, items, assessments }: Pick<CardProps, "area" | "areas" | "items" | "assessments">) {
  const own = items ? itemsOfArea(items, areas, area.id) : [];
  const stats = areaStats(own);
  const score = assessments ? latestScore(assessments, area.id) : null;
  const subs = areas.filter((a) => a.parentId === area.id);
  return { stats, score, subs, loading: !items };
}

function AreaCard(props: CardProps) {
  const { area, dragging, sortItem, handle } = props;
  const { stats, score, subs } = useCardData(props);
  return (
    <article
      {...sortItem}
      style={areaStyle(area)}
      className={cn(
        "group relative isolate flex flex-col overflow-hidden rounded-3xl border border-line bg-[image:var(--card)] p-5 shadow-[var(--card-shadow)]",
        "motion-safe:transition-[transform,box-shadow,opacity] motion-safe:duration-200 motion-safe:hover:-translate-y-0.5",
        dragging && "z-10 scale-[1.02] opacity-80 ring-2 ring-[color:var(--area)]",
        area.hidden && "opacity-60",
      )}
    >
      <span aria-hidden className="pointer-events-none absolute -end-12 -top-16 -z-10 size-40 rounded-full blur-3xl" style={{ background: tint(22) }} />
      <span aria-hidden className="absolute inset-x-0 top-0 -z-10 h-1" style={{ background: "var(--area)" }} />
      <div className="flex items-start gap-3">
        <AreaIcon area={area} />
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-[15px] font-semibold leading-snug">
            <AppLink to={`/areas?id=${area.id}`} className="after:absolute after:inset-0 after:content-['']">{area.name}</AppLink>
          </h3>
          <div className="mt-1 flex flex-wrap items-center gap-2"><Importance value={area.importance} /><PriorityBadge area={area} />{area.hidden && <span className="text-[11px] text-faint">مخفي</span>}</div>
        </div>
        <span {...handle} className="relative z-10 -me-2 -mt-1 grid size-8 place-items-center rounded-lg text-faint hover:bg-surface-2 hover:text-ink">
          <Icon name="grip" className="size-4" />
        </span>
      </div>
      {area.description && <p className="mt-3 line-clamp-2 text-xs leading-relaxed text-muted">{area.description}</p>}

      <div className="mt-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted">الرضا</span>
          <Satisfaction score={score?.score ?? null} date={score?.date} />
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-muted">تقدم الأهداف</span>
          {stats.measurableProgress === null ? <span className="text-xs text-faint">لا أهداف قابلة للقياس</span> : (
            <span className="flex w-32 items-center gap-2"><Progress value={stats.measurableProgress} className="flex-1" /><span className="text-xs font-semibold">{stats.measurableProgress}%</span></span>
          )}
        </div>
      </div>

      <dl className="mt-4 grid grid-cols-4 gap-1 border-t border-line pt-3 text-center">
        <Count label="أهداف نشطة" value={stats.goalsActive} />
        <Count label="مشاريع" value={stats.projects} />
        <Count label="مهام" value={stats.tasksOpen} />
        <Count label="عادات وروتين" value={stats.habits + stats.routines} />
      </dl>
      {subs.length > 0 && (
        <p className="mt-3 truncate text-[11px] text-muted"><Icon name="layers" className="me-1 inline size-3" />{subs.map((s) => s.name).join(" · ")}</p>
      )}
    </article>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <dd className="font-display text-lg font-semibold leading-none">{value}</dd>
      <dt className="mt-1 text-[10px] text-muted">{label}</dt>
    </div>
  );
}

function AreaListRow(props: CardProps) {
  const { area, dragging, sortItem, handle } = props;
  const { stats, score, subs } = useCardData(props);
  return (
    <article {...sortItem} style={areaStyle(area)}
      className={cn("relative flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 motion-safe:transition-[transform,opacity] sm:gap-4",
        dragging && "z-10 opacity-80 ring-2 ring-[color:var(--area)]", area.hidden && "opacity-60")}>
      <span {...handle} className="relative z-10 grid size-8 shrink-0 place-items-center rounded-lg text-faint hover:bg-surface-2 hover:text-ink"><Icon name="grip" className="size-4" /></span>
      <AreaIcon area={area} size="sm" />
      <div className="min-w-0 flex-1">
        <AppLink to={`/areas?id=${area.id}`} className="block truncate text-sm font-semibold after:absolute after:inset-0 after:content-['']">{area.name}</AppLink>
        <p className="truncate text-[11px] text-muted">
          {[`${stats.goalsActive} أهداف`, `${stats.projects} مشاريع`, `${stats.tasksOpen} مهام`, `${stats.habits + stats.routines} عادات`, subs.length ? `${subs.length} فرعية` : ""].filter(Boolean).join(" · ")}
        </p>
      </div>
      <div className="hidden sm:block"><PriorityBadge area={area} /></div>
      <div className="hidden w-28 md:block">{stats.measurableProgress !== null && <Progress value={stats.measurableProgress} />}</div>
      <Satisfaction score={score?.score ?? null} compact />
    </article>
  );
}

function ArchiveAndDeleted() {
  const kernel = useKernel();
  const { areas } = useAreas({ includeArchived: true });
  const archived = areas.filter((a) => a.archivedAt);
  const [deleted, setDeleted] = useState<LifeArea[] | null>(null);
  if (!archived.length && deleted === null) {
    return (
      <div className="mt-8 text-center">
        <button type="button" className="text-xs text-faint hover:text-muted" onClick={() => void kernel.areas.deleted().then(setDeleted)}>المجالات المحذوفة</button>
      </div>
    );
  }
  return (
    <section className="mt-8 space-y-3">
      {archived.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <Icon name="archive" className="size-4" /><span>الأرشيف:</span>
          {archived.map((a) => (
            <span key={a.id} className="flex items-center gap-1 rounded-xl border border-line px-2.5 py-1" style={areaStyle(a)}>
              <AppLink to={`/areas?id=${a.id}`} className="hover:text-ink">{a.name}</AppLink>
              <button type="button" className="text-accent hover:underline" onClick={() => void kernel.areas.archive(a.id, false)}>استعادة</button>
            </span>
          ))}
        </div>
      )}
      {deleted === null ? (
        <button type="button" className="text-xs text-faint hover:text-muted" onClick={() => void kernel.areas.deleted().then(setDeleted)}>المجالات المحذوفة</button>
      ) : deleted.length === 0 ? (
        <p className="text-xs text-faint">لا مجالات محذوفة.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <Icon name="trash" className="size-4" /><span>محذوفة:</span>
          {deleted.map((a) => (
            <button key={a.id} type="button" className="flex items-center gap-1 rounded-xl border border-line px-2.5 py-1 hover:text-ink"
              onClick={async () => { await kernel.areas.restore(a.id); setDeleted(await kernel.areas.deleted()); }}>
              <Icon name="restore" className="size-3.5" />{a.name}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
