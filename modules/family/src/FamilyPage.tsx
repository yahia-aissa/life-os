import { formatDay, formatTime, localDate, matchesSearch, type AreaItem } from "@life-os/kernel";
import { AppLink, AreaOptions, useKernel, useLiveQuery, useModuleContext, usePin, useQueryParam, useSharedLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, CheckboxField, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, PageHeader, PinToggle, Progress, Select, Stat, SwitchField, Tabs, Textarea } from "@life-os/ui";
import { useMemo, useState } from "react";
import { activityLists, createFamilyService, nextOccurrence, upcomingOccasions, yearsOn } from "./service";
import { ACTIVITY_KIND_LABEL, ACTIVITY_STATUS_LABEL, MODULE_ID, OCCASION_KIND_LABEL, PERSON_ENTITY, type Activity, type ActivityKind, type ActivityStatus, type Occasion, type OccasionKind, type Person } from "./types";

export type FamilyTab = "overview" | "people" | "occasions" | "activities" | "responsibilities" | "goals";
export const FAMILY_TABS: { value: FamilyTab; label: string }[] = [
  { value: "overview", label: "النظرة العامة" },
  { value: "people", label: "دليل العلاقات" },
  { value: "occasions", label: "المناسبات" },
  { value: "activities", label: "الأنشطة المشتركة" },
  { value: "responsibilities", label: "المسؤوليات" },
  { value: "goals", label: "الأهداف والمشاريع" },
];
const REMIND = [{ value: "", label: "بلا تذكير" }, { value: "0", label: "في يومها" }, { value: "1", label: "قبل يوم" }, { value: "3", label: "قبل 3 أيام" }, { value: "7", label: "قبل أسبوع" }];
const inDaysLabel = (n: number) => (n === 0 ? "اليوم" : n === 1 ? "غداً" : n === 2 ? "بعد يومين" : n <= 10 ? `بعد ${n} أيام` : `بعد ${n} يوماً`);
const toMin = (t: string) => { const m = /^(\d{2}):(\d{2})$/.exec(t); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const toTime = (m: number | null) => (m === null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const err = (e: unknown) => (e instanceof Error ? e.message : String(e));

function useFamily() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createFamilyService(ctx), [ctx]);
  // one query for every tab and dialog (CLAUDE.md rule 14)
  const data = useSharedLiveQuery(ctx, "family", async () => {
    const [groups, people, occasions, activities, settings] = await Promise.all([service.listGroups(), service.listPeople(), service.listOccasions(), service.listActivities(), service.getSettings()]);
    return { groups, people, occasions, activities, settings };
  });
  return { service, data };
}
type FData = NonNullable<ReturnType<typeof useFamily>["data"]>;
type Service = ReturnType<typeof createFamilyService>;
type Open = { type: "person"; person?: Person } | { type: "occasion"; occasion?: Occasion; personId?: string } | { type: "activity"; activity?: Activity; personId?: string } | { type: "responsibility"; personId?: string } | { type: "settings" } | null;

/** Family items of other modules (tasks, goals, projects) in the chosen area, by reference. */
function useAreaWork(service: Service) {
  return useLiveQuery(() => service.areaItems(), [service]);
}

export function FamilyPage() {
  const { service, data } = useFamily();
  const [tabParam, setTab] = useQueryParam("tab");
  const [personId, setPersonId] = useQueryParam("person");
  const [open, setOpen] = useState<Open>(null);
  const pin = usePin({ type: "page", id: "family" });
  const tab: FamilyTab = FAMILY_TABS.some((t) => t.value === tabParam) ? (tabParam as FamilyTab) : "overview";
  if (!data) return <div className="mx-auto h-40 max-w-5xl animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  const props = { data, service, setOpen };
  const person = personId ? data.people.find((p) => p.id === personId) : undefined;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="العائلة والعلاقات"
        subtitle="تنظيمك الشخصي لعلاقاتك؛ لا يُشارك مع أحد."
        action={
          <div className="flex flex-wrap gap-2">
            <PinToggle pinned={pin.pinned} toggle={pin.toggle} label="العائلة والعلاقات" />
            <Button variant="ghost" onClick={() => setOpen({ type: "settings" })}><Icon name="settings" className="size-4" />الإعدادات</Button>
          </div>
        }
      />
      <div className="mb-4 overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => { setPersonId(null); setTab(v === "overview" ? null : v); }} items={FAMILY_TABS} /></div>
      {tab === "overview" && <Overview {...props} setTab={setTab} />}
      {tab === "people" && (personId
        ? person ? <PersonPage {...props} person={person} onBack={() => setPersonId(null)} /> : <Card><p className="mb-3 text-sm">الشخص غير موجود أو حُذف.</p><Button size="sm" variant="ghost" onClick={() => setPersonId(null)}>الدليل</Button></Card>
        : <People {...props} openPerson={setPersonId} />)}
      {tab === "occasions" && <Occasions {...props} />}
      {tab === "activities" && <Activities {...props} />}
      {tab === "responsibilities" && <Responsibilities {...props} />}
      {tab === "goals" && <Goals {...props} />}

      {open?.type === "person" && <PersonDialog data={data} service={service} person={open.person} onClose={() => setOpen(null)} />}
      {open?.type === "occasion" && <OccasionDialog data={data} service={service} occasion={open.occasion} personId={open.personId} onClose={() => setOpen(null)} />}
      {open?.type === "activity" && <ActivityDialog data={data} service={service} activity={open.activity} personId={open.personId} onClose={() => setOpen(null)} />}
      {open?.type === "responsibility" && <ResponsibilityDialog data={data} service={service} personId={open.personId} onClose={() => setOpen(null)} />}
      {open?.type === "settings" && <SettingsDialog data={data} service={service} onClose={() => setOpen(null)} />}
    </div>
  );
}

type ViewProps = { data: FData; service: Service; setOpen: (o: Open) => void };
const names = (data: FData, ids: string[]) => ids.map((id) => data.people.find((p) => p.id === id)?.name).filter(Boolean).join("، ");

/* -------------------------------- overview ------------------------------- */
function Overview({ data, service, setOpen, setTab }: ViewProps & { setTab: (t: string | null) => void }) {
  const kernel = useKernel();
  const today = localDate();
  const occ = upcomingOccasions(data.occasions, today, 30);
  const acts = activityLists(data.activities, today);
  const work = useAreaWork(service);
  const tasks = (work ?? []).filter((i) => i.type === "task" && !i.done);
  const goals = (work ?? []).filter((i) => i.type === "goal" || i.type === "project");
  const area = useLiveQuery(async () => (data.settings.areaId ? (await kernel.areas.list()).find((a) => a.id === data.settings.areaId) ?? null : null), [kernel, data.settings.areaId]);
  const empty = !data.people.length && !data.occasions.length && !data.activities.length;
  return (
    <div className="space-y-4">
      {empty && (
        <Card>
          <EmptyState icon="users" title="ابدأ بمن حولك" hint="أضف أفراد عائلتك وأصدقاءك في مجموعات تختارها، ثم مناسباتهم المهمة والأنشطة التي تخطط لها معهم." />
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => setOpen({ type: "person" })}><Icon name="plus" className="size-4" />شخص</Button>
            <Button variant="subtle" onClick={() => setOpen({ type: "occasion" })}><Icon name="occasion" className="size-4" />مناسبة</Button>
          </div>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon="occasion" label="مناسبات خلال 30 يوماً" value={occ.length} delta={occ[0] ? `الأقرب: ${occ[0].o.title} ${inDaysLabel(occ[0].inDays)}` : "لا شيء قريب"} />
        <Stat icon="users" label="أنشطة مخططة" value={acts.upcoming.length} delta={acts.ideas.length ? `${acts.ideas.length} أفكار بلا موعد` : "لا أفكار معلقة"} />
        <Stat icon="tasks" label="مسؤوليات حالية" value={tasks.length} delta="من «المهام» في مجال العائلة" />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="المناسبات القادمة" icon="occasion" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "occasion" })}><Icon name="plus" className="size-3.5" />مناسبة</Button>} />
          <OccasionList items={occ.slice(0, 6)} data={data} setOpen={setOpen} empty="لا مناسبات خلال الثلاثين يوماً القادمة." />
        </Card>
        <Card>
          <CardHeader title="الأنشطة المخططة" icon="users" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "activity" })}><Icon name="plus" className="size-3.5" />نشاط</Button>} />
          <ActivityList list={[...acts.overdue, ...acts.upcoming].slice(0, 6)} data={data} service={service} setOpen={setOpen} empty="لا أنشطة مخططة. زيارة، لقاء، نزهة…" />
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="المسؤوليات الحالية" icon="tasks" action={<Button size="sm" variant="ghost" onClick={() => setTab("responsibilities")}>الكل</Button>} />
          <TaskList items={tasks.slice(0, 6)} empty="لا مسؤوليات مفتوحة." />
        </Card>
        <Card>
          <CardHeader title="الأهداف والمشاريع العائلية" icon="goals" action={<Button size="sm" variant="ghost" onClick={() => setTab("goals")}>الكل</Button>} />
          <GoalList items={goals.slice(0, 5)} />
        </Card>
      </div>
      {area === null && data.settings.areaId ? (
        <p className="text-center text-xs text-muted">المجال المرتبط غير موجود؛ اختر مجالاً من <button type="button" className="text-accent" onClick={() => setOpen({ type: "settings" })}>الإعدادات</button>.</p>
      ) : area ? <p className="text-center text-xs text-muted">مرتبطة بمجال «{area.name}»: المسؤوليات والأهداف والمشاريع تُقرأ منه، وتظهر الوحدة في صفحته.</p> : null}
    </div>
  );
}

function OccasionList({ items, data, setOpen, empty }: { items: ReturnType<typeof upcomingOccasions>; data: FData; setOpen: (o: Open) => void; empty: string }) {
  if (!items.length) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <ul className="space-y-1.5">{items.map(({ o, day, inDays, years }) => (
      <li key={`${o.id}-${day}`}>
        <button type="button" className="flex w-full items-center gap-2 text-start text-sm hover:text-accent" onClick={() => setOpen({ type: "occasion", occasion: o })}>
          <Icon name={o.kind === "birthday" ? "cake" : "occasion"} className="size-4 text-muted" />
          <span className="min-w-0 flex-1 truncate">{o.title}{years && years > 0 && (o.kind === "birthday" || o.kind === "anniversary") ? <span className="text-muted"> ({years})</span> : null}{o.personIds.length ? <span className="text-[11px] text-muted"> · {names(data, o.personIds)}</span> : null}</span>
          <span className={cn("text-xs", inDays <= 1 ? "text-accent" : "text-muted")}>{inDaysLabel(inDays)} · {formatDay(day)}</span>
        </button>
      </li>
    ))}</ul>
  );
}

function ActivityList({ list, data, service, setOpen, empty }: { list: Activity[]; data: FData; service: Service; setOpen: (o: Open) => void; empty: string }) {
  const today = localDate();
  if (!list.length) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <ul className="space-y-2">{list.map((a) => (
      <li key={a.id} className="flex items-start gap-2 text-sm">
        <Icon name="users" className="mt-0.5 size-4 text-muted" />
        <button type="button" className="min-w-0 flex-1 text-start hover:text-accent" onClick={() => setOpen({ type: "activity", activity: a })}>
          <span className={cn("block truncate", a.status === "done" && "text-muted line-through")}>{a.title}</span>
          <span className="block truncate text-[11px] text-muted">{[ACTIVITY_KIND_LABEL[a.kind], a.date ? `${formatDay(a.date, { weekday: true })}${a.start !== null ? ` ${formatTime(a.start)}` : ""}` : "بلا موعد", a.place, names(data, a.personIds)].filter(Boolean).join(" · ")}</span>
        </button>
        {a.status === "planned" && a.date && a.date < today && <Badge tone="warn">فات موعده</Badge>}
        {a.status === "planned" && <Button size="sm" variant="ghost" onClick={() => service.setActivityStatus(a.id, "done")}>تم</Button>}
      </li>
    ))}</ul>
  );
}

type TaskRow = Pick<AreaItem, "id" | "title" | "done" | "subtitle">;
function TaskList({ items, empty }: { items: TaskRow[]; empty: string }) {
  const kernel = useKernel();
  if (!items.length) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <ul className="space-y-1.5">{items.map((t) => (
      <li key={t.id} className="flex items-center gap-2 text-sm">
        <CheckboxField checked={!!t.done} onChange={(v) => void kernel.runTool("planning_set_done", { taskId: t.id, done: v })} label={t.title} className="flex-1" />
        {t.subtitle && <span className="text-[11px] text-muted">{((x) => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? formatDay(x) : x))(t.subtitle.replace(/^مهمة · /, ""))}</span>}
      </li>
    ))}</ul>
  );
}

function GoalList({ items }: { items: AreaItem[] }) {
  if (!items.length) return <p className="text-xs text-muted">لا أهداف أو مشاريع في مجال العائلة. أنشئها في «الأهداف» أو «المشاريع» واختر لها هذا المجال.</p>;
  return (
    <ul className="space-y-2">{items.map((g) => (
      <li key={`${g.type}:${g.id}`} className="text-sm">
        <div className="flex items-center gap-2">
          <Icon name={g.icon} className="size-4 text-muted" />
          <AppLink to={g.path} className={cn("min-w-0 flex-1 truncate hover:text-accent", g.done && "text-muted line-through")}>{g.title}</AppLink>
          <span className="text-[11px] text-muted">{g.type === "goal" ? "هدف" : "مشروع"}</span>
          {typeof g.progress === "number" && <span className="w-10 text-end text-xs tabular-nums">{g.progress}%</span>}
        </div>
        {typeof g.progress === "number" && <Progress value={g.progress} className="mt-1" />}
      </li>
    ))}</ul>
  );
}

/* ----------------------------- the directory ----------------------------- */
function People({ data, service, setOpen, openPerson }: ViewProps & { openPerson: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState("");
  const [newGroup, setNewGroup] = useState("");
  const [editGroup, setEditGroup] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState("");
  const list = data.people.filter((p) => (!group || (group === "none" ? !p.groupIds.length : p.groupIds.includes(group))) && (!q || matchesSearch(`${p.name} ${p.relation}`, q)));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الصلة…" aria-label="بحث في الدليل" className="min-w-44 flex-1" />
        <Button onClick={() => setOpen({ type: "person" })}><Icon name="plus" className="size-4" />شخص</Button>
      </div>
      <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="المجموعات">
        {[{ id: "", name: `الكل (${data.people.length})` }, ...data.groups.map((g) => ({ id: g.id, name: `${g.name} (${data.people.filter((p) => p.groupIds.includes(g.id)).length})` })), ...(data.people.some((p) => !p.groupIds.length) ? [{ id: "none", name: "بلا مجموعة" }] : [])].map((g) => (
          <button key={g.id || "all"} type="button" aria-pressed={group === g.id} onClick={() => setGroup(g.id)} className={cn("rounded-full border px-3 py-1 text-xs", group === g.id ? "border-accent bg-accent/15 text-accent" : "border-line text-muted hover:text-ink")}>{g.name}</button>
        ))}
      </div>
      <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
        {list.map((p) => (
          <Card key={p.id}>
            <button type="button" className="flex w-full items-center gap-3 text-start" onClick={() => openPerson(p.id)}>
              <span className="grid size-10 place-items-center rounded-full bg-surface-2 text-sm font-semibold">{p.name.trim().slice(0, 1)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{p.name}</span><span className="block truncate text-xs text-muted">{[p.relation, p.groupIds.map((g) => data.groups.find((x) => x.id === g)?.name).filter(Boolean).join("، ")].filter(Boolean).join(" · ") || "—"}</span></span>
            </button>
          </Card>
        ))}
      </div>
      {!list.length && <Card><EmptyState icon="users" title={data.people.length ? "لا أحد يطابق" : "الدليل فارغ"} hint={data.people.length ? undefined : "أضف أفراد العائلة والأصدقاء والمعارف. كل المعلومات اختيارية ما عدا الاسم."} /></Card>}
      <Card>
        <CardHeader title="المجموعات" icon="tags" />
        <ul className="mb-3 space-y-1.5">{data.groups.map((g) => (
          <li key={g.id} className="flex items-center gap-2 text-sm">
            {editGroup?.id === g.id ? (
              <form className="flex flex-1 gap-2" onSubmit={async (e) => { e.preventDefault(); try { await service.saveGroup(editGroup); setEditGroup(null); setError(""); } catch (x) { setError(err(x)); } }}>
                <Input autoFocus value={editGroup.name} onChange={(e) => setEditGroup({ ...editGroup, name: e.target.value })} aria-label={`اسم ${g.name}`} className="h-8 flex-1" /><Button size="sm" type="submit">حفظ</Button>
              </form>
            ) : <button type="button" className="flex-1 text-start hover:text-accent" onClick={() => setEditGroup({ id: g.id, name: g.name })}>{g.name}</button>}
            <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف مجموعة ${g.name}`} onClick={() => service.removeGroup(g.id)}><Icon name="trash" className="size-3.5" /></Button>
          </li>
        ))}</ul>
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); try { await service.saveGroup({ name: newGroup }); setNewGroup(""); setError(""); } catch (x) { setError(err(x)); } }}>
          <Input value={newGroup} onChange={(e) => setNewGroup(e.target.value)} placeholder="العائلة، الأصدقاء، الجيران، الزملاء…" aria-label="مجموعة جديدة" className="h-9 flex-1" />
          <Button size="sm" type="submit" disabled={!newGroup.trim()}>إضافة</Button>
        </form>
        {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
        <p className="mt-2 text-[11px] text-muted">حذف المجموعة لا يحذف أفرادها.</p>
      </Card>
    </div>
  );
}

function PersonPage({ data, service, setOpen, person: p, onBack }: ViewProps & { person: Person; onBack: () => void }) {
  const kernel = useKernel();
  const pin = usePin({ type: PERSON_ENTITY, id: p.id });
  const [confirm, setConfirm] = useState(false);
  const today = localDate();
  const linked = useLiveQuery(async () => {
    const links = await kernel.links.to({ type: PERSON_ENTITY, id: p.id }, "about");
    const tasks = await kernel.entities.resolveMany("task", links.filter((l) => l.sourceType === "task").map((l) => l.sourceId));
    const notes = await kernel.entities.resolveMany("note", links.filter((l) => l.sourceType === "note").map((l) => l.sourceId));
    return { tasks, notes };
  }, [kernel, p.id]);
  const occ = data.occasions.filter((o) => o.personIds.includes(p.id)).map((o) => ({ o, day: nextOccurrence(o, today) })).sort((a, b) => (a.day ?? "9999").localeCompare(b.day ?? "9999"));
  const acts = data.activities.filter((a) => a.personIds.includes(p.id)).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />الدليل</Button>
      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <span className="grid size-12 place-items-center rounded-full bg-surface-2 text-lg font-semibold">{p.name.trim().slice(0, 1)}</span>
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-xl font-semibold">{p.name}</h2>
            <p className="text-sm text-muted">{[p.relation, p.groupIds.map((g) => data.groups.find((x) => x.id === g)?.name).filter(Boolean).join("، ")].filter(Boolean).join(" · ")}</p>
            <div className="flex flex-wrap gap-3 text-sm">
              {p.phone && <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="flex items-center gap-1 hover:text-accent" dir="ltr"><Icon name="phone" className="size-3.5" />{p.phone}</a>}
              {p.email && <a href={`mailto:${p.email}`} className="flex items-center gap-1 hover:text-accent" dir="ltr"><Icon name="mail" className="size-3.5" />{p.email}</a>}
            </div>
            {p.note && <p className="whitespace-pre-line text-sm">{p.note}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen({ type: "person", person: p })}><Icon name="edit" className="size-3.5" />تعديل</Button>
            <PinToggle pinned={pin.pinned} toggle={pin.toggle} label={p.name} />
          </div>
        </div>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="المناسبات" icon="occasion" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "occasion", personId: p.id })}><Icon name="plus" className="size-3.5" />مناسبة</Button>} />
          {occ.length ? <ul className="space-y-1.5 text-sm">{occ.map(({ o, day }) => <li key={o.id}><button type="button" className="flex w-full justify-between gap-2 text-start hover:text-accent" onClick={() => setOpen({ type: "occasion", occasion: o })}><span>{o.title}</span><span className="text-xs text-muted">{day ? formatDay(day, { year: true }) : "مضت"}</span></button></li>)}</ul> : <p className="text-xs text-muted">ميلاد، ذكرى، مناسبة…</p>}
        </Card>
        <Card>
          <CardHeader title="الأنشطة المشتركة" icon="users" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "activity", personId: p.id })}><Icon name="plus" className="size-3.5" />نشاط</Button>} />
          <ActivityList list={acts} data={data} service={service} setOpen={setOpen} empty="زيارة، لقاء، نزهة…" />
        </Card>
        <Card>
          <CardHeader title="المسؤوليات" icon="tasks" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "responsibility", personId: p.id })}><Icon name="plus" className="size-3.5" />مسؤولية</Button>} />
          {linked?.tasks.length ? <TaskList items={linked.tasks} empty="" /> : <p className="text-xs text-muted">مهام تخصه (تبقى في «المهام»).</p>}
        </Card>
        <Card>
          <CardHeader title="ملاحظات" icon="notebook" action={<Button size="sm" variant="ghost" onClick={async () => { const n = await kernel.runTool<{ id: string }>("notes_create", { title: `عن ${p.name}`, text: "" }); await kernel.links.link({ type: "note", id: n.id }, { type: PERSON_ENTITY, id: p.id }, "about"); }}><Icon name="plus" className="size-3.5" />ملاحظة</Button>} />
          {linked?.notes.length ? <ul className="space-y-1 text-sm">{linked.notes.map((n) => <li key={n.id}><AppLink to={n.path} className="hover:text-accent">{n.title}</AppLink></li>)}</ul> : <p className="text-xs text-muted">ملاحظات أطول تبقى في «الملاحظات» وترتبط به.</p>}
        </Card>
      </div>
      <div className="flex justify-center"><Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirm(true)}><Icon name="trash" className="size-3.5" />حذف من الدليل</Button></div>
      {confirm && (
        <Dialog open onClose={() => setConfirm(false)} title={`حذف «${p.name}»؟`} footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removePerson(p.id); onBack(); }}>حذف</Button></>}>
          <p className="text-sm">يُحذف من الدليل. المناسبات والأنشطة تبقى دون اسمه، والمهام والملاحظات تبقى في أماكنها.</p>
        </Dialog>
      )}
    </div>
  );
}

/* -------------------------------- occasions ------------------------------ */
function Occasions({ data, setOpen }: ViewProps) {
  const today = localDate();
  const rows = data.occasions.map((o) => ({ o, day: nextOccurrence(o, today) }));
  const coming = rows.filter((x) => x.day).sort((a, b) => a.day!.localeCompare(b.day!));
  const past = rows.filter((x) => !x.day);
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><p className="flex-1 text-sm text-muted">تظهر في التقويم وصفحة اليوم، ويصلك التذكير في الوقت الذي تختاره.</p><Button onClick={() => setOpen({ type: "occasion" })}><Icon name="plus" className="size-4" />مناسبة</Button></div>
      <Card>
        {coming.length ? (
          <ul className="divide-y divide-line/60">{coming.map(({ o, day }) => {
            const years = yearsOn(o, day!);
            return (
              <li key={o.id}>
                <button type="button" className="flex w-full items-center gap-3 py-2.5 text-start text-sm hover:text-accent" onClick={() => setOpen({ type: "occasion", occasion: o })}>
                  <Icon name={o.kind === "birthday" ? "cake" : "occasion"} className="size-4 text-muted" />
                  <span className="min-w-0 flex-1"><span className="block truncate">{o.title}{years && years > 0 && (o.kind === "birthday" || o.kind === "anniversary") ? ` (${years})` : ""}</span><span className="block truncate text-[11px] text-muted">{[OCCASION_KIND_LABEL[o.kind], o.yearly ? "كل سنة" : "مرة واحدة", names(data, o.personIds), o.remindDays === null ? "" : o.remindDays === 0 ? "تذكير في يومها" : `تذكير قبل ${o.remindDays} أيام`].filter(Boolean).join(" · ")}</span></span>
                  <span className="text-xs text-muted">{formatDay(day!, { year: true })}</span>
                </button>
              </li>
            );
          })}</ul>
        ) : <EmptyState icon="occasion" title="لا مناسبات قادمة" hint="ميلاد، ذكرى زواج، عقيقة، عودة من الحج…" />}
      </Card>
      {past.length > 0 && <Card><CardHeader title="مناسبات مضت" icon="history" /><ul className="space-y-1 text-sm">{past.map(({ o }) => <li key={o.id}><button type="button" className="hover:text-accent" onClick={() => setOpen({ type: "occasion", occasion: o })}>{o.title} <span className="text-xs text-muted">{formatDay(o.date, { year: true })}</span></button></li>)}</ul></Card>}
    </div>
  );
}

/* ------------------------------- activities ------------------------------ */
function Activities({ data, service, setOpen }: ViewProps) {
  const l = activityLists(data.activities, localDate());
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><p className="flex-1 text-sm text-muted">الأنشطة ذات الموعد تظهر في التقويم وصفحة اليوم.</p><Button onClick={() => setOpen({ type: "activity" })}><Icon name="plus" className="size-4" />نشاط</Button></div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader title="المخطط لها" icon="calendar" /><ActivityList list={[...l.overdue, ...l.upcoming]} data={data} service={service} setOpen={setOpen} empty="لا أنشطة مخططة." /></Card>
        <Card><CardHeader title="أفكار بلا موعد" icon="sparkles" /><ActivityList list={l.ideas} data={data} service={service} setOpen={setOpen} empty="دوّن فكرة نزهة أو زيارة، وحدد موعدها لاحقاً." /></Card>
      </div>
      {l.past.length > 0 && <Card><CardHeader title="ما تم أو أُلغي" icon="history" /><ActivityList list={l.past.slice(0, 20)} data={data} service={service} setOpen={setOpen} empty="" /></Card>}
    </div>
  );
}

/* ---------------------------- responsibilities --------------------------- */
function Responsibilities({ data, service, setOpen }: ViewProps) {
  const work = useAreaWork(service);
  const tasks = (work ?? []).filter((i) => i.type === "task");
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><p className="flex-1 text-sm text-muted">المسؤوليات مهام في «المهام» مرتبطة بمجال العائلة؛ تظهر هنا وهناك دون نسخ.</p><Button disabled={!data.settings.areaId} onClick={() => setOpen({ type: "responsibility" })}><Icon name="plus" className="size-4" />مسؤولية</Button></div>
      <Card><CardHeader title="الحالية" icon="tasks" /><TaskList items={tasks.filter((t) => !t.done)} empty={data.settings.areaId ? "لا مسؤوليات مفتوحة." : "اختر مجال الحياة من الإعدادات."} /></Card>
      {tasks.some((t) => t.done) && <Card><CardHeader title="المنجزة" icon="check" /><TaskList items={tasks.filter((t) => t.done).slice(0, 20)} empty="" /></Card>}
    </div>
  );
}

/* ---------------------------------- goals -------------------------------- */
function Goals({ data, service }: ViewProps) {
  const work = useAreaWork(service);
  const items = (work ?? []).filter((i) => i.type === "goal" || i.type === "project");
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted">الأهداف والمشاريع المرتبطة بمجال {data.settings.areaId ? "العائلة" : "(اختر المجال من الإعدادات)"} — تُدار في «الأهداف» و«المشاريع».</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Card><CardHeader title="الأهداف" icon="goals" action={<AppLink to="/goals" className="text-xs text-accent">الأهداف</AppLink>} /><GoalList items={items.filter((i) => i.type === "goal")} /></Card>
        <Card><CardHeader title="المشاريع" icon="layers" action={<AppLink to="/projects" className="text-xs text-accent">المشاريع</AppLink>} /><GoalList items={items.filter((i) => i.type === "project")} /></Card>
      </div>
    </div>
  );
}

/* --------------------------------- dialogs -------------------------------- */
function PeoplePicker({ data, value, onChange }: { data: FData; value: string[]; onChange: (v: string[]) => void }) {
  if (!data.people.length) return <p className="text-[11px] text-muted">أضف أشخاصاً في «دليل العلاقات» لتربطهم.</p>;
  return (
    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto" role="group" aria-label="الأشخاص">
      {data.people.map((p) => <button key={p.id} type="button" aria-pressed={value.includes(p.id)} onClick={() => onChange(value.includes(p.id) ? value.filter((x) => x !== p.id) : [...value, p.id])} className={cn("rounded-full border px-3 py-1 text-xs", value.includes(p.id) ? "border-accent bg-accent/15 text-accent" : "border-line text-muted hover:text-ink")}>{p.name}</button>)}
    </div>
  );
}

function PersonDialog({ data, service, person, onClose }: { data: FData; service: Service; person?: Person; onClose: () => void }) {
  const [d, setD] = useState({ name: person?.name ?? "", relation: person?.relation ?? "", groupIds: person?.groupIds ?? [], phone: person?.phone ?? "", email: person?.email ?? "", note: person?.note ?? "" });
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title={person ? "تعديل" : "شخص جديد"} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!d.name.trim()} onClick={async () => { try { await service.savePerson({ id: person?.id, ...d }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="الاسم"><Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} /></Field>
          <Field label="الصلة (اختياري)"><Input value={d.relation} onChange={(e) => set({ relation: e.target.value })} placeholder="أخ، خالة، صديق…" /></Field>
        </div>
        {data.groups.length > 0 && (
          <div><p className="mb-1 text-xs font-semibold">المجموعات</p>
            <div className="flex flex-wrap gap-3">{data.groups.map((g) => <CheckboxField key={g.id} checked={d.groupIds.includes(g.id)} onChange={(v) => set({ groupIds: v ? [...d.groupIds, g.id] : d.groupIds.filter((x) => x !== g.id) })} label={g.name} />)}</div>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="الهاتف (اختياري)"><Input dir="ltr" type="tel" value={d.phone} onChange={(e) => set({ phone: e.target.value })} /></Field>
          <Field label="البريد (اختياري)"><Input dir="ltr" type="email" value={d.email} onChange={(e) => set({ email: e.target.value })} /></Field>
        </div>
        <Field label="ملاحظات (اختياري)"><Textarea rows={2} value={d.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        <p className="text-[11px] text-muted">للخصوصية: الهاتف والبريد والملاحظات لا تظهر في البحث ولا تُرسل إلى المساعد الذكي.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function OccasionDialog({ data, service, occasion, personId, onClose }: { data: FData; service: Service; occasion?: Occasion; personId?: string; onClose: () => void }) {
  const [d, setD] = useState({ title: occasion?.title ?? "", kind: occasion?.kind ?? ("birthday" as OccasionKind), date: occasion?.date ?? localDate(), yearly: occasion?.yearly ?? true, personIds: occasion?.personIds ?? (personId ? [personId] : []), remind: occasion?.remindDays === null || occasion?.remindDays === undefined ? (occasion ? "" : "1") : String(occasion.remindDays), note: occasion?.note ?? "" });
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title={occasion ? "تعديل المناسبة" : "مناسبة جديدة"} footer={<>
      {occasion && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeOccasion(occasion.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button>
      <Button onClick={async () => { try { await service.saveOccasion({ id: occasion?.id, title: d.title, kind: d.kind, date: d.date, yearly: d.yearly, personIds: d.personIds, remindDays: d.remind === "" ? null : Number(d.remind), note: d.note }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={d.kind} onChange={(kind) => set({ kind, yearly: kind === "birthday" || kind === "anniversary" ? true : d.yearly })} items={(Object.keys(OCCASION_KIND_LABEL) as OccasionKind[]).map((k) => ({ value: k, label: OCCASION_KIND_LABEL[k] }))} />
        <Field label="العنوان" hint={d.kind === "birthday" ? "يمكن تركه فارغاً: «ميلاد» + اسم الشخص" : undefined}><Input value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="ميلاد سارة، ذكرى الزواج…" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="التاريخ"><Input type="date" value={d.date} onChange={(e) => set({ date: e.target.value || d.date })} /></Field>
          <Field label="التذكير"><Select value={d.remind} onChange={(e) => set({ remind: e.target.value })}>{REMIND.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</Select></Field>
        </div>
        <SwitchField checked={d.yearly} onChange={(yearly) => set({ yearly })} label="تتكرر كل سنة في اليوم نفسه" />
        <div><p className="mb-1 text-xs font-semibold">مع</p><PeoplePicker data={data} value={d.personIds} onChange={(personIds) => set({ personIds })} /></div>
        <Field label="ملاحظة (اختياري)"><Input value={d.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function ActivityDialog({ data, service, activity, personId, onClose }: { data: FData; service: Service; activity?: Activity; personId?: string; onClose: () => void }) {
  const [d, setD] = useState({ title: activity?.title ?? "", kind: activity?.kind ?? ("visit" as ActivityKind), status: activity?.status ?? ("planned" as ActivityStatus), date: activity?.date ?? "", start: toTime(activity?.start ?? null), end: toTime(activity?.end ?? null), place: activity?.place ?? "", personIds: activity?.personIds ?? (personId ? [personId] : []), note: activity?.note ?? "" });
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title={activity ? "تعديل النشاط" : "نشاط مشترك"} footer={<>
      {activity && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeActivity(activity.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button>
      <Button disabled={!d.title.trim()} onClick={async () => { try { await service.saveActivity({ id: activity?.id, title: d.title, kind: d.kind, status: d.date ? (d.status === "idea" ? "planned" : d.status) : d.status === "done" || d.status === "cancelled" ? d.status : "idea", date: d.date || null, start: d.start ? toMin(d.start) : null, end: d.end ? toMin(d.end) : null, place: d.place, personIds: d.personIds, note: d.note }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={d.kind} onChange={(kind) => set({ kind })} items={(Object.keys(ACTIVITY_KIND_LABEL) as ActivityKind[]).map((k) => ({ value: k, label: ACTIVITY_KIND_LABEL[k] }))} />
        <Field label="العنوان"><Input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="زيارة الجدة، غداء العائلة، نزهة إلى الغابة…" /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="التاريخ (اختياري)"><Input type="date" value={d.date} onChange={(e) => set({ date: e.target.value })} /></Field>
          <Field label="من"><Input type="time" disabled={!d.date} value={d.start} onChange={(e) => set({ start: e.target.value })} /></Field>
          <Field label="إلى"><Input type="time" disabled={!d.start} value={d.end} onChange={(e) => set({ end: e.target.value })} /></Field>
        </div>
        {activity && <div><p className="mb-1 text-xs font-semibold">الحالة</p><ChoiceChips value={d.status} onChange={(status) => set({ status })} items={(Object.keys(ACTIVITY_STATUS_LABEL) as ActivityStatus[]).map((s) => ({ value: s, label: ACTIVITY_STATUS_LABEL[s] }))} /></div>}
        <Field label="المكان (اختياري)"><Input value={d.place} onChange={(e) => set({ place: e.target.value })} /></Field>
        <div><p className="mb-1 text-xs font-semibold">مع</p><PeoplePicker data={data} value={d.personIds} onChange={(personIds) => set({ personIds })} /></div>
        <Field label="ملاحظة (اختياري)"><Input value={d.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        {!d.date && <p className="text-[11px] text-muted">بلا تاريخ يُحفظ كفكرة؛ حدد موعده متى شئت ليظهر في التقويم.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function ResponsibilityDialog({ data, service, personId, onClose }: { data: FData; service: Service; personId?: string; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [person, setPerson] = useState(personId ?? "");
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title="مسؤولية عائلية" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!title.trim()} onClick={async () => { try { await service.addResponsibility({ title, dueDate: due || null, personId: person || null }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="المسؤولية"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="موعد طبيب الوالدة، تسجيل الأولاد في المدرسة…" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الموعد (اختياري)"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
          <Field label="تخص (اختياري)"><Select value={person} onChange={(e) => setPerson(e.target.value)}><option value="">—</option>{data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
        </div>
        <p className="text-[11px] text-muted">تُضاف مهمة في «المهام» مرتبطة بمجال العائلة؛ تتابعها هنا وهناك.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function SettingsDialog({ data, service, onClose }: { data: FData; service: Service; onClose: () => void }) {
  const [areaId, setAreaId] = useState(data.settings.areaId ?? "");
  return (
    <Dialog open onClose={onClose} title="إعدادات العائلة والعلاقات" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.saveSettings({ areaId: areaId || null }); onClose(); }}>حفظ</Button></>}>
      <Field label="مجال الحياة" hint="منه تُقرأ المسؤوليات والأهداف والمشاريع، وتظهر الوحدة في صفحته"><Select value={areaId} onChange={(e) => setAreaId(e.target.value)}><option value="">بدون</option><AreaOptions value={areaId || null} /></Select></Field>
    </Dialog>
  );
}
