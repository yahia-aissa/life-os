import { formatDay, localDate, matchesSearch } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery, useModuleContext, usePin, useQueryParam } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, CheckboxField, ChoiceChips, cn, Dialog, EmptyState, EntityPicker, Field, Icon, Input, PinToggle, Progress, Select, Stat, SwitchField, Textarea, type PickableItem } from "@life-os/ui";
import { useMemo, useState } from "react";
import { createLearningService, masteryIndex, normalizeResource, roadmapProgress, skillsStats, type FullSkill } from "./service";
import { KIND_LABEL, MASTERY, MASTERY_LABEL, MODULE_ID, RESOURCE_ENTITY, SKILL_ENTITY, SKILL_STATUS_LABEL, type Mastery, type ResourceKind, type SkillStatus } from "./types";

function useSkills() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const data = useLiveQuery(async () => {
    const [skills, sessions, resources] = await Promise.all([service.listSkills(), service.sessions.list((s) => !!s.skillId), service.resources.list()]);
    return { skills, sessions, resources: resources.map(normalizeResource) };
  }, [service]);
  return { service, data };
}
type SkillsData = NonNullable<ReturnType<typeof useSkills>["data"]>;

/** Four steps from beginner to expert: the current level filled, the target marked. */
export function MasteryBar({ current, target }: { current: Mastery; target: Mastery | null }) {
  return (
    <div className="flex gap-1" role="img" aria-label={`المستوى ${MASTERY_LABEL[current]}${target ? `، الهدف ${MASTERY_LABEL[target]}` : ""}`}>
      {MASTERY.map((m) => (
        <span key={m} className={cn("h-2 flex-1 rounded-full", masteryIndex(m) <= masteryIndex(current) ? "bg-accent" : target && masteryIndex(m) <= masteryIndex(target) ? "bg-accent/25" : "bg-surface-2")} />
      ))}
    </div>
  );
}

/** Skills (ADR-0017): dashboard and each skill's page (?skill=). */
export function Skills() {
  const { data } = useSkills();
  const [skillId, setSkillId] = useQueryParam("skill");
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("");
  const [status, setStatus] = useState<SkillStatus | "">("");
  const [edit, setEdit] = useState<FullSkill | "new" | null>(null);
  if (!data) return <div className="h-40 animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  if (skillId) return <SkillDetail data={data} id={skillId} onBack={() => setSkillId(null)} />;
  const today = localDate();
  const st = skillsStats(data.skills, data.sessions, today);
  const cats = [...new Set(data.skills.map((s) => s.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
  const list = data.skills.filter((s) => (!cat || s.category === cat) && (!status || s.status === status) && (!q || matchesSearch(`${s.name} ${s.category}`, q)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في المهارات…" aria-label="بحث في المهارات" className="min-w-44 flex-1" />
        <Select aria-label="التصنيف" value={cat} onChange={(e) => setCat(e.target.value)} className="w-36"><option value="">كل التصنيفات</option>{cats.map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Select aria-label="الحالة" value={status} onChange={(e) => setStatus(e.target.value as SkillStatus | "")} className="w-36"><option value="">كل الحالات</option>{(Object.keys(SKILL_STATUS_LABEL) as SkillStatus[]).map((s) => <option key={s} value={s}>{SKILL_STATUS_LABEL[s]}</option>)}</Select>
        <Button onClick={() => setEdit("new")}><Icon name="plus" className="size-4" />مهارة</Button>
      </div>
      {!data.skills.length ? (
        <Card>
          <EmptyState icon="growth" title="ابدأ بمهارة واحدة" hint="لغة، برمجة، خطابة، تصميم… حدد مستواك الحالي والمستهدف، وقسّم الطريق إلى مراحل ومواضيع." />
          <div className="flex justify-center"><Button onClick={() => setEdit("new")}><Icon name="plus" className="size-4" />أضف مهارة</Button></div>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat tone="sky" icon="growth" label="قيد التعلم" value={st.active} delta={`${data.skills.length} مهارة في المكتبة`} />
            <Stat icon="clock" label="التعلم هذا الأسبوع" value={`${st.minutesWeek} د`} delta={`هذا الشهر: ${st.minutesMonth} د`} />
            <Stat icon="flag" label="أولويات التعلم" value={st.priorities.length} delta="المهارات المعلَّمة أولوية" />
          </div>
          {st.priorities.length > 0 && (
            <Card>
              <CardHeader title="أولويات التعلم الحالية" icon="flag" />
              <ul className="space-y-2">{st.priorities.map((s) => {
                const r = roadmapProgress(s);
                return (
                  <li key={s.id}>
                    <button type="button" onClick={() => setSkillId(s.id)} className="flex w-full flex-wrap items-center gap-3 rounded-2xl border border-line p-3 text-start hover:border-accent/50">
                      <span className="min-w-0 flex-1"><span className="block font-semibold">{s.name}</span><span className="block text-xs text-muted">{r.next ? `التالي: ${r.next.topic} (${r.next.stage})` : s.nextStep || "حدد المرحلة التالية في المسار"}</span></span>
                      <span className="w-32"><MasteryBar current={s.current} target={s.target} /></span>
                    </button>
                  </li>
                );
              })}</ul>
            </Card>
          )}
          <div className="grid gap-3 md:grid-cols-2">
            {list.map((s) => {
              const r = roadmapProgress(s);
              const p = st.perSkill(s.id);
              return (
                <Card key={s.id}>
                  <button type="button" onClick={() => setSkillId(s.id)} className="block w-full text-start">
                    <span className="flex items-center gap-2"><span className="flex-1 font-semibold">{s.name}</span>{s.priority && <Icon name="flag" className="size-3.5 text-accent" />}<Badge tone={s.status === "active" ? "accent" : "neutral"}>{SKILL_STATUS_LABEL[s.status]}</Badge></span>
                    <span className="mb-2 block text-xs text-muted">{[s.category, `${MASTERY_LABEL[s.current]}${s.target ? ` ← ${MASTERY_LABEL[s.target]}` : ""}`].filter(Boolean).join(" · ")}</span>
                    <MasteryBar current={s.current} target={s.target} />
                    <span className="mt-2 flex items-center gap-2 text-[11px] text-muted">
                      {r.percent !== null ? <><Progress value={r.percent} className="flex-1" /><span>المسار {r.done}/{r.total}</span></> : <span className="flex-1">لا مسار تعلم بعد</span>}
                      <span>· {p.week} د هذا الأسبوع</span>
                    </span>
                  </button>
                </Card>
              );
            })}
            {!list.length && <p className="text-sm text-muted">لا مهارات تطابق التصفية.</p>}
          </div>
        </>
      )}
      {edit && <SkillDialog skill={edit === "new" ? undefined : edit} skills={data.skills} onClose={() => setEdit(null)} onSaved={(id) => { setEdit(null); if (edit === "new") setSkillId(id); }} />}
    </div>
  );
}

/* ------------------------------ skill page ------------------------------ */
type Dlg = "edit" | "assess" | "roadmap" | "session" | "resource" | "link-resource" | "link-practice" | "link-goal" | "link-note" | "delete" | null;

function SkillDetail({ data, id, onBack }: { data: SkillsData; id: string; onBack: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const kernel = useKernel();
  const pin = usePin({ type: SKILL_ENTITY, id });
  const [dialog, setDialog] = useState<Dlg>(null);
  const [msg, setMsg] = useState("");
  const me = { type: SKILL_ENTITY, id };
  const links = useLiveQuery(async () => {
    const [out, back] = await Promise.all([kernel.links.from(me), kernel.links.to(me)]);
    const rows = [...out.map((l) => ({ id: l.id, rel: l.relation, ref: { type: l.targetType, id: l.targetId } })), ...back.map((l) => ({ id: l.id, rel: l.relation, ref: { type: l.sourceType, id: l.sourceId } }))];
    // practice = anything linked with "practice" (tasks, projects, habits, a vocal exercise…)
    return (await Promise.all(rows.map(async (r) => ({ ...r, info: await kernel.entities.resolve(r.ref) })))).filter((r) => r.info);
  }, [kernel, id]);
  const s = data.skills.find((x) => x.id === id);
  if (!s) return <Card><p className="mb-3 text-sm">المهارة غير موجودة أو حُذفت.</p><Button size="sm" variant="ghost" onClick={onBack}>المهارات</Button></Card>;
  const r = roadmapProgress(s);
  const sessions = data.sessions.filter((x) => x.skillId === s.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));
  const total = sessions.reduce((t, x) => t + x.minutes, 0);
  const resources = data.resources.filter((x) => x.skillIds?.includes(s.id));
  const practice = links?.filter((l) => l.rel === "practice") ?? [];
  const goals = links?.filter((l) => l.ref.type === "goal") ?? [];
  const notes = links?.filter((l) => l.ref.type === "note") ?? [];
  const act = async (fn: () => Promise<unknown>, done?: string) => { setMsg(""); try { await fn(); if (done) setMsg(done); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } };

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />المهارات</Button>
      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 space-y-2">
            <h2 className="flex items-center gap-2 text-xl font-semibold">{s.name}{s.priority && <Icon name="flag" className="size-4 text-accent" />}</h2>
            <p className="text-sm text-muted">{[s.category, SKILL_STATUS_LABEL[s.status], total ? `${total} دقيقة تعلم` : ""].filter(Boolean).join(" · ")}</p>
            {s.description && <p className="text-sm">{s.description}</p>}
            <div className="max-w-sm space-y-1">
              <MasteryBar current={s.current} target={s.target} />
              <p className="text-xs text-muted">الحالي: <b className="text-ink">{MASTERY_LABEL[s.current]}</b>{s.target ? <> · المستهدف: <b className="text-ink">{MASTERY_LABEL[s.target]}</b></> : " · لم يُحدد مستهدف"}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setDialog("session")}><Icon name="plus" className="size-3.5" />جلسة تعلم</Button>
            <Button size="sm" variant="subtle" onClick={() => act(() => kernel.runTool("calendar_start_timer", { title: s.name, refType: SKILL_ENTITY, refId: s.id, category: "learning" }), "بدأ مؤقت التعلم في «تتبع الوقت»؛ عند إيقافه تظهر الجلسة هنا")}><Icon name="play" className="size-3.5" />مؤقت</Button>
            <Button size="sm" variant="ghost" onClick={() => setDialog("edit")}><Icon name="edit" className="size-3.5" />تعديل</Button>
            <PinToggle pinned={pin.pinned} toggle={pin.toggle} label={s.name} />
          </div>
        </div>
        {msg && <p role="status" className="mt-2 text-xs text-muted">{msg}</p>}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="md:col-span-2">
          <CardHeader title={`مسار التعلم${r.total ? ` · ${r.done}/${r.total}` : ""}`} icon="layers" action={<Button size="sm" variant="ghost" onClick={() => setDialog("roadmap")}><Icon name="edit" className="size-3.5" />{s.roadmap.length ? "تعديل المسار" : "بناء المسار"}</Button>} />
          {s.roadmap.length ? (
            <div className="space-y-4">
              {r.percent !== null && <div className="flex items-center gap-3"><Progress value={r.percent} className="flex-1" /><span className="text-sm tabular-nums">{r.percent}%</span></div>}
              <ol className="grid gap-3 md:grid-cols-2">{s.roadmap.map((st, i) => {
                const d = st.topics.filter((t) => t.done).length;
                return (
                  <li key={st.id} className="rounded-2xl border border-line p-3">
                    <p className="mb-2 text-sm font-semibold"><span className="me-1 text-xs text-muted">المرحلة {i + 1}</span>{st.title} <span className="text-xs font-normal text-muted">({d}/{st.topics.length})</span></p>
                    <ul className="space-y-1.5">{st.topics.map((t) => <li key={t.id}><CheckboxField checked={t.done} onChange={() => service.toggleTopic(s.id, t.id)} label={t.title} /></li>)}</ul>
                  </li>
                );
              })}</ol>
            </div>
          ) : <p className="text-xs text-muted">قسّم تعلم المهارة إلى مراحل (أساسيات، تطبيق، تعمّق…) وتحت كل مرحلة مواضيعها. التقدم = المواضيع المنجزة ÷ كل المواضيع.</p>}
        </Card>

        <Card>
          <CardHeader title="التقييم الذاتي" icon="gauge" action={<Button size="sm" variant="ghost" onClick={() => setDialog("assess")}>قيّم مستواك</Button>} />
          {s.assessments.length ? (
            <ul className="space-y-1.5 text-sm">{[...s.assessments].reverse().slice(0, 6).map((a, i) => <li key={i} className="flex flex-wrap gap-2"><span className="w-24 text-xs text-muted">{formatDay(a.date, { year: true })}</span><b>{MASTERY_LABEL[a.level]}</b>{a.note && <span className="text-xs text-muted">— {a.note}</span>}</li>)}</ul>
          ) : <p className="text-xs text-muted">قيّم مستواك من وقت لآخر؛ يُحفظ كل تقييم في السجل ويحدّث مستواك الحالي.</p>}
        </Card>

        <Card>
          <CardHeader title={`الموارد (${resources.length})`} icon="book" action={<div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setDialog("resource")}><Icon name="plus" className="size-3.5" />مورد</Button><Button size="sm" variant="ghost" onClick={() => setDialog("link-resource")}><Icon name="link" className="size-3.5" />من المكتبة</Button></div>} />
          {resources.length ? (
            <ul className="space-y-1.5">{resources.map((x) => (
              <li key={x.id} className="flex items-center gap-2 text-sm">
                <Icon name={KIND_LABEL[x.kind].icon} className="size-4 text-muted" />
                <span className="min-w-0 flex-1 truncate">{x.kind === "book" ? <AppLink to={`/learning?tab=books&book=${x.id}`} className="hover:text-accent">{x.title}</AppLink> : x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{x.title}</a> : x.title}<span className="ms-1 text-[11px] text-muted">{KIND_LABEL[x.kind].label}{x.author ? ` · ${x.author}` : ""}</span></span>
                <Button size="icon" variant="ghost" className="size-7" aria-label={`فصل ${x.title} عن المهارة`} onClick={() => service.toggleResourceSkill(x.id, s.id)}><Icon name="close" className="size-3.5" /></Button>
              </li>
            ))}</ul>
          ) : <p className="text-xs text-muted">دورات وكتب وفيديوهات ومقالات وروابط تخدم هذه المهارة. الكتب تبقى في المكتبة وتُربط هنا.</p>}
        </Card>

        <Card>
          <CardHeader title="التطبيق العملي" icon="zap" action={<Button size="sm" variant="ghost" onClick={() => setDialog("link-practice")}><Icon name="link" className="size-3.5" />ربط</Button>} />
          <LinkList rows={practice} onUnlink={(l) => kernel.links.unlink(l)} empty="تمارين (مهام)، مشاريع تطبيقية، أو عادة تدريب — تبقى في أنظمتها وتُربط هنا." />
          <Button size="sm" variant="subtle" className="mt-3" onClick={() => act(async () => { const t = await kernel.runTool<{ id: string }>("planning_create_task", { title: `تمرين: ${s.name}` }); await kernel.links.link({ type: "task", id: t.id }, me, "practice"); }, "أُنشئت مهمة تمرين في «المهام» ومرتبطة بالمهارة")}><Icon name="plus" className="size-3.5" />تمرين جديد (مهمة)</Button>
        </Card>

        <Card>
          <CardHeader title="الأهداف والملاحظات" icon="link" />
          <p className="mb-1 text-xs font-semibold text-muted">تخدم هدفاً</p>
          <LinkList rows={goals} onUnlink={(l) => kernel.links.unlink(l)} empty="اربطها بهدف (نوع «اكتساب مهارة» مثلاً). الربط إشارة ولا يغيّر نسبة الهدف." />
          <p className="mb-1 mt-3 text-xs font-semibold text-muted">ملاحظات</p>
          <LinkList rows={notes} onUnlink={(l) => kernel.links.unlink(l)} empty="ملاحظاتك تبقى في «الملاحظات» وترتبط هنا." />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="subtle" onClick={() => setDialog("link-goal")}><Icon name="goals" className="size-3.5" />ربط بهدف</Button>
            <Button size="sm" variant="ghost" onClick={() => act(async () => { const n = await kernel.runTool<{ id: string }>("notes_create", { title: `مهارة: ${s.name}`, text: "" }); await kernel.links.link({ type: "note", id: n.id }, me, "about"); }, "أُنشئت ملاحظة مرتبطة بالمهارة")}><Icon name="plus" className="size-3.5" />ملاحظة جديدة</Button>
            <Button size="sm" variant="ghost" onClick={() => setDialog("link-note")}><Icon name="notebook" className="size-3.5" />ربط ملاحظة</Button>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title={`سجل التعلم (${sessions.length})`} icon="history" />
        {sessions.length ? (
          <ul className="divide-y divide-line/60">{sessions.map((x) => (
            <li key={x.id} className="flex flex-wrap items-start gap-3 py-2 text-sm">
              <span className="w-28 text-xs text-muted">{formatDay(x.date, { weekday: true })}</span>
              <span className="min-w-0 flex-1">{x.minutes} د{x.entryId ? <span className="text-xs text-muted"> · في تتبع الوقت</span> : null}
                {x.learned && <span className="block"><span className="text-xs text-accent">تعلمت: </span>{x.learned}</span>}
                {x.note && <span className="block text-xs text-muted">{x.note}</span>}
              </span>
              <Button size="icon" variant="ghost" className="size-7" aria-label="حذف الجلسة" onClick={() => service.removeSession(x.id)}><Icon name="trash" className="size-3.5" /></Button>
            </li>
          ))}</ul>
        ) : <p className="text-xs text-muted">سجّل جلسات التعلم: المدة، ما تعلمته، وملاحظاتك.</p>}
      </Card>
      <div className="flex justify-center"><Button size="sm" variant="ghost" className="text-danger" onClick={() => setDialog("delete")}><Icon name="trash" className="size-3.5" />حذف المهارة</Button></div>

      {dialog === "edit" && <SkillDialog skill={s} skills={data.skills} onClose={() => setDialog(null)} onSaved={() => setDialog(null)} />}
      {dialog === "assess" && <AssessDialog skill={s} onClose={() => setDialog(null)} />}
      {dialog === "roadmap" && <RoadmapDialog skill={s} onClose={() => setDialog(null)} />}
      {dialog === "session" && <SessionDialog skill={s} onClose={() => setDialog(null)} />}
      {dialog === "resource" && <ResourceDialog skill={s} onClose={() => setDialog(null)} />}
      {dialog === "link-resource" && <EntityPicker title="اختر كتاباً أو مورداً" onClose={() => setDialog(null)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === RESOURCE_ENTITY)} onPick={(i) => { if (!resources.some((x) => x.id === i.id)) void service.toggleResourceSkill(i.id, s.id); }} />}
      {dialog === "link-practice" && <EntityPicker title="مهمة أو مشروع أو عادة تدريب" onClose={() => setDialog(null)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => ["task", "project", "habit"].includes(x.type))} onPick={(i) => kernel.links.link({ type: i.type, id: i.id }, me, "practice")} />}
      {dialog === "link-goal" && <EntityPicker title="اختر هدفاً" onClose={() => setDialog(null)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === "goal")} onPick={(i) => kernel.links.link(me, { type: "goal", id: i.id }, "serves")} />}
      {dialog === "link-note" && <EntityPicker title="اختر ملاحظة" onClose={() => setDialog(null)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === "note")} onPick={(i) => kernel.links.link({ type: "note", id: i.id }, me, "about")} />}
      {dialog === "delete" && (
        <Dialog open onClose={() => setDialog(null)} title={`حذف «${s.name}»؟`} footer={<><Button variant="ghost" onClick={() => setDialog(null)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removeSkill(s.id); onBack(); }}>حذف</Button></>}>
          <p className="text-sm">تُحذف المهارة (يمكن استعادتها من النسخة الاحتياطية). جلساتها وكتبها ومهامها ومشاريعها تبقى في أماكنها.</p>
        </Dialog>
      )}
    </div>
  );
}

function LinkList({ rows, onUnlink, empty }: { rows: { id: string; info?: { title: string; icon: string; path: string; done?: boolean } }[]; onUnlink: (id: string) => void; empty: string }) {
  if (!rows.length) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <ul className="space-y-1">{rows.map((l) => (
      <li key={l.id} className="flex items-center gap-2 text-sm">
        <Icon name={l.info!.icon} className="size-4 text-muted" />
        <AppLink to={l.info!.path} className={cn("min-w-0 flex-1 truncate hover:text-accent", l.info!.done && "text-muted line-through")}>{l.info!.title}</AppLink>
        {l.info!.done && <Badge tone="accent">منجز</Badge>}
        <button type="button" aria-label={`إزالة ربط ${l.info!.title}`} className="text-faint hover:text-danger" onClick={() => onUnlink(l.id)}><Icon name="close" className="size-3.5" /></button>
      </li>
    ))}</ul>
  );
}

/* -------------------------------- dialogs -------------------------------- */
const LEVEL_ITEMS = MASTERY.map((m) => ({ value: m, label: MASTERY_LABEL[m] }));

function SkillDialog({ skill, skills, onClose, onSaved }: { skill?: FullSkill; skills: FullSkill[]; onClose: () => void; onSaved: (id: string) => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [d, setD] = useState({ name: skill?.name ?? "", category: skill?.category ?? "", current: skill?.current ?? ("beginner" as Mastery), target: (skill?.target ?? "") as Mastery | "", status: skill?.status ?? ("active" as SkillStatus), priority: skill?.priority ?? false, description: skill?.description ?? "", nextStep: skill?.nextStep ?? "" });
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title={skill ? "تعديل المهارة" : "مهارة جديدة"} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!d.name.trim()} onClick={async () => { try { const k = await service.saveSkillFull({ id: skill?.id, ...d, target: d.target || null }); onSaved(k.id); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="المهارة"><Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="الإنجليزية، البرمجة، الخطابة…" /></Field>
          <Field label="التصنيف"><Input list="skill-categories" value={d.category} onChange={(e) => set({ category: e.target.value })} placeholder="لغات، تقنية، تواصل…" /></Field>
        </div>
        <datalist id="skill-categories">{[...new Set(skills.map((s) => s.category).filter(Boolean))].map((c) => <option key={c} value={c} />)}</datalist>
        <div><p className="mb-1 text-xs font-semibold">المستوى الحالي</p><ChoiceChips value={d.current} onChange={(current) => set({ current })} items={LEVEL_ITEMS} /></div>
        <div><p className="mb-1 text-xs font-semibold">المستوى المستهدف</p><ChoiceChips value={d.target} onChange={(target) => set({ target })} items={[{ value: "" as Mastery | "", label: "بلا هدف" }, ...LEVEL_ITEMS]} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="الحالة"><Select value={d.status} onChange={(e) => set({ status: e.target.value as SkillStatus })}>{(Object.keys(SKILL_STATUS_LABEL) as SkillStatus[]).map((s) => <option key={s} value={s}>{SKILL_STATUS_LABEL[s]}</option>)}</Select></Field>
          <div className="flex items-end pb-2"><SwitchField checked={d.priority} onChange={(priority) => set({ priority })} label="أولوية تعلم حالية" /></div>
        </div>
        <Field label="وصف (اختياري)"><Textarea rows={2} value={d.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <Field label="الخطوة التالية (اختياري)"><Input value={d.nextStep} onChange={(e) => set({ nextStep: e.target.value })} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function AssessDialog({ skill, onClose }: { skill: FullSkill; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [level, setLevel] = useState<Mastery>(skill.current);
  const [note, setNote] = useState("");
  return (
    <Dialog open onClose={onClose} title={`تقييم ذاتي: ${skill.name}`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.assess(skill.id, level, note); onClose(); }}>حفظ التقييم</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={level} onChange={setLevel} items={LEVEL_ITEMS} />
        <Field label="ما الذي يدل على هذا المستوى؟ (اختياري)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="أستطيع…، ما زلت أحتاج إلى…" /></Field>
      </div>
    </Dialog>
  );
}

/** Stages, each with its topics one per line; topic states are kept when their text stays. */
function RoadmapDialog({ skill, onClose }: { skill: FullSkill; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [stages, setStages] = useState(() => (skill.roadmap.length ? skill.roadmap : [{ id: "", title: "الأساسيات", topics: [] }]).map((st) => ({ id: st.id || undefined, title: st.title, text: st.topics.map((t) => t.title).join("\n") })));
  const upd = (i: number, p: Partial<(typeof stages)[number]>) => setStages((x) => x.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (i: number, j: number) => setStages((x) => { const n = [...x]; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });
  const save = async () => {
    const old = new Map(skill.roadmap.flatMap((st) => st.topics.map((t) => [`${st.id}|${t.title}`, t] as const)));
    await service.saveRoadmap(skill.id, stages.map((st) => ({ id: st.id, title: st.title, topics: st.text.split("\n").map((t) => t.trim()).filter(Boolean).map((title) => old.get(`${st.id}|${title}`) ?? { title }) })));
    onClose();
  };
  return (
    <Dialog open wide onClose={onClose} title={`مسار تعلم ${skill.name}`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ المسار</Button></>}>
      <div className="space-y-3">
        {stages.map((st, i) => (
          <div key={i} className="rounded-2xl border border-line p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-xs text-muted">المرحلة {i + 1}</span>
              <Input value={st.title} onChange={(e) => upd(i, { title: e.target.value })} aria-label={`عنوان المرحلة ${i + 1}`} className="h-9 flex-1" />
              <Button size="icon" variant="ghost" className="size-8" aria-label={`تحريك المرحلة ${i + 1} للأعلى`} disabled={i === 0} onClick={() => move(i, i - 1)}><Icon name="chevron-up" className="size-4" /></Button>
              <Button size="icon" variant="ghost" className="size-8" aria-label={`تحريك المرحلة ${i + 1} للأسفل`} disabled={i === stages.length - 1} onClick={() => move(i, i + 1)}><Icon name="chevron-down" className="size-4" /></Button>
              <Button size="icon" variant="ghost" className="size-8" aria-label={`حذف المرحلة ${i + 1}`} onClick={() => setStages((x) => x.filter((_, j) => j !== i))}><Icon name="trash" className="size-4" /></Button>
            </div>
            <Textarea rows={3} value={st.text} onChange={(e) => upd(i, { text: e.target.value })} aria-label={`مواضيع المرحلة ${i + 1}`} placeholder="موضوع في كل سطر" />
          </div>
        ))}
        <Button size="sm" variant="subtle" onClick={() => setStages((x) => [...x, { id: undefined, title: "", text: "" }])}><Icon name="plus" className="size-3.5" />مرحلة</Button>
      </div>
    </Dialog>
  );
}

function SessionDialog({ skill, onClose }: { skill: FullSkill; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [minutes, setMinutes] = useState(30);
  const [date, setDate] = useState(localDate());
  const [learned, setLearned] = useState("");
  const [note, setNote] = useState("");
  const [track, setTrack] = useState(false);
  const t0 = new Date(Date.now() - 30 * 60000);
  const [start, setStart] = useState(`${String(t0.getHours()).padStart(2, "0")}:${String(t0.getMinutes()).padStart(2, "0")}`);
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title={`جلسة تعلم: ${skill.name}`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { try { await service.logSkill(skill.id, { minutes, date, learned, note, time: track ? { start } : undefined }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="المدة بالدقائق"><Input type="number" min={0} value={minutes} onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0))} /></Field>
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        {minutes > 0 && <SwitchField checked={track} onChange={setTrack} label="أضف المدة إلى «تتبع الوقت»" hint="سجل وقت واحد في التقويم تشير إليه الجلسة" />}
        {track && <Field label="بدأت في"><Input type="time" value={start} onChange={(e) => setStart(e.target.value || start)} /></Field>}
        <Field label="ما الذي تعلمته؟"><Textarea rows={2} value={learned} onChange={(e) => setLearned(e.target.value)} /></Field>
        <Field label="ملاحظات (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function ResourceDialog({ skill, onClose }: { skill: FullSkill; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [kind, setKind] = useState<ResourceKind>("course");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const kinds: ResourceKind[] = ["course", "video", "article", "link", "podcast", "book"];
  return (
    <Dialog open onClose={onClose} title="مورد تعليمي" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!title.trim()} onClick={async () => { try { await service.saveSkillResource({ kind, title, author, url, total: kind === "book" ? 100 : 1, skillIds: [skill.id] }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={kind} onChange={setKind} items={kinds.map((k) => ({ value: k, label: KIND_LABEL[k].label }))} />
        <Field label="العنوان"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="المصدر أو المؤلف (اختياري)"><Input value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
        <Field label="الرابط (اختياري)"><Input dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
        {kind === "book" && <p className="text-[11px] text-muted">الكتاب يُضاف أيضاً إلى «المطالعة والمكتبة»، ويمكنك إكمال بياناته هناك.</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
