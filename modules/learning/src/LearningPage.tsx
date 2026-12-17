import { localDate } from "@life-os/kernel";
import { useKernel, useLiveQuery, useModuleContext, useQueryParam } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, PageHeader, Progress, Ring, Tabs, Textarea } from "@life-os/ui";
import { useMemo, useState } from "react";
import { Library } from "./Library";
import { booksFinishedIn, coverHue, createLearningService, minutesIn, readingPace } from "./service";
import { KIND_LABEL, MODULE_ID, RESOURCE_ENTITY, type Resource, type ResourceKind, type Skill } from "./types";

type View = "all" | "books" | "courses" | "skills";

function useLearning() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const data = useLiveQuery(async () => {
    const [resources, skills, sessions, highlights, settings] = await Promise.all([
      service.resources.list(), service.skills.list(), service.sessions.list(), service.highlights.list(), service.getSettings(),
    ]);
    return { resources, skills, sessions, highlights, settings };
  }, [service]);
  return { service, data };
}

export function Cover({ r, className }: { r: Pick<Resource, "title" | "kind">; className?: string }) {
  const h = coverHue(r.title);
  return (
    <div className={cn("flex shrink-0 flex-col justify-between rounded-lg p-2 text-[11px] font-bold leading-tight text-white shadow-md", className)} style={{ background: `linear-gradient(160deg, oklch(0.55 0.09 ${h}), oklch(0.33 0.07 ${h}))` }}>
      <Icon name={KIND_LABEL[r.kind].icon} className="size-3.5 opacity-70" />
      <span className="line-clamp-3">{r.title}</span>
    </div>
  );
}

export function LearningPage() {
  const { service, data } = useLearning();
  // the view lives in the address (?tab=) so the sidebar and search can open it directly
  const [tabParam, setTabParam] = useQueryParam("tab");
  const view: View = (["books", "courses", "skills"] as const).find((v) => v === tabParam) ?? "all";
  const setView = (v: View) => setTabParam(v === "all" ? null : v);
  const [adding, setAdding] = useState(false);
  const [logging, setLogging] = useState<Resource | null>(null);
  const [skillEdit, setSkillEdit] = useState<Skill | "new" | null>(null);
  const [quoteFor, setQuoteFor] = useState<Resource | null>(null);
  if (!data) return null;

  const today = localDate();
  const year = today.slice(0, 4);
  const finished = booksFinishedIn(data.resources, year).length;
  const pace = readingPace(finished, data.settings.yearlyBooks, today);
  const kinds = (r: Resource) => view === "all" || (view === "books" ? r.kind === "book" : view === "courses" ? r.kind !== "book" : false);
  const active = data.resources.filter((r) => r.status === "active" && kinds(r));
  const want = data.resources.filter((r) => r.status === "want" && kinds(r));
  const done = data.resources.filter((r) => r.status === "done" && kinds(r)).sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""));
  const weekMinutes = minutesIn(data.sessions, (() => { const d = new Date(); d.setDate(d.getDate() - 6); return localDate(d); })(), today);
  const showSkills = view === "all" || view === "skills";
  if (view === "books") {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="المطالعة والمكتبة" subtitle="كتبك، ما تقرؤه الآن، وما تعلمته منها." action={<Tabs value={view} onChange={setView} items={[{ value: "all", label: "الكل" }, { value: "books", label: "الكتب" }, { value: "courses", label: "الدورات وغيرها" }, { value: "skills", label: "المهارات" }]} />} />
        <Library />
      </div>
    );
  }
  const showResources = view !== "skills";

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="التعلم والقراءة"
        subtitle="ما تقرؤه وتتعلمه، مربوط بأهدافك وملاحظاتك."
        action={
          <div className="flex flex-wrap gap-2">
            <Tabs value={view} onChange={setView} items={[{ value: "all", label: "الكل" }, { value: "books", label: "الكتب" }, { value: "courses", label: "الدورات وغيرها" }, { value: "skills", label: "المهارات" }]} />
            <Button onClick={() => (view === "skills" ? setSkillEdit("new") : setAdding(true))}><Icon name="plus" className="size-4" />إضافة</Button>
          </div>
        }
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {showResources && (
          <Card className="lg:col-span-2">
            <CardHeader title={view === "courses" ? "أتعلم الآن" : "أقرأ الآن"} icon="book" action={<span className="text-xs text-muted">{Math.round(weekMinutes / 6) / 10} ساعة هذا الأسبوع</span>} />
            {active.length === 0 ? (
              <EmptyState icon="book" title="لا شيء قيد القراءة" hint={want.length ? "ابدأ أحد الكتب من قائمة «أريد قراءته»." : "أضف كتاباً أو دورة تعمل عليها الآن."} />
            ) : (
              <div className="grid gap-4 sm:grid-cols-2">
                {active.map((r) => (
                  <div key={r.id} className="flex gap-4 rounded-2xl bg-surface-2 p-4">
                    <Cover r={r} className="h-28 w-20" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <p className="truncate font-semibold">{r.title}</p>
                      <p className="truncate text-xs text-muted">{r.author || KIND_LABEL[r.kind].label}</p>
                      <div className="mt-auto">
                        <div className="mb-1 flex justify-between text-[11px] text-muted">
                          <span>{KIND_LABEL[r.kind].unit} {r.progress} من {r.total}</span>
                          <span>{Math.round((r.progress / r.total) * 100)}%</span>
                        </div>
                        <Progress value={(r.progress / r.total) * 100} className="bg-line" />
                        <div className="mt-3 flex gap-1.5">
                          <Button size="sm" variant="subtle" className="flex-1 bg-surface" onClick={() => setLogging(r)}><Icon name="clock" className="size-3.5" />سجّل جلسة</Button>
                          <Button size="sm" variant="ghost" className="bg-surface" aria-label="حفظ اقتباس" onClick={() => setQuoteFor(r)}><Icon name="quote" className="size-3.5" /></Button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}

        {showResources && (
          <Card>
            <CardHeader title={`هدف القراءة ${year}`} icon="goals" />
            <div className="flex items-center gap-4">
              <Ring value={(finished / data.settings.yearlyBooks) * 100} size={84} stroke={8}><span className="text-lg">{finished}</span></Ring>
              <div className="text-sm leading-7 text-muted">
                <p><b className="text-ink">{finished}</b> من {data.settings.yearlyBooks} كتاباً</p>
                {pace ? <p>تحتاج <b className={pace.perWeek > 1 ? "text-warn" : "text-accent"}>{pace.perWeek}</b> كتاب أسبوعياً</p> : <p className="text-accent">حققت هدفك 🎉</p>}
              </div>
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-muted">
              الهدف السنوي:
              <Input type="number" min={1} value={data.settings.yearlyBooks} onChange={(e) => service.saveSettings({ yearlyBooks: Math.max(1, Number(e.target.value)) })} className="h-8 w-20 text-center" aria-label="عدد الكتب في السنة" />
            </div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[["أريد قراءته", want.length], ["منجزة", done.length], ["اقتباسات", data.highlights.length]].map(([k, v]) => (
                <div key={String(k)} className="rounded-xl border border-line py-2"><p className="text-lg font-bold">{v}</p><p className="text-[11px] text-muted">{k}</p></div>
              ))}
            </div>
          </Card>
        )}

        {showSkills && (
          <Card className={cn(view === "skills" ? "lg:col-span-3" : "lg:col-span-2")}>
            <CardHeader title="المهارات" icon="growth" action={<Button size="sm" variant="ghost" onClick={() => setSkillEdit("new")}><Icon name="plus" className="size-3.5" />مهارة</Button>} />
            {data.skills.length === 0 ? (
              <p className="text-sm text-muted">ما المهارات التي تطوّرها؟ لغة، برمجة، تصميم… سجّل وقت التدريب وتابع مستواك.</p>
            ) : (
              <ul className="divide-y divide-line/60">
                {data.skills.map((s) => {
                  const hours = Math.round(minutesIn(data.sessions, "0000-01-01", "9999-12-31", (x) => x.skillId === s.id) / 6) / 10;
                  return (
                    <li key={s.id} className="flex flex-wrap items-center gap-3 py-3">
                      <button type="button" onClick={() => setSkillEdit(s)} className="min-w-40 flex-1 text-start text-sm font-medium hover:text-accent">{s.name}</button>
                      <div className="flex gap-1" aria-label={`المستوى ${s.level} من 5`}>
                        {[1, 2, 3, 4, 5].map((n) => <span key={n} className={cn("h-2 w-5 rounded-full", n <= s.level ? "bg-accent" : "bg-surface-2")} />)}
                      </div>
                      {(s.fromLabel || s.toLabel) && <span className="text-xs text-muted">{s.fromLabel} ← {s.toLabel}</span>}
                      <span className="w-16 text-xs text-muted">{hours} ساعة</span>
                      {s.nextStep && <Badge>{s.nextStep}</Badge>}
                      <Button size="sm" variant="ghost" onClick={() => service.logSkillSession(s, 30)}><Icon name="plus" className="size-3.5" />30 د</Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        )}

        {showResources && (
          <Card>
            <CardHeader title="اقتباسات محفوظة" icon="quote" />
            {data.highlights.length === 0 ? (
              <p className="text-xs text-muted">احفظ الجمل التي تلهمك أثناء القراءة من زر الاقتباس.</p>
            ) : (
              <div className="space-y-3">
                {[...data.highlights].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 3).map((h) => {
                  const r = data.resources.find((x) => x.id === h.resourceId);
                  return (
                    <figure key={h.id} className="rounded-xl bg-surface-2 p-3">
                      <blockquote className="text-sm leading-7">«{h.text}»</blockquote>
                      <figcaption className="mt-1 text-[11px] text-muted">{r?.title}{h.page ? ` · ص ${h.page}` : ""}</figcaption>
                    </figure>
                  );
                })}
              </div>
            )}
          </Card>
        )}

        {showResources && (want.length > 0 || done.length > 0) && (
          <Card className="lg:col-span-3">
            <div className="grid gap-6 md:grid-cols-2">
              <Shelf title="أريد قراءته / تعلمه" items={want} action={(r) => <Button size="sm" variant="subtle" onClick={() => service.setStatus(r, "active")}>ابدأ</Button>} />
              <Shelf title="أنهيتها" items={done} action={(r) => <span className="text-[11px] text-faint">{r.finishedAt ? localDate(new Date(r.finishedAt)) : ""}</span>} />
            </div>
          </Card>
        )}
      </div>

      {adding && <AddResourceDialog onClose={() => setAdding(false)} />}
      {logging && <SessionDialog r={logging} onClose={() => setLogging(null)} />}
      {skillEdit && <SkillDialog skill={skillEdit === "new" ? undefined : skillEdit} onClose={() => setSkillEdit(null)} />}
      {quoteFor && <QuoteDialog r={quoteFor} onClose={() => setQuoteFor(null)} />}
    </div>
  );
}

function Shelf({ title, items, action }: { title: string; items: Resource[]; action: (r: Resource) => React.ReactNode }) {
  return (
    <div>
      <p className="mb-3 text-sm font-semibold">{title} <span className="text-xs font-normal text-muted">({items.length})</span></p>
      {items.length === 0 ? <p className="text-xs text-muted">فارغ</p> : (
        <ul className="space-y-2">
          {items.slice(0, 8).map((r) => (
            <li key={r.id} className="flex items-center gap-3">
              <Cover r={r} className="h-12 w-9 p-1 text-[0px]" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm">{r.title}</p><p className="truncate text-[11px] text-muted">{r.author || KIND_LABEL[r.kind].label}</p></div>
              {action(r)}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AddResourceDialog({ onClose }: { onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [kind, setKind] = useState<ResourceKind>("book");
  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [total, setTotal] = useState(250);
  const [status, setStatus] = useState<Resource["status"]>("active");
  return (
    <Dialog open onClose={onClose} title="إضافة مصدر تعلم" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!title.trim()} onClick={async () => { await service.addResource({ kind, title, author, total, status }); onClose(); }}>إضافة</Button></>}>
      <ChoiceChips value={kind} onChange={setKind} items={(Object.keys(KIND_LABEL) as ResourceKind[]).map((k) => ({ value: k, label: KIND_LABEL[k].label }))} />
      <Field label="العنوان"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={kind === "book" ? "المؤلف" : "المصدر / المدرب"}><Input value={author} onChange={(e) => setAuthor(e.target.value)} /></Field>
        <Field label={`عدد ${KIND_LABEL[kind].unit === "صفحة" ? "الصفحات" : "الوحدات"}`}><Input type="number" min={1} value={total} onChange={(e) => setTotal(Number(e.target.value))} /></Field>
      </div>
      <ChoiceChips value={status} onChange={setStatus} items={[{ value: "active", label: "أبدأ الآن" }, { value: "want", label: "لاحقاً" }, { value: "done", label: "أنهيته" }]} />
    </Dialog>
  );
}

function SessionDialog({ r, onClose }: { r: Resource; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [minutes, setMinutes] = useState(20);
  const [reached, setReached] = useState(Math.min(r.total, r.progress + 20));
  return (
    <Dialog open onClose={onClose} title={`جلسة: ${r.title}`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.logResourceSession(r, minutes, reached); onClose(); }}>حفظ</Button></>}>
      <Field label="المدة (دقائق)"><ChoiceChips value={minutes} onChange={setMinutes} items={[10, 20, 30, 45, 60, 90].map((m) => ({ value: m, label: String(m) }))} /></Field>
      <Field label={`وصلت إلى ${KIND_LABEL[r.kind].unit}`} hint={`كنت عند ${r.progress} من ${r.total}`}>
        <Input type="number" min={r.progress} max={r.total} value={reached} onChange={(e) => setReached(Number(e.target.value))} />
      </Field>
      {reached >= r.total && <p className="rounded-xl bg-accent/10 p-3 text-sm text-accent">سيُسجّل كمنجز 🎉</p>}
    </Dialog>
  );
}

function SkillDialog({ skill, onClose }: { skill?: Skill; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [d, setD] = useState({ name: skill?.name ?? "", level: skill?.level ?? 2, fromLabel: skill?.fromLabel ?? "", toLabel: skill?.toLabel ?? "", nextStep: skill?.nextStep ?? "" });
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title={skill ? "تعديل المهارة" : "مهارة جديدة"} footer={<>
      {skill && <Button variant="danger" className="me-auto" onClick={async () => { await service.skills.remove(skill.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!d.name.trim()} onClick={async () => { await service.saveSkill({ id: skill?.id, ...d }); onClose(); }}>حفظ</Button></>}>
      <Field label="المهارة"><Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} placeholder="مثال: اللغة الإنجليزية" /></Field>
      <Field label="مستواك الحالي"><ChoiceChips value={d.level} onChange={(level) => set({ level })} items={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="من"><Input value={d.fromLabel} onChange={(e) => set({ fromLabel: e.target.value })} placeholder="B1" /></Field>
        <Field label="إلى"><Input value={d.toLabel} onChange={(e) => set({ toLabel: e.target.value })} placeholder="B2" /></Field>
      </div>
      <Field label="الخطوة التالية"><Input value={d.nextStep} onChange={(e) => set({ nextStep: e.target.value })} placeholder="درس الخميس 18:30" /></Field>
    </Dialog>
  );
}

function QuoteDialog({ r, onClose }: { r: Resource; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const kernel = useKernel();
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [text, setText] = useState("");
  const [page, setPage] = useState<number | "">(r.progress || "");
  const [asNote, setAsNote] = useState(false);
  const canNote = kernel.aiTools().some((t) => t.name === "notes_create");
  const save = async () => {
    await service.addHighlight(r.id, text, page === "" ? null : page);
    if (asNote && canNote) {
      const note = await kernel.runTool<{ id: string }>("notes_create", { title: `اقتباس من ${r.title}`, text: `«${text.trim()}»\n— ${r.title}${page ? `، ص ${page}` : ""}` });
      await kernel.links.link({ type: "note", id: note.id }, { type: RESOURCE_ENTITY, id: r.id }, "about");
    }
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title="حفظ اقتباس" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!text.trim()} onClick={save}>حفظ</Button></>}>
      <Field label="الاقتباس"><Textarea autoFocus value={text} onChange={(e) => setText(e.target.value)} rows={3} /></Field>
      <Field label="الصفحة"><Input type="number" value={page} onChange={(e) => setPage(e.target.value ? Number(e.target.value) : "")} className="w-28" /></Field>
      {canNote && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={asNote} onChange={(e) => setAsNote(e.target.checked)} className="size-4 accent-[var(--accent)]" />
          أنشئ ملاحظة مرتبطة بالكتاب أيضاً
        </label>
      )}
    </Dialog>
  );
}
