import { localDate } from "@life-os/kernel";
import { AreaOptions, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Button, ChoiceChips, Dialog, Field, Icon, Input, Select, Textarea } from "@life-os/ui";
import { useMemo, useState } from "react";
import { descendants } from "./engine";
import { useGoalsService } from "./hooks";
import { levelPeriodKind, PERIOD_KIND_LABEL, periodChoices, resolvePeriod } from "./periods";
import type { GoalInput } from "./service";
import { Group, TextList } from "./ui";
import {
  KINDS,
  LEVELS,
  MEASURES,
  METHODS,
  PRIORITY_LABEL,
  STATUSES,
  type Direction,
  type Goal,
  type GoalLevel,
  type Measure,
  type Method,
  type PeriodKind,
  type PeriodRow,
  type Project,
  type Smart,
} from "./types";

type KrDraft = { id?: string; title: string; start: number; current: number; target: number; unit?: string; weight?: number };
type MsDraft = { id?: string; title: string; done?: boolean; doneAt?: string | null; dueDate?: string | null; weight?: number };
type ObDraft = { id?: string; text: string; solution?: string; resolved?: boolean };
type AttDraft = { id?: string; title: string; url: string };

const num = (v: string) => (v.trim() === "" ? 0 : Number(v));
const SMART_FIELDS: { key: keyof Smart; label: string; hint: string }[] = [
  { key: "specific", label: "محدد (Specific)", hint: "ما الذي ستحققه بالضبط؟" },
  { key: "measurable", label: "قابل للقياس (Measurable)", hint: "كيف ستعرف أنك وصلت؟" },
  { key: "achievable", label: "قابل للتحقيق (Achievable)", hint: "ما الذي يجعله ممكناً لك؟" },
  { key: "relevant", label: "ذو صلة (Relevant)", hint: "لماذا يهم الآن وفي حياتك؟" },
  { key: "timeBound", label: "محدد بزمن (Time-bound)", hint: "متى؟ وما المحطات؟" },
];

export interface GoalDefaults {
  parentId?: string | null;
  periodId?: string | null;
  level?: GoalLevel;
  areaId?: string | null;
}

/**
 * Create or edit a goal. The quick part (title, level, period, area, parent,
 * measure) is enough; the rest opens on demand.
 */
export function GoalDialog({ goal, defaults, goals, seasons, onClose, onSaved }: { goal?: Goal; defaults?: GoalDefaults; goals: Goal[]; seasons: PeriodRow[]; onClose: () => void; onSaved?: (id: string) => void }) {
  const service = useGoalsService();
  const parentGoal = goals.find((g) => g.id === (goal?.parentId ?? defaults?.parentId));
  const [d, setD] = useState(() => ({
    title: goal?.title ?? "",
    description: goal?.description ?? "",
    why: goal?.why ?? "",
    level: goal?.level ?? defaults?.level ?? "annual",
    periodId: goal?.periodId ?? defaults?.periodId ?? null,
    areaId: goal?.areaId ?? defaults?.areaId ?? parentGoal?.areaId ?? null,
    parentId: goal?.parentId ?? defaults?.parentId ?? null,
    priority: goal?.priority ?? "medium",
    status: goal?.status ?? "planned",
    kind: goal?.kind ?? "outcome",
    method: goal?.method ?? "simple",
    measure: goal?.measure ?? ("manual" as Measure),
    startDate: goal?.startDate ?? "",
    dueDate: goal?.dueDate ?? "",
    weight: goal?.weight ?? 1,
    manualProgress: goal?.manualProgress ?? null,
    metric: goal?.metric ?? { start: 0, current: 0, target: 10, unit: "", direction: "increase" as Direction },
    outcome: goal?.outcome ?? "",
    successCriteria: goal?.successCriteria ?? "",
    smart: goal?.smart ?? { specific: "", measurable: "", achievable: "", relevant: "", timeBound: "" },
    resources: goal?.resources ?? [],
    tags: (goal?.tags ?? []).join("، "),
    notes: goal?.notes ?? "",
  }));
  const [krs, setKrs] = useState<KrDraft[]>(goal?.keyResults.length ? goal.keyResults : [{ title: "", start: 0, current: 0, target: 10, weight: 1 }]);
  const [ms, setMs] = useState<MsDraft[]>(goal?.milestones.length ? goal.milestones : [{ title: "", weight: 1 }]);
  const [obs, setObs] = useState<ObDraft[]>(goal?.obstacles ?? []);
  const [atts, setAtts] = useState<AttDraft[]>(goal?.attachments ?? []);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  // habits come from the habits module (entities), never copied here
  const kernel = useKernel();
  const habits = useLiveQuery(async () => (await kernel.entities.search("", 100).catch(() => [])).filter((x) => x.type === "habit"), [kernel]);
  // savings pots of the finance module (by reference) can also give a goal its value
  const pots = useLiveQuery(async () => (await kernel.entities.search("ادخار", 100).catch(() => [])).filter((x) => x.type === "savings"), [kernel]);
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));

  const kind = levelPeriodKind(d.level);
  const [periodKind, setPeriodKind] = useState<PeriodKind | null>(() => resolvePeriod(d.periodId, seasons)?.kind ?? kind);
  const choices = periodKind ? periodChoices(periodKind, seasons, d.periodId) : [];
  // a goal can't be placed under itself or under one of its own sub-goals
  const blocked = useMemo(() => (goal ? descendants(goals, goal.id) : new Set<string>()), [goal, goals]);
  const parents = goals.filter((g) => !g.deletedAt && !g.archivedAt && !blocked.has(g.id) && g.id !== goal?.id && g.status !== "cancelled");

  const pickLevel = (level: GoalLevel) => {
    const k = levelPeriodKind(level);
    setD((x) => ({ ...x, level, periodId: k && resolvePeriod(x.periodId, seasons)?.kind !== k ? null : x.periodId }));
    setPeriodKind(k);
  };
  const pickPeriod = (id: string | null) => {
    const p = resolvePeriod(id, seasons);
    setD((x) => {
      const old = resolvePeriod(x.periodId, seasons);
      // dates that simply mirrored the period follow the new one
      const follow = (v: string, oldV?: string) => !v || v === oldV;
      return {
        ...x,
        periodId: id,
        startDate: p && follow(x.startDate, old?.start) ? p.start : x.startDate,
        dueDate: p && follow(x.dueDate, old?.end) ? p.end : x.dueDate,
      };
    });
  };
  const pickMethod = (method: Method) => {
    setD((x) => ({ ...x, method, measure: method === "okr" ? "keyResults" : method === "milestones" ? "milestones" : x.measure }));
    if (method === "smart") setMore(true);
  };

  const save = async () => {
    setError("");
    const input: GoalInput = {
      id: goal?.id,
      title: d.title,
      description: d.description,
      why: d.why,
      level: d.level,
      periodId: d.periodId,
      areaId: d.areaId,
      parentId: d.parentId,
      priority: d.priority,
      status: d.status,
      kind: d.kind,
      method: d.method,
      measure: d.measure,
      startDate: d.startDate || null,
      dueDate: d.dueDate || null,
      weight: d.weight,
      manualProgress: d.measure === "manual" ? d.manualProgress : goal?.manualProgress ?? null,
      metric: ["numeric", "duration", "count"].includes(d.measure) ? d.metric : goal?.metric ?? null,
      outcome: d.outcome,
      successCriteria: d.successCriteria,
      smart: d.method === "smart" ? d.smart : goal?.smart ?? null,
      resources: d.resources,
      tags: d.tags.split(/[،,]/).map((t) => t.trim()).filter(Boolean),
      notes: d.notes,
      keyResults: krs.map((k) => ({ ...k, id: k.id! })),
      milestones: ms.map((m) => ({ id: m.id!, title: m.title, done: !!m.done, doneAt: m.doneAt ?? null, dueDate: m.dueDate || null, weight: m.weight ?? 1 })),
      obstacles: obs.map((o) => ({ id: o.id!, text: o.text, solution: o.solution ?? "", resolved: !!o.resolved })),
      attachments: atts.map((a) => ({ id: a.id!, title: a.title, url: a.url })),
    } as GoalInput;
    try {
      const saved = await service.saveGoal(input);
      onSaved?.(saved.id);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const metricEditor = ["numeric", "duration", "count"].includes(d.measure);
  const unitHint = d.measure === "duration" ? "ساعة" : d.measure === "count" ? "مرة" : "كتاب، كغ، دج…";

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={goal ? "تعديل الهدف" : parentGoal ? `هدف فرعي لـ«${parentGoal.title}»` : "هدف جديد"}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save} disabled={!d.title.trim()}>حفظ</Button>
        </>
      }
    >
      <Field label="الهدف"><Input autoFocus value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="مثال: إطلاق المتجر الإلكتروني" /></Field>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="المستوى الزمني">
          <Select value={d.level} onChange={(e) => pickLevel(e.target.value as GoalLevel)}>
            {LEVELS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
          </Select>
        </Field>
        <Group label="الفترة التخطيطية">
          <div className="flex gap-1.5">
            <Select aria-label="نوع الفترة" className="w-28 shrink-0" value={periodKind ?? ""} onChange={(e) => { setPeriodKind((e.target.value || null) as PeriodKind | null); pickPeriod(null); }}>
              <option value="">بدون</option>
              {(["year", "quarter", "season", "month", "week"] as PeriodKind[]).map((k) => <option key={k} value={k}>{PERIOD_KIND_LABEL[k]}</option>)}
            </Select>
            {periodKind && (
              <Select aria-label="الفترة" value={d.periodId ?? ""} onChange={(e) => pickPeriod(e.target.value || null)}>
                <option value="">اختر…</option>
                {choices.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
              </Select>
            )}
          </div>
          {periodKind === "season" && choices.length === 0 && <span className="block text-[11px] text-muted">لا مواسم بعد — أضفها من قسم «الفترات».</span>}
        </Group>
        <Field label="مجال الحياة">
          <Select value={d.areaId ?? ""} onChange={(e) => set("areaId", e.target.value || null)}>
            <option value="">بدون</option>
            <AreaOptions value={d.areaId} />
          </Select>
        </Field>
        <Field label="الهدف الرئيسي (الأب)">
          <Select value={d.parentId ?? ""} onChange={(e) => set("parentId", e.target.value || null)}>
            <option value="">هدف مستقل (بلا أب)</option>
            {parents.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </Select>
        </Field>
      </div>

      <Group label="الأولوية">
        <ChoiceChips value={d.priority} onChange={(v) => set("priority", v)} items={(["high", "medium", "low"] as const).map((p) => ({ value: p, label: PRIORITY_LABEL[p] }))} />
      </Group>

      <Group label="طريقة التخطيط">
        <ChoiceChips value={d.method} onChange={pickMethod} items={METHODS} />
      </Group>

      <div className="rounded-2xl border border-line p-4">
        <Field label="كيف يُقاس التقدم؟">
          <Select value={d.measure} onChange={(e) => set("measure", e.target.value as Measure)}>
            {MEASURES.map((m) => <option key={m.value} value={m.value}>{m.label} — {m.hint}</option>)}
          </Select>
        </Field>
        <div className="mt-3">
          {d.measure === "manual" && (
            <Field label="النسبة الحالية (%)" hint="اتركها فارغة إن لم تبدأ بعد — لن يُعرض رقم وهمي.">
              <Input type="number" min={0} max={100} value={d.manualProgress ?? ""} onChange={(e) => set("manualProgress", e.target.value === "" ? null : Number(e.target.value))} />
            </Field>
          )}
          {d.measure === "binary" && <p className="text-xs text-muted">يبقى 0% حتى تحدد الهدف «مكتملاً».</p>}
          {metricEditor && (
            <div className="space-y-3">
              <Group label="الاتجاه">
                <ChoiceChips value={d.metric.direction} onChange={(v) => set("metric", { ...d.metric, direction: v })} items={[{ value: "increase", label: "زيادة" }, { value: "decrease", label: "تقليل" }, { value: "range", label: "البقاء ضمن نطاق" }]} />
              </Group>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {d.metric.direction === "range" ? (
                  <>
                    <Field label="الحد الأدنى"><Input type="number" value={d.metric.min ?? 0} onChange={(e) => set("metric", { ...d.metric, min: num(e.target.value) })} /></Field>
                    <Field label="الحد الأعلى"><Input type="number" value={d.metric.max ?? 0} onChange={(e) => set("metric", { ...d.metric, max: num(e.target.value) })} /></Field>
                  </>
                ) : (
                  <>
                    <Field label="البداية"><Input type="number" value={d.metric.start} onChange={(e) => set("metric", { ...d.metric, start: num(e.target.value) })} /></Field>
                    <Field label="المستهدف"><Input type="number" value={d.metric.target} onChange={(e) => set("metric", { ...d.metric, target: num(e.target.value) })} /></Field>
                  </>
                )}
                {!d.metric.source && <Field label="الحالية"><Input type="number" value={d.metric.current} onChange={(e) => set("metric", { ...d.metric, current: num(e.target.value) })} /></Field>}
                <Field label="الوحدة"><Input value={d.metric.unit} placeholder={unitHint} onChange={(e) => set("metric", { ...d.metric, unit: e.target.value })} /></Field>
              </div>
              {d.metric.direction !== "range" && (
                <Group label="مصدر القيمة الحالية" hint="من عادة: تُحسب من سجلات ممارستها بين تاريخي الهدف. من ادخار: المبلغ المدخر فيه الآن. لا تُكتب يدوياً، وربط العنصر بالهدف وحده لا يغيّر نسبته.">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Select aria-label="مصدر القيمة" value={d.metric.source ? `${d.metric.source.type}:${d.metric.source.id}` : ""} onChange={(e) => {
                      const [type, id] = e.target.value.split(/:(.*)/s) as [string, string];
                      set("metric", { ...d.metric, source: !e.target.value ? null : type === "savings" ? { type: "savings", id } : { type: "habit", id, count: d.metric.source?.type === "habit" ? d.metric.source.count : "completed" } });
                    }}>
                      <option value="">أكتبها بنفسي</option>
                      {(habits ?? []).map((h) => <option key={h.id} value={`habit:${h.id}`}>من عادة: {h.title}</option>)}
                      {(pots ?? []).map((p) => <option key={p.id} value={`savings:${p.id}`}>من ادخار: {p.title}</option>)}
                    </Select>
                    {d.metric.source?.type === "habit" && (
                      <Select aria-label="ما يُحسب من العادة" value={d.metric.source.count} onChange={(e) => set("metric", { ...d.metric, source: { type: "habit", id: d.metric.source!.id, count: e.target.value as "completed" | "total" } })}>
                        <option value="completed">عدد الممارسات المكتملة</option>
                        <option value="total">مجموع القيم أو الدقائق المسجلة</option>
                      </Select>
                    )}
                  </div>
                </Group>
              )}
            </div>
          )}
          {d.measure === "keyResults" && (
            <Group label="النتائج الرئيسية" hint="البداية ← المستهدف (يمكن أن يكون تنازلياً). الوزن 0 يعني أنها لا تُحتسب.">
              <div className="space-y-2">
                {krs.map((k, i) => (
                  <div key={k.id ?? i} className="grid grid-cols-[1fr_auto] gap-2 rounded-xl bg-surface-2 p-2 sm:grid-cols-[1fr_64px_64px_64px_72px_56px_auto]">
                    <Input value={k.title} placeholder="مثال: كتب منجزة" aria-label="النتيجة" onChange={(e) => setKrs((x) => x.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} />
                    <Button variant="ghost" size="icon" aria-label="حذف النتيجة" className="sm:order-last" onClick={() => setKrs((x) => x.filter((_, j) => j !== i))}><Icon name="close" className="size-4" /></Button>
                    {(["start", "current", "target"] as const).map((f) => (
                      <Input key={f} type="number" value={k[f]} aria-label={{ start: "البداية", current: "الحالية", target: "المستهدف" }[f]} title={{ start: "البداية", current: "الحالية", target: "المستهدف" }[f]} onChange={(e) => setKrs((x) => x.map((y, j) => (j === i ? { ...y, [f]: num(e.target.value) } : y)))} />
                    ))}
                    <Input value={k.unit ?? ""} placeholder="الوحدة" aria-label="الوحدة" onChange={(e) => setKrs((x) => x.map((y, j) => (j === i ? { ...y, unit: e.target.value } : y)))} />
                    <Input type="number" min={0} value={k.weight ?? 1} aria-label="الوزن" title="الوزن" onChange={(e) => setKrs((x) => x.map((y, j) => (j === i ? { ...y, weight: num(e.target.value) } : y)))} />
                  </div>
                ))}
                <Button variant="subtle" size="sm" onClick={() => setKrs((x) => [...x, { title: "", start: 0, current: 0, target: 10, weight: 1 }])}><Icon name="plus" className="size-3.5" />نتيجة رئيسية</Button>
              </div>
            </Group>
          )}
          {d.measure === "milestones" && (
            <Group label="مراحل الإنجاز" hint="لكل مرحلة وزن؛ التقدم = مجموع أوزان المنجز ÷ مجموع الأوزان.">
              <div className="space-y-2">
                {ms.map((m, i) => (
                  <div key={m.id ?? i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_150px_64px_auto]">
                    <Input value={m.title} placeholder="مثال: تصميم الواجهة" aria-label="المرحلة" onChange={(e) => setMs((x) => x.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} />
                    <Button variant="ghost" size="icon" aria-label="حذف المرحلة" className="sm:order-last" onClick={() => setMs((x) => x.filter((_, j) => j !== i))}><Icon name="close" className="size-4" /></Button>
                    <Input type="date" value={m.dueDate ?? ""} aria-label="موعد المرحلة" onChange={(e) => setMs((x) => x.map((y, j) => (j === i ? { ...y, dueDate: e.target.value || null } : y)))} />
                    <Input type="number" min={0} value={m.weight ?? 1} aria-label="وزن المرحلة" title="الوزن" onChange={(e) => setMs((x) => x.map((y, j) => (j === i ? { ...y, weight: num(e.target.value) } : y)))} />
                  </div>
                ))}
                <Button variant="subtle" size="sm" onClick={() => setMs((x) => [...x, { title: "", weight: 1 }])}><Icon name="plus" className="size-3.5" />مرحلة</Button>
              </div>
            </Group>
          )}
          {d.measure === "children" && <p className="text-xs text-muted">يُحسب تلقائياً من الأهداف الفرعية حسب أوزانها. الملغاة والمؤرشفة لا تُحتسب.</p>}
          {d.measure === "linked" && <p className="text-xs text-muted">يُحسب من المشاريع والمهام المرتبطة؛ كل مشروع أو مهمة وحدة واحدة. العادات تظهر للمتابعة ولا تتحول إلى نسبة.</p>}
        </div>
      </div>

      <button type="button" onClick={() => setMore(!more)} className="flex w-full items-center gap-2 text-sm text-accent">
        <Icon name={more ? "arrow-up" : "arrow-down"} className="size-4" />
        {more ? "إخفاء التفاصيل الإضافية" : "تفاصيل إضافية (اختيارية): السبب، النتيجة، التواريخ، العوائق…"}
      </button>

      {more && (
        <div className="space-y-4">
          <Field label="لماذا هذا الهدف مهم لك؟" hint="سيظهر لك عندما تحتاج إلى تذكير."><Textarea rows={2} value={d.why} onChange={(e) => set("why", e.target.value)} /></Field>
          <Field label="الوصف"><Textarea rows={2} value={d.description} onChange={(e) => set("description", e.target.value)} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="النتيجة المتوقعة"><Textarea rows={2} value={d.outcome} onChange={(e) => set("outcome", e.target.value)} /></Field>
            <Field label="معايير النجاح"><Textarea rows={2} value={d.successCriteria} onChange={(e) => set("successCriteria", e.target.value)} /></Field>
            <Field label="تاريخ البداية"><Input type="date" value={d.startDate} onChange={(e) => set("startDate", e.target.value)} /></Field>
            <Field label="الموعد النهائي"><Input type="date" value={d.dueDate} onChange={(e) => set("dueDate", e.target.value)} /></Field>
            <Field label="نوع الهدف">
              <Select value={d.kind} onChange={(e) => set("kind", e.target.value as Goal["kind"])}>
                {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label} — {k.hint}</option>)}
              </Select>
            </Field>
            <Field label="الحالة">
              <Select value={d.status} onChange={(e) => set("status", e.target.value as Goal["status"])}>
                {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </Select>
            </Field>
            {d.parentId && (
              <Field label="الوزن بين الأهداف الشقيقة" hint="يؤثر في تقدم الهدف الرئيسي إن كان يُقاس بفروعه. 0 = لا يُحتسب.">
                <Input type="number" min={0} value={d.weight} onChange={(e) => set("weight", num(e.target.value))} />
              </Field>
            )}
            <Field label="الوسوم" hint="افصل بينها بفاصلة"><Input value={d.tags} onChange={(e) => set("tags", e.target.value)} /></Field>
          </div>

          {d.method === "smart" && (
            <Group label="صياغة SMART (حقول إرشادية اختيارية)">
              <div className="grid gap-2 sm:grid-cols-2">
                {SMART_FIELDS.map((f) => (
                  <Field key={f.key} label={f.label}><Input value={d.smart[f.key]} placeholder={f.hint} onChange={(e) => set("smart", { ...d.smart, [f.key]: e.target.value })} /></Field>
                ))}
              </div>
            </Group>
          )}

          <TextList label="الموارد المطلوبة" values={d.resources} onChange={(v) => set("resources", v)} placeholder="كتاب، دورة، أداة، شخص…" />

          <Group label="العوائق المحتملة والحلول">
            <div className="space-y-2">
              {obs.map((o, i) => (
                <div key={o.id ?? i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Input value={o.text} placeholder="العائق" aria-label="العائق" onChange={(e) => setObs((x) => x.map((y, j) => (j === i ? { ...y, text: e.target.value } : y)))} />
                  <Button variant="ghost" size="icon" aria-label="حذف العائق" className="sm:order-last" onClick={() => setObs((x) => x.filter((_, j) => j !== i))}><Icon name="close" className="size-4" /></Button>
                  <Input value={o.solution ?? ""} placeholder="الحل" aria-label="الحل" onChange={(e) => setObs((x) => x.map((y, j) => (j === i ? { ...y, solution: e.target.value } : y)))} />
                </div>
              ))}
              <Button variant="subtle" size="sm" onClick={() => setObs((x) => [...x, { text: "", solution: "" }])}><Icon name="plus" className="size-3.5" />عائق</Button>
            </div>
          </Group>

          <Group label="المرفقات والروابط">
            <div className="space-y-2">
              {atts.map((a, i) => (
                <div key={a.id ?? i} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[1fr_1fr_auto]">
                  <Input value={a.title} placeholder="العنوان" aria-label="عنوان المرفق" onChange={(e) => setAtts((x) => x.map((y, j) => (j === i ? { ...y, title: e.target.value } : y)))} />
                  <Button variant="ghost" size="icon" aria-label="حذف المرفق" className="sm:order-last" onClick={() => setAtts((x) => x.filter((_, j) => j !== i))}><Icon name="close" className="size-4" /></Button>
                  <Input value={a.url} dir="ltr" placeholder="https://…" aria-label="الرابط" onChange={(e) => setAtts((x) => x.map((y, j) => (j === i ? { ...y, url: e.target.value } : y)))} />
                </div>
              ))}
              <Button variant="subtle" size="sm" onClick={() => setAtts((x) => [...x, { title: "", url: "" }])}><Icon name="plus" className="size-3.5" />رابط</Button>
            </div>
          </Group>

          <Field label="ملاحظات"><Textarea rows={3} value={d.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
    </Dialog>
  );
}

/** Marks a goal done with a short completion record. */
export function CompleteDialog({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const service = useGoalsService();
  const [at, setAt] = useState(localDate());
  const [result, setResult] = useState("");
  const [notes, setNotes] = useState("");
  return (
    <Dialog
      open
      onClose={onClose}
      title={`إكمال «${goal.title}»`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={async () => { await service.setStatus(goal.id, "done", { at, result, notes }); onClose(); }}><Icon name="check" className="size-4" />تأكيد الإكمال</Button>
        </>
      }
    >
      <Field label="تاريخ الإكمال"><Input type="date" value={at} onChange={(e) => setAt(e.target.value)} /></Field>
      <Field label="النتيجة النهائية"><Textarea rows={2} value={result} onChange={(e) => setResult(e.target.value)} placeholder="ماذا تحقق فعلاً؟" /></Field>
      <Field label="ملاحظات الإنجاز"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="ما الذي ساعدك؟ ماذا ستفعل بشكل مختلف؟" /></Field>
    </Dialog>
  );
}

/** Move a goal to another period (history kept) or under another parent. */
export function MoveDialog({ goal, goals, seasons, onClose }: { goal: Goal; goals: Goal[]; seasons: PeriodRow[]; onClose: () => void }) {
  const service = useGoalsService();
  const [periodKind, setPeriodKind] = useState<PeriodKind | null>(resolvePeriod(goal.periodId, seasons)?.kind ?? levelPeriodKind(goal.level));
  const [periodId, setPeriodId] = useState<string | null>(goal.periodId);
  const [parentId, setParentId] = useState<string | null>(goal.parentId);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const blocked = useMemo(() => descendants(goals, goal.id), [goals, goal.id]);
  const parents = goals.filter((g) => !g.deletedAt && !g.archivedAt && g.id !== goal.id && !blocked.has(g.id) && g.status !== "cancelled");
  const save = async () => {
    try {
      if (periodId !== goal.periodId) await service.movePeriod(goal.id, periodId, note);
      if (parentId !== goal.parentId) await service.moveGoal(goal.id, parentId);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open onClose={onClose} title={`نقل «${goal.title}»`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>نقل</Button></>}>
      <Group label="الفترة الجديدة" hint="تبقى الفترة السابقة في سجل الهدف وفي مراجعاتها.">
        <div className="flex gap-1.5">
          <Select aria-label="نوع الفترة" className="w-28 shrink-0" value={periodKind ?? ""} onChange={(e) => { setPeriodKind((e.target.value || null) as PeriodKind | null); setPeriodId(null); }}>
            <option value="">بدون</option>
            {(["year", "quarter", "season", "month", "week"] as PeriodKind[]).map((k) => <option key={k} value={k}>{PERIOD_KIND_LABEL[k]}</option>)}
          </Select>
          {periodKind && (
            <Select aria-label="الفترة" value={periodId ?? ""} onChange={(e) => setPeriodId(e.target.value || null)}>
              <option value="">اختر…</option>
              {periodChoices(periodKind, seasons, periodId).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </Select>
          )}
        </div>
      </Group>
      <Field label="الهدف الرئيسي">
        <Select value={parentId ?? ""} onChange={(e) => setParentId(e.target.value || null)}>
          <option value="">هدف مستقل (بلا أب)</option>
          {parents.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
        </Select>
      </Field>
      <Field label="سبب النقل (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}

export function SeasonDialog({ season, onClose }: { season?: PeriodRow; onClose: () => void }) {
  const service = useGoalsService();
  const [name, setName] = useState(season?.name ?? "");
  const [start, setStart] = useState(season?.start ?? localDate());
  const [end, setEnd] = useState(season?.end ?? "");
  const [focusText, setFocusText] = useState(season?.focusText ?? "");
  const [priorities, setPriorities] = useState<string[]>(season?.priorities ?? []);
  const [notes, setNotes] = useState(season?.notes ?? "");
  const [error, setError] = useState("");
  const save = async () => {
    try {
      await service.saveSeason({ id: season?.id, name, start, end, focusText, priorities, notes });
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
      title={season ? "تعديل الموسم" : "موسم أو فترة مخصصة"}
      footer={
        <>
          {season && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeSeason(season.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save} disabled={!name.trim() || !start || !end}>حفظ</Button>
        </>
      }
    >
      <Field label="الاسم"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="رمضان، الفصل الدراسي، تحدي 90 يوماً…" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="البداية"><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="النهاية"><Input type="date" value={end} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <Field label="التركيز الرئيسي"><Input value={focusText} onChange={(e) => setFocusText(e.target.value)} /></Field>
      <TextList label="الأولويات" values={priorities} onChange={setPriorities} />
      <Field label="ملاحظات"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}

export function ProjectDialog({ project, goalId, goals, onClose, onSaved }: { project?: Project; goalId: string | null; goals?: Goal[]; onClose: () => void; onSaved?: (id: string) => void }) {
  const service = useGoalsService();
  const [title, setTitle] = useState(project?.title ?? "");
  const [goal, setGoal] = useState<string | null>(project ? project.goalId : goalId);
  const [status, setStatus] = useState<Project["status"]>(project?.status ?? "next");
  const [dueDate, setDueDate] = useState(project?.dueDate ?? "");
  const save = async () => {
    const saved = await service.saveProject({ id: project?.id, goalId: goals ? goal : project?.goalId ?? goalId, title, status, dueDate: dueDate || null });
    onSaved?.(saved.id);
    onClose();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={project ? "تعديل المشروع" : "مشروع جديد"}
      footer={
        <>
          {project && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeProject(project.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save} disabled={!title.trim()}>حفظ</Button>
        </>
      }
    >
      <Field label="اسم المشروع"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: ربط الدفع والشحن" /></Field>
      <Group label="الحالة"><ChoiceChips value={status} onChange={setStatus} items={[{ value: "next", label: "التالي" }, { value: "active", label: "قيد العمل" }, { value: "done", label: "منجز" }]} /></Group>
      <Field label="الموعد"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
      {goals && (
        <Field label="الهدف الذي يخدمه (اختياري)">
          <Select value={goal ?? ""} onChange={(e) => setGoal(e.target.value || null)}>
            <option value="">مشروع مستقل</option>
            {goals.filter((g) => !g.deletedAt && (!g.archivedAt || g.id === goal)).map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
          </Select>
        </Field>
      )}
    </Dialog>
  );
}

