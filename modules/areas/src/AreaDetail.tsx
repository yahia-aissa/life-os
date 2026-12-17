import { addDays, areaDescendants, navPages, PAGE_ENTITY, AREA_IMPORTANCE_LABEL, AREA_PRIORITY_LABEL, formatDay, localDate, type AreaItem, type AreaPriority, type LifeArea } from "@life-os/kernel";
import { AppLink, useAreas, useKernel, useLiveQuery, usePin, useQueryParam } from "@life-os/kernel/react";
import { BarChart, Button, Card, CardHeader, ChoiceChips, cn, EmptyState, EntityPicker, Icon, Input, LineChart, PinToggle, Progress, Signed, SwitchField, Textarea, useSortable, type PickableItem } from "@life-os/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { AreaDialog } from "./AreaDialog";
import { useAreaItems, useAssessments } from "./hooks";
import { areaStats, itemsOfArea, latestScore, scoreSeries } from "./service";
import { AREA_TABS, PERIOD_LABEL, TAB_TYPES, type AreaTab, type Assessment } from "./types";
import { AreaIcon, areaStyle, Importance, ItemRow, MiniStat, PriorityBadge, Satisfaction, tint } from "./ui";

export function AreaDetail({ id }: { id: string }) {
  const { areaOf, areas } = useAreas();
  const area = areaOf(id);
  const [tabParam, setTab] = useQueryParam("tab");
  const [editing, setEditing] = useState(false);
  const [withSubs, setWithSubs] = useState(true);
  const allItems = useAreaItems();
  const assessments = useAssessments();
  const pin = usePin({ type: "area", id });

  if (!area) {
    return (
      <div className="mx-auto max-w-5xl">
        <BackLink />
        <Card><EmptyState icon="layers" title="هذا المجال غير موجود" hint="ربما حُذف. يمكنك استعادته من أسفل صفحة مجالات الحياة." /></Card>
      </div>
    );
  }

  const tab: AreaTab = AREA_TABS.some((t) => t.value === tabParam) ? (tabParam as AreaTab) : "overview";
  const parent = area.parentId ? areaOf(area.parentId) : undefined;
  const subs = areas.filter((a) => a.parentId === area.id);
  const items = allItems ? itemsOfArea(allItems, areas, area.id, withSubs) : undefined;
  const ownArea = (i: AreaItem) => (i.areaId !== area.id ? areaOf(i.areaId) : undefined);

  return (
    <div className="mx-auto max-w-6xl" style={areaStyle(area)}>
      <BackLink />
      <header className="relative isolate mb-5 overflow-hidden rounded-3xl border border-line bg-[image:var(--card)] p-5 shadow-[var(--card-shadow)] sm:p-6">
        <span aria-hidden className="pointer-events-none absolute -end-16 -top-24 -z-10 size-64 rounded-full blur-3xl" style={{ background: tint(26) }} />
        <div className="flex flex-wrap items-start gap-4">
          <AreaIcon area={area} size="lg" />
          <div className="min-w-0 flex-1">
            {parent && <AppLink to={`/areas?id=${parent.id}`} className="text-xs text-muted hover:text-ink">{parent.name} ‹</AppLink>}
            <h1 className="font-display text-2xl font-semibold leading-snug md:text-[28px]">{area.name}</h1>
            {area.description && <p className="mt-1 text-sm text-muted">{area.description}</p>}
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
              <Importance value={area.importance} /><span>{AREA_IMPORTANCE_LABEL[area.importance]}</span>
              <PriorityBadge area={area} />
              {area.archivedAt && <span className="rounded-lg bg-surface-2 px-2 py-0.5">مؤرشف</span>}
              {area.hidden && <span className="rounded-lg bg-surface-2 px-2 py-0.5">مخفي</span>}
            </div>
          </div>
          <div className="flex basis-full gap-2 sm:basis-auto">
            <AppLink to="/areas?tab=wheel" className="inline-flex h-10 items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 text-sm hover:bg-line"><Icon name="gauge" className="size-4" />قيّم</AppLink>
            <Button variant="subtle" onClick={() => setEditing(true)}><Icon name="edit" className="size-4" />تعديل</Button>
            <PinToggle {...pin} label={area.name} className="h-10" />
          </div>
        </div>
      </header>

      <div className="-mx-4 mb-4 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" role="tablist" aria-label="أقسام المجال">
        <div className="flex w-max gap-1 rounded-2xl border border-line bg-field p-1">
          {AREA_TABS.map((t) => (
            <button key={t.value} type="button" role="tab" aria-selected={tab === t.value} onClick={() => setTab(t.value === "overview" ? null : t.value)}
              className={cn("whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition-colors", tab === t.value ? "bg-chip text-ink shadow-[var(--chip-shadow)]" : "text-muted hover:text-ink")}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {subs.length > 0 && TAB_TYPES[tab] && (
        <SwitchField className="mb-3" checked={withSubs} onChange={setWithSubs} label={`تشمل المجالات الفرعية (${subs.length})`} />
      )}

      <div key={tab} className="motion-safe:animate-[lifeos-rise_220ms_ease-out]">
        {tab === "overview" && <Overview area={area} items={items} assessments={assessments} subs={subs} />}
        {tab === "vision" && <VisionTab area={area} />}
        {tab === "subareas" && <SubAreasTab area={area} subs={subs} allItems={allItems} />}
        {TAB_TYPES[tab] && <ItemsTab area={area} tab={tab} items={items} ownArea={ownArea} />}
        {tab === "stats" && <StatsTab area={area} areas={areas} items={items} assessments={assessments} withSubs={withSubs} />}
        {tab === "reviews" && <ReviewsTab area={area} assessments={assessments} />}
      </div>

      {editing && <AreaDialog area={area} onClose={() => setEditing(false)} />}
    </div>
  );
}

function BackLink() {
  return <AppLink to="/areas" className="mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-ink"><Icon name="chevron-start" className="size-3.5" />مجالات الحياة</AppLink>;
}

/* ------------------------------- overview ------------------------------- */

function Overview({ area, items, assessments, subs }: { area: LifeArea; items: AreaItem[] | undefined; assessments: Assessment[] | undefined; subs: LifeArea[] }) {
  const [, setTab] = useQueryParam("tab");
  if (!items || !assessments) return null;
  const stats = areaStats(items);
  const score = latestScore(assessments, area.id);
  const today = localDate();
  const upcoming = items.filter((i) => i.date && i.date >= today && !i.done).sort((a, b) => a.date!.localeCompare(b.date!)).slice(0, 6);
  const other = items.filter((i) => !["goal", "project", "task", "habit", "routine", "event", "note"].includes(i.type));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MiniStat icon="gauge" label="الرضا الشخصي" value={score ? <>{score.score}<span className="text-base text-faint">/10</span></> : "—"}
          hint={score ? <>{`آخر تقييم ${formatDay(score.date)}`}{score.previous !== null && <> · <Signed value={score.score - score.previous} /> عن السابق</>}</> : "قيّمه من عجلة الحياة"} />
        <MiniStat icon="goals" label="تقدم الأهداف القابلة للقياس" value={stats.measurableProgress === null ? "—" : `${stats.measurableProgress}%`}
          hint={stats.measurableGoals ? `متوسط ${stats.measurableGoals} أهداف بنتائج رئيسية` : "لا أهداف بنتائج رئيسية بعد"} />
        <MiniStat icon="flag" label="أهداف نشطة" value={stats.goalsActive} hint={`${stats.projectsOpen} مشاريع قيد العمل من ${stats.projects}`} />
        <MiniStat icon="tasks" label="مهام مفتوحة" value={stats.tasksOpen} hint={`${stats.habits} عادات · ${stats.routines} روتين · ${stats.notes} ملاحظات`} />
      </div>
      <p className="text-[11px] text-faint">الرضا شعورك أنت، والتقدم يُحسب من أهدافك. قلة النشاط في مجال لا تعني بالضرورة أن فيه مشكلة.</p>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="الرؤية والطموحات" icon="compass" action={<button type="button" className="text-xs text-accent" onClick={() => setTab("vision")}>تعديل</button>} />
          {area.vision ? <p className="whitespace-pre-line text-sm leading-7">{area.vision}</p> : <p className="text-sm text-faint">لم تكتب رؤيتك في هذا المجال بعد.</p>}
        </Card>
        <Card>
          <CardHeader title="قادم في هذا المجال" icon="calendar" />
          {upcoming.length ? <ul className="-mx-2">{upcoming.map((i) => <ItemRow key={`${i.type}:${i.id}`} item={i} />)}</ul> : <p className="text-sm text-faint">لا مواعيد أو آجال قادمة مرتبطة بهذا المجال.</p>}
        </Card>
      </div>

      {subs.length > 0 && (
        <Card>
          <CardHeader title="المجالات الفرعية" icon="layers" />
          <div className="flex flex-wrap gap-2">
            {subs.map((s) => (
              <AppLink key={s.id} to={`/areas?id=${s.id}`} style={areaStyle(s)} className="flex items-center gap-2 rounded-xl border border-line px-3 py-1.5 text-sm hover:border-[color:var(--area)]">
                <Icon name={s.icon} className="size-4 text-[color:var(--area)]" />{s.name}
              </AppLink>
            ))}
          </div>
        </Card>
      )}

      <LinkedPages area={area} items={other} />
    </div>
  );
}

/**
 * Pages and other linked things. Linking a page (e.g. a specialized module
 * like Quran or finance) to an area is data — no module knows area names.
 */
function LinkedPages({ area, items }: { area: LifeArea; items: AreaItem[] }) {
  const kernel = useKernel();
  const [picking, setPicking] = useState(false);
  const search = async (q: string): Promise<PickableItem[]> => (q.trim() ? (await kernel.entities.search(q, 60)).filter((e) => e.type === PAGE_ENTITY) : navPages([...kernel.nav]));
  return (
    <Card>
      <CardHeader title="صفحات ووحدات وعناصر مرتبطة" icon="link" action={<Button size="sm" variant="ghost" onClick={() => setPicking(true)}><Icon name="plus" className="size-3.5" />ربط صفحة</Button>} />
      {items.length === 0 ? (
        <p className="text-sm text-faint">اربط بهذا المجال الصفحات التي تخدمه (مثل التعلم أو التقويم) لتصل إليها من هنا مباشرة.</p>
      ) : (
        <ul className="-mx-2">
          {items.map((i) => (
            <ItemRow
              key={`${i.type}:${i.id}`}
              item={i}
              onUnlink={i.via === "link" && i.areaId === area.id ? () => void kernel.areas.unlink({ type: i.type, id: i.id }, area.id) : undefined}
            />
          ))}
        </ul>
      )}
      {picking && <EntityPicker title={`ربط صفحة بـ«${area.name}»`} search={search} onClose={() => setPicking(false)} onPick={(e) => void kernel.areas.link({ type: e.type, id: e.id }, area.id)} />}
    </Card>
  );
}

/* --------------------------------- vision -------------------------------- */

function VisionTab({ area }: { area: LifeArea }) {
  const kernel = useKernel();
  const save = (patch: Parameters<typeof kernel.areas.save>[0]) => void kernel.areas.save({ id: area.id, ...patch });
  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <Card>
        <CardHeader title="رؤيتي في هذا المجال" icon="compass" />
        <AutoSaveText value={area.vision} onSave={(vision) => save({ vision })} rows={8} label="رؤيتي في هذا المجال"
          placeholder="صف هذا الجانب من حياتك كما تريده أن يكون، وما تطمح إلى تحقيقه فيه…" />
        <p className="mt-2 text-[11px] text-muted">تُحفظ الكتابة تلقائياً عند الخروج من الخانة.</p>
      </Card>
      <Card className="space-y-4">
        <div>
          <p className="mb-2 text-xs font-semibold">وصف مختصر</p>
          <AutoSaveText value={area.description} onSave={(description) => save({ description })} rows={2} label="وصف مختصر" placeholder="ماذا يشمل هذا المجال؟" />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold">الأهمية في حياتك: {AREA_IMPORTANCE_LABEL[area.importance]}</p>
          <ChoiceChips value={area.importance} onChange={(importance) => save({ importance })} items={[1, 2, 3, 4, 5].map((v) => ({ value: v, label: String(v) }))} />
        </div>
        <div>
          <p className="mb-2 text-xs font-semibold">الأولوية الحالية</p>
          <ChoiceChips value={area.priority} onChange={(priority) => save({ priority })} items={(["high", "medium", "low"] as AreaPriority[]).map((p) => ({ value: p, label: AREA_PRIORITY_LABEL[p].replace("أولوية ", "") }))} />
          <p className="mt-2 text-[11px] text-muted">الأولوية تتغير مع مواسم حياتك، أما الأهمية فثابتة نسبياً.</p>
        </div>
      </Card>
    </div>
  );
}

function AutoSaveText({ value, onSave, rows, label, placeholder }: { value: string; onSave: (v: string) => void; rows: number; label: string; placeholder: string }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  useEffect(() => () => {
    const { text: t, value: v, onSave: save } = latest.current;
    if (t.trim() !== v) save(t);
  }, []);
  return (
    <Textarea aria-label={label} rows={rows} value={text} placeholder={placeholder}
      onFocus={() => { focused.current = true; }} onChange={(e) => setText(e.target.value)}
      onBlur={() => { focused.current = false; if (text.trim() !== value) onSave(text); }} />
  );
}

/* -------------------------------- sub-areas ------------------------------- */

function SubAreasTab({ area, subs, allItems }: { area: LifeArea; subs: LifeArea[]; allItems: AreaItem[] | undefined }) {
  const kernel = useKernel();
  const { areas } = useAreas();
  const [adding, setAdding] = useState(false);
  const sortable = useSortable(subs.map((s) => s.id), (ids) => void kernel.areas.reorder(ids), `subs-${area.id}`);
  const byId = new Map(subs.map((s) => [s.id, s]));
  return (
    <Card>
      <CardHeader title="المجالات الفرعية" icon="layers" action={<Button size="sm" variant="subtle" onClick={() => setAdding(true)}><Icon name="plus" className="size-3.5" />مجال فرعي</Button>} />
      {subs.length === 0 ? (
        <EmptyState icon="layers" title="لا مجالات فرعية" hint="قسّم المجال إلى جوانب أصغر، مثل: القرآن، الأذكار، الأدعية داخل الجانب الإيماني." />
      ) : (
        <ul className="space-y-2">
          {sortable.order.map((id) => {
            const s = byId.get(id)!;
            const stats = allItems ? areaStats(itemsOfArea(allItems, areas, s.id)) : null;
            return (
              <li key={id} {...sortable.item(id)} style={areaStyle(s)} className={cn("relative flex items-center gap-3 rounded-2xl border border-line bg-surface p-3", sortable.draggingId === id && "opacity-80 ring-2 ring-[color:var(--area)]")}>
                <span {...sortable.handle(id, `ترتيب «${s.name}»`)} className="relative z-10 grid size-8 place-items-center rounded-lg text-faint hover:bg-surface-2"><Icon name="grip" className="size-4" /></span>
                <AreaIcon area={s} size="sm" />
                <AppLink to={`/areas?id=${s.id}`} className="min-w-0 flex-1 after:absolute after:inset-0 after:content-['']">
                  <span className="block truncate text-sm font-semibold">{s.name}</span>
                  {stats && <span className="block truncate text-[11px] text-muted">{stats.goalsActive} أهداف · {stats.tasksOpen} مهام · {stats.habits + stats.routines} عادات</span>}
                </AppLink>
                <PriorityBadge area={s} />
              </li>
            );
          })}
        </ul>
      )}
      {adding && <AreaDialog parentId={area.id} onClose={() => setAdding(false)} />}
    </Card>
  );
}

/* ---------------------------------- items --------------------------------- */

const TAB_COPY: Partial<Record<AreaTab, { title: string; icon: string; empty: string; manage?: { to: string; label: string } }>> = {
  goals: { title: "الأهداف المرتبطة", icon: "goals", empty: "لا أهداف في هذا المجال. اختر المجال عند إنشاء هدف، أو اربط هدفاً موجوداً.", manage: { to: "/goals", label: "صفحة الأهداف" } },
  projects: { title: "المشاريع المرتبطة", icon: "layers", empty: "المشاريع تنتمي لمجال هدفها تلقائياً، ويمكنك ربط مشروع مباشرة.", manage: { to: "/goals", label: "صفحة المشاريع" } },
  tasks: { title: "المهام", icon: "tasks", empty: "لا مهام هنا. أضف مهمة للمجال، أو اربط مهمة موجودة. مهام المشاريع تظهر تلقائياً." },
  habits: { title: "العادات والروتين", icon: "habits", empty: "لا عادات أو روتين في هذا المجال. اختر المجال عند إنشاء عادة أو روتين.", manage: { to: "/habits", label: "صفحة العادات" } },
  events: { title: "الأنشطة والمواعيد", icon: "calendar", empty: "اربط مواعيد التقويم وأنشطتك بهذا المجال لتظهر هنا.", manage: { to: "/calendar", label: "التقويم" } },
  notes: { title: "الملاحظات والأفكار", icon: "notebook", empty: "لا ملاحظات هنا. أضف فكرة أو اربط ملاحظة موجودة." },
};

function ItemsTab({ area, tab, items, ownArea }: { area: LifeArea; tab: AreaTab; items: AreaItem[] | undefined; ownArea: (i: AreaItem) => LifeArea | undefined }) {
  const kernel = useKernel();
  const types = TAB_TYPES[tab]!;
  const copy = TAB_COPY[tab]!;
  const [picking, setPicking] = useState(false);
  const [showDone, setShowDone] = useState(false);
  if (!items) return null;
  const list = items.filter((i) => types.includes(i.type));
  const open = list.filter((i) => !i.done);
  const done = list.filter((i) => i.done);
  const search = async (q: string): Promise<PickableItem[]> => (await kernel.entities.search(q, 60)).filter((e) => types.includes(e.type));

  return (
    <Card>
      <CardHeader title={copy.title} icon={copy.icon} action={
        <div className="flex flex-wrap gap-2">
          {copy.manage && <AppLink to={copy.manage.to} className="inline-flex h-8 items-center rounded-xl px-3 text-xs text-muted hover:bg-surface-2 hover:text-ink">{copy.manage.label}</AppLink>}
          <Button size="sm" variant="subtle" onClick={() => setPicking(true)}><Icon name="link" className="size-3.5" />ربط عنصر</Button>
        </div>
      } />
      {(tab === "tasks" || tab === "notes") && <QuickAdd area={area} kind={tab} />}
      {list.length === 0 ? <EmptyState icon={copy.icon} title="لا شيء هنا بعد" hint={copy.empty} /> : (
        <>
          <ul className="-mx-2">{open.map((i) => <ItemRow key={`${i.type}:${i.id}`} item={i} area={ownArea(i)} onUnlink={i.via === "link" ? () => void kernel.areas.unlink({ type: i.type, id: i.id }, i.areaId) : undefined} />)}</ul>
          {done.length > 0 && (
            <div className="mt-3 border-t border-line pt-3">
              <button type="button" className="text-xs text-muted hover:text-ink" onClick={() => setShowDone((s) => !s)}>{showDone ? "إخفاء المنجز" : `المنجز (${done.length})`}</button>
              {showDone && <ul className="-mx-2 mt-2">{done.map((i) => <ItemRow key={`${i.type}:${i.id}`} item={i} area={ownArea(i)} onUnlink={i.via === "link" ? () => void kernel.areas.unlink({ type: i.type, id: i.id }, i.areaId) : undefined} />)}</ul>}
            </div>
          )}
        </>
      )}
      {picking && <EntityPicker title={`ربط بـ«${area.name}»`} search={search} onClose={() => setPicking(false)} onPick={(e) => void kernel.areas.link({ type: e.type, id: e.id }, area.id)} />}
    </Card>
  );
}

/** Create a task or a note straight into the area (through the owning module's public tool). */
function QuickAdd({ area, kind }: { area: LifeArea; kind: "tasks" | "notes" }) {
  const kernel = useKernel();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const tool = kind === "tasks" ? "planning_create_task" : "notes_create";
  const available = kernel.aiTools().some((t) => t.name === tool);
  if (!available) return null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    try {
      const created = await kernel.runTool<{ id: string }>(tool, kind === "tasks" ? { title: title.trim() } : { title: title.trim(), text: "" });
      await kernel.areas.link({ type: kind === "tasks" ? "task" : "note", id: created.id }, area.id);
      setTitle("");
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  };
  return (
    <form onSubmit={submit} className="mb-4 flex gap-2">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={kind === "tasks" ? `مهمة جديدة في «${area.name}»…` : `فكرة أو ملاحظة في «${area.name}»…`} aria-label={kind === "tasks" ? "مهمة جديدة" : "ملاحظة جديدة"} />
      <Button type="submit" variant="subtle" disabled={!title.trim()}><Icon name="plus" className="size-4" />إضافة</Button>
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </form>
  );
}

/* ---------------------------------- stats --------------------------------- */

function StatsTab({ area, areas, items, assessments, withSubs }: { area: LifeArea; areas: LifeArea[]; items: AreaItem[] | undefined; assessments: Assessment[] | undefined; withSubs: boolean }) {
  const kernel = useKernel();
  const ids = withSubs ? [area.id, ...areaDescendants(areas, area.id)] : [area.id];
  const weeks = useLiveQuery(async () => {
    const today = localDate();
    const ranges = Array.from({ length: 12 }, (_, i) => ({ from: addDays(today, -7 * (12 - i) + 1), to: addDays(today, -7 * (11 - i)) }));
    const reports = await kernel.metricsMany(ranges);
    return ranges.map((r, i) => {
      const byArea = reports[i]!.metrics.find((m) => m.id === "habits-rate")?.byArea ?? {};
      return { label: formatDay(r.from), value: ids.reduce((s, id) => s + (byArea[id] ?? 0), 0) };
    });
  }, [kernel, ids.join()]);
  if (!items || !assessments) return null;
  const stats = areaStats(items);
  const series = scoreSeries(assessments, area.id);
  const hasHabitData = weeks?.some((w) => w.value > 0);

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader title="تطور الرضا (من 10)" icon="gauge" />
        {series.length < 2 ? <p className="text-sm text-faint">{series.length ? "تقييم واحد فقط حتى الآن. يظهر التطور بعد التقييم الثاني." : "لم تقيّم هذا المجال بعد في عجلة الحياة."}</p>
          : <LineChart data={series.map((s) => ({ label: formatDay(s.date), value: s.score }))} min={0} max={10} ariaLabel="تطور الرضا عن المجال" />}
      </Card>
      <Card>
        <CardHeader title="إنجاز العادات أسبوعياً" icon="habits" />
        {!hasHabitData ? <p className="text-sm text-faint">لا إنجازات مسجلة لعادات هذا المجال في آخر 12 أسبوعاً.</p>
          : <BarChart data={weeks!.map((w) => ({ ...w, display: `${w.value} مرة` }))} ariaLabel="مرات إنجاز عادات المجال لكل أسبوع" />}
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="ملخص بالأرقام" icon="chart" />
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
          <Fact label="أهداف نشطة / منجزة" value={`${stats.goalsActive} / ${stats.goalsDone}`} />
          <Fact label="مشاريع مفتوحة / الكل" value={`${stats.projectsOpen} / ${stats.projects}`} />
          <Fact label="مهام مفتوحة / منجزة" value={`${stats.tasksOpen} / ${stats.tasksDone}`} />
          <Fact label="عادات / روتين" value={`${stats.habits} / ${stats.routines}`} />
          <Fact label="مواعيد وأنشطة" value={String(stats.events)} />
          <Fact label="ملاحظات" value={String(stats.notes)} />
          <Fact label="عناصر أخرى" value={String(stats.other)} />
          <Fact label="تقدم الأهداف القابلة للقياس" value={stats.measurableProgress === null ? "—" : `${stats.measurableProgress}%`} />
        </dl>
        {stats.measurableProgress !== null && <Progress value={stats.measurableProgress} className="mt-4" />}
      </Card>
    </div>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return <div><dt className="text-[11px] text-muted">{label}</dt><dd className="mt-1 font-display text-lg font-semibold">{value}</dd></div>;
}

/* --------------------------------- reviews -------------------------------- */

function ReviewsTab({ area, assessments }: { area: LifeArea; assessments: Assessment[] | undefined }) {
  if (!assessments) return null;
  const rated = assessments.filter((a) => typeof a.scores[area.id] === "number");
  return (
    <Card>
      <CardHeader title="سجل التقييمات" icon="layers" action={<AppLink to="/areas?tab=wheel" className="text-xs text-accent">تقييم جديد</AppLink>} />
      {rated.length === 0 ? <EmptyState icon="gauge" title="لا تقييمات بعد" hint="قيّم رضاك عن مجالات حياتك من «عجلة الحياة»، وسيظهر السجل هنا." /> : (
        <ul className="divide-y divide-line">
          {rated.map((a, i) => {
            const prev = rated[i + 1]?.scores[area.id];
            const score = a.scores[area.id]!;
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="w-28 text-sm">{formatDay(a.date, { year: true })}</span>
                <span className="rounded-lg bg-surface-2 px-2 py-0.5 text-[11px] text-muted">{PERIOD_LABEL[a.period]}</span>
                <Satisfaction score={score} />
                {typeof prev === "number" && <span className={cn("text-xs", score > prev ? "text-accent" : score < prev ? "text-warn" : "text-faint")}><Signed value={score - prev} /></span>}
                {a.notes[area.id] && <p className="w-full text-xs leading-relaxed text-muted">{a.notes[area.id]}</p>}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
