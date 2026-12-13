import { addDays, formatTime, localDate } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, Dialog, EmptyState, Field, Icon, Input, Select, Textarea } from "@life-os/ui";
import { useState } from "react";
import { useCalendarService } from "./hooks";
import { programOverlaps, type Conflict } from "./schedule";
import { ApplyTemplateDialog } from "./TemplatesView";
import type { ScheduledTemplateDraft, SeasonalProgram } from "./types";
import { dayFmt } from "./ui";

type PeriodInfo = { id: string; kind: string; label: string; start: string; end: string; priorities?: string[] };

/** Planning periods come from the goals module (the one owner of seasons). */
function usePeriods() {
  const kernel = useKernel();
  return useLiveQuery(async () => {
    const r = await kernel.runTool<{ seasons: PeriodInfo[]; current: PeriodInfo[] }>("goals_periods", {}).catch(() => ({ seasons: [], current: [] }));
    return [...r.seasons, ...r.current];
  }, [kernel]);
}

export function SeasonsView() {
  const service = useCalendarService();
  const programs = useLiveQuery(() => service.listPrograms(true), [service]);
  const templates = useLiveQuery(() => service.listTemplates(true), [service]);
  const periods = usePeriods();
  const [editing, setEditing] = useState<SeasonalProgram | "new" | null>(null);
  const [applying, setApplying] = useState<SeasonalProgram | null>(null);
  const [returning, setReturning] = useState<SeasonalProgram | null>(null);
  if (!programs || !templates) return null;
  const live = programs.filter((p) => !p.archivedAt);
  const overlaps = programOverlaps(live);
  const today = localDate();
  const tName = (id: string | null) => templates.find((t) => t.id === id)?.name;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">برامج زمنية لمواسم خطتك (رمضان، الفصل الدراسي، العطلة…). المواسم نفسها تُدار في <AppLink to="/goals?tab=periods" className="text-accent">الأهداف ← الفترات</AppLink>؛ هنا تحدد برنامجها الأسبوعي.</p>
        <Button className="ms-auto" onClick={() => setEditing("new")}><Icon name="plus" className="size-4" />برنامج موسمي</Button>
      </div>

      {overlaps.length > 0 && (
        <div role="alert" className="rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm">
          {overlaps.map((o) => {
            const a = live.find((p) => p.id === o.a)!;
            const b = live.find((p) => p.id === o.b)!;
            const lead = a.rank === b.rank ? null : a.rank > b.rank ? a : b;
            return (
              <p key={`${o.a}-${o.b}`} className="flex flex-wrap items-center gap-2">
                <Icon name="layers" className="size-4 text-warn" />
                «{a.name}» و«{b.name}» يتداخلان من {dayFmt(o.from, { day: "numeric", month: "long" })} إلى {dayFmt(o.to, { day: "numeric", month: "long" })}.
                {lead ? <span className="text-muted">الأولوية لـ«{lead.name}».</span> : <span className="text-muted">اختر أيهما يتقدم:</span>}
                <Button size="sm" variant="ghost" onClick={() => service.saveProgram({ ...a, rank: Math.max(a.rank, b.rank) + 1 })}>«{a.name}» أولاً</Button>
                <Button size="sm" variant="ghost" onClick={() => service.saveProgram({ ...b, rank: Math.max(a.rank, b.rank) + 1 })}>«{b.name}» أولاً</Button>
              </p>
            );
          })}
        </div>
      )}

      {programs.length === 0 ? (
        <Card><EmptyState icon="calendar" title="لا برامج موسمية بعد" hint="اربط برنامجاً بموسم من مواسم أهدافك، واختر له قالباً أسبوعياً." /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {programs.map((p) => {
            const now = p.start <= today && p.end >= today;
            const ended = p.end < today;
            const period = periods?.find((x) => x.id === p.periodId);
            return (
              <Card key={p.id} className={p.archivedAt ? "opacity-60" : undefined}>
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  <p className="font-semibold">{p.name}</p>
                  {now && <Badge tone="accent">جارٍ الآن</Badge>}
                  {ended && <Badge>انتهى</Badge>}
                  {p.archivedAt && <Badge>مؤرشف</Badge>}
                </div>
                <p className="text-xs text-muted">{dayFmt(p.start, { day: "numeric", month: "long" })} – {dayFmt(p.end, { day: "numeric", month: "long", year: "numeric" })}{period ? ` · الفترة: ${period.label}` : p.periodId ? " · فترة لم تعد موجودة" : ""}</p>
                <p className="mt-1 text-xs text-muted">القالب: {tName(p.templateId) ?? "لم يُختر"}{p.exceptions.length ? ` · ${p.exceptions.length} استثناءات` : ""} · الأولوية عند التداخل: {p.rank}</p>
                {p.priorities.length > 0 && <ul className="mt-2 list-inside list-disc text-sm">{p.priorities.map((x) => <li key={x}>{x}</li>)}</ul>}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {!p.archivedAt && p.templateId && <Button size="sm" onClick={() => setApplying(p)}>معاينة وتطبيق</Button>}
                  {!p.archivedAt && (p.returnTemplateId || ended) && <Button size="sm" variant="subtle" onClick={() => setReturning(p)}>العودة إلى البرنامج المعتاد</Button>}
                  <Button size="sm" variant="ghost" onClick={() => setEditing(p)}><Icon name="edit" className="size-3.5" />تعديل</Button>
                  <Button size="sm" variant="ghost" onClick={() => service.archiveProgram(p.id, !p.archivedAt)}>{p.archivedAt ? "استعادة" : "أرشفة"}</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {editing && <ProgramDialog program={editing === "new" ? undefined : editing} periods={periods ?? []} templates={templates.filter((t) => !t.archivedAt)} onClose={() => setEditing(null)} />}
      {applying && <ApplyProgramDialog program={applying} onClose={() => setApplying(null)} />}
      {returning && <ApplyTemplateDialog templateId={returning.returnTemplateId ?? undefined} initialWeek={addDays(returning.end, 1)} onClose={() => setReturning(null)} />}
    </div>
  );
}

function ProgramDialog({ program, periods, templates, onClose }: { program?: SeasonalProgram; periods: PeriodInfo[]; templates: { id: string; name: string }[]; onClose: () => void }) {
  const service = useCalendarService();
  const [p, setP] = useState({
    name: program?.name ?? "",
    periodId: program?.periodId ?? "",
    start: program?.start ?? localDate(),
    end: program?.end ?? addDays(localDate(), 29),
    templateId: program?.templateId ?? templates[0]?.id ?? "",
    returnTemplateId: program?.returnTemplateId ?? "",
    rank: program?.rank ?? 1,
    priorities: (program?.priorities ?? []).join("\n"),
    exceptions: program?.exceptions ?? [],
    notes: program?.notes ?? "",
  });
  const [error, setError] = useState("");
  const set = (x: Partial<typeof p>) => setP((v) => ({ ...v, ...x }));
  const pickPeriod = (id: string) => {
    const per = periods.find((x) => x.id === id);
    set(per ? { periodId: id, start: per.start, end: per.end, name: p.name || `برنامج ${per.label}`, priorities: p.priorities || (per.priorities ?? []).join("\n") } : { periodId: "" });
  };
  const save = async () => {
    try {
      await service.saveProgram({ id: program?.id, name: p.name, periodId: p.periodId || null, start: p.start, end: p.end, templateId: p.templateId || null, returnTemplateId: p.returnTemplateId || null, rank: p.rank, priorities: p.priorities.split("\n"), exceptions: p.exceptions, notes: p.notes });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={program ? "تعديل البرنامج الموسمي" : "برنامج موسمي"}
      footer={<>{program && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeProgram(program.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!p.name.trim()} onClick={save}>حفظ</Button></>}
    >
      <Field label="الفترة التخطيطية (من الأهداف)">
        <Select value={p.periodId} onChange={(e) => pickPeriod(e.target.value)}>
          <option value="">تواريخ مخصصة دون فترة</option>
          {periods.map((x) => <option key={x.id} value={x.id}>{x.label}{x.kind === "season" ? "" : " (تقويمية)"}</option>)}
        </Select>
      </Field>
      {!periods.some((x) => x.kind === "season") && <p className="text-[11px] text-muted">لا مواسم بعد. أضف موسماً من «الأهداف ← الفترات والمراجعات» ثم اربطه هنا.</p>}
      <Field label="اسم البرنامج"><Input value={p.name} onChange={(e) => set({ name: e.target.value })} placeholder="برنامج رمضان" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="يبدأ"><Input type="date" value={p.start} onChange={(e) => set({ start: e.target.value })} /></Field>
        <Field label="ينتهي"><Input type="date" value={p.end} onChange={(e) => set({ end: e.target.value })} /></Field>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="القالب الأسبوعي للموسم">
          <Select value={p.templateId} onChange={(e) => set({ templateId: e.target.value })}>
            <option value="">بدون</option>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </Select>
        </Field>
        <Field label="بعد انتهاء الموسم">
          <Select value={p.returnTemplateId} onChange={(e) => set({ returnTemplateId: e.target.value })}>
            <option value="">لا شيء تلقائي</option>
            {templates.map((t) => <option key={t.id} value={t.id}>العودة إلى: {t.name}</option>)}
          </Select>
        </Field>
        <Field label="الأولوية عند التداخل"><Input type="number" value={p.rank} onChange={(e) => set({ rank: Number(e.target.value) || 0 })} /></Field>
      </div>
      <Field label="أولويات الموسم (سطر لكل أولوية)"><Textarea rows={3} value={p.priorities} onChange={(e) => set({ priorities: e.target.value })} /></Field>
      <div role="group" aria-label="الاستثناءات" className="space-y-1.5">
        <span className="block text-xs font-semibold">أيام لا يُطبق فيها البرنامج (سفر، عيد…)</span>
        {p.exceptions.map((x, i) => (
          <div key={i} className="flex gap-2">
            <Input type="date" aria-label="تاريخ الاستثناء" value={x.date} onChange={(e) => set({ exceptions: p.exceptions.map((y, j) => (j === i ? { ...y, date: e.target.value } : y)) })} className="w-44" />
            <Input aria-label="سبب الاستثناء" value={x.note} onChange={(e) => set({ exceptions: p.exceptions.map((y, j) => (j === i ? { ...y, note: e.target.value } : y)) })} placeholder="السبب" />
            <Button variant="ghost" size="icon" aria-label="حذف الاستثناء" onClick={() => set({ exceptions: p.exceptions.filter((_, j) => j !== i) })}><Icon name="close" className="size-4" /></Button>
          </div>
        ))}
        <Button size="sm" variant="subtle" onClick={() => set({ exceptions: [...p.exceptions, { date: p.start, note: "" }] })}><Icon name="plus" className="size-3.5" />استثناء</Button>
      </div>
      <Field label="ملاحظات"><Textarea rows={2} value={p.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}

function ApplyProgramDialog({ program, onClose }: { program: SeasonalProgram; onClose: () => void }) {
  const service = useCalendarService();
  const preview = useLiveQuery(() => service.previewProgram(program.id).catch((e: Error) => ({ error: e.message })), [service, program.id]);
  const [exclude, setExclude] = useState<Set<string> | null>(null);
  const [done, setDone] = useState<number | null>(null);
  if (!preview) return null;
  if ("error" in preview) return <Dialog open onClose={onClose} title={program.name} footer={<Button onClick={onClose}>إغلاق</Button>}><p className="text-sm text-danger">{preview.error}</p></Dialog>;
  const p = preview as { days: string[]; drafts: ScheduledTemplateDraft[]; conflicts: Map<string, Conflict[]>; skippedExisting: number };
  const ex = exclude ?? new Set(p.conflicts.keys());
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={`تطبيق «${program.name}»`}
      footer={done !== null ? <Button onClick={onClose}>تم</Button> : <><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!p.drafts.length} onClick={async () => setDone((await service.applyProgram(program.id, { exclude: [...ex] })).length)}>إضافة {p.drafts.length - ex.size} نشاطاً</Button></>}
    >
      {done !== null ? <p className="text-sm">أُضيف {done} نشاطاً في أيام الموسم.</p> : (
        <div className="space-y-2 text-sm">
          <p>يحكم البرنامج <b>{p.days.length}</b> يوماً (بعد الاستثناءات وأيام البرامج ذات الأولوية الأعلى). سيُضاف <b>{p.drafts.length - ex.size}</b> نشاطاً{p.skippedExisting > 0 && <span className="text-muted"> · {p.skippedExisting} موجودة ولن تتكرر</span>}.</p>
          {p.conflicts.size > 0 && (
            <div className="rounded-2xl border border-warn/40 bg-warn/10 p-3">
              <p className="mb-2 font-medium">تتعارض مع مواعيدك أو مهامك المجدولة (مستبعدة افتراضياً، ولا يُستبدل أي موعد):</p>
              <ul className="max-h-60 space-y-1 overflow-y-auto">
                {p.drafts.filter((d) => p.conflicts.has(d.key)).map((d) => (
                  <li key={d.key}>
                    <label className="flex items-start gap-2">
                      <input type="checkbox" className="mt-1" checked={!ex.has(d.key)} onChange={(e) => { const n = new Set(ex); if (e.target.checked) n.delete(d.key); else n.add(d.key); setExclude(n); }} />
                      <span>{d.block.title} · {dayFmt(d.date, { weekday: "long", day: "numeric", month: "long" })} {formatTime(d.block.start)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}
