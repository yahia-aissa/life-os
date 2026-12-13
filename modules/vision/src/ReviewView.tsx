import { formatDay, localDate } from "@life-os/kernel";
import { useLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, Select, Textarea } from "@life-os/ui";
import { useMemo, useState } from "react";
import type { VisionData } from "./hooks";
import { useVersions, useVisionService } from "./hooks";
import { compareData, type DiffPart } from "./service";
import { REVIEW_KIND_LABEL, REVIEW_QUESTIONS, SHEETS, type ReviewKind, type StrategicReview, type VersionEntry } from "./types";
import { ListEditor, SectionHead, Group } from "./ui";

const FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(SHEETS.flatMap((s) => s.fields.map((f) => [f.key, f.label]))),
  title: "العنوان", description: "الوصف", ambitions: "الطموحات", targetDate: "التاريخ المستهدف",
  name: "الاسم", definition: "التعريف", behaviors: "السلوكيات", responsibilities: "المسؤوليات",
};
const dateTime = (iso: string) => new Date(iso).toLocaleString("ar-u-nu-latn", { dateStyle: "medium", timeStyle: "short" });

export function ReviewView({ data }: { data: VisionData }) {
  const [editing, setEditing] = useState<StrategicReview | "new" | null>(null);
  const last = data.reviews[0];
  return (
    <div className="space-y-8">
      <section>
        <SectionHead eyebrow="وقفة مع النفس" title="المراجعة الاستراتيجية" action={<Button size="sm" onClick={() => setEditing("new")}><Icon name="plus" className="size-4" />مراجعة جديدة</Button>} />
        <p className="-mt-2 mb-4 max-w-2xl text-sm leading-7 text-muted">
          راجع رسالتك ورؤاك وقيمك مرة في السنة على الأقل، أو كلما تغيّر شيء مهم في حياتك. عند حفظ المراجعة تُحفظ نسخة من كل ما كتبته، لتقارن بها لاحقاً.
          {last && <> آخر مراجعة: <span className="text-ink">{formatDay(last.date, { year: true })}</span>.</>}
        </p>
        {data.reviews.length === 0 ? (
          <EmptyState icon="history" title="لا مراجعات بعد" hint="المراجعة الأولى تثبّت نقطة البداية: ما تؤمن به وتطمح إليه اليوم." />
        ) : (
          <ul className="space-y-3">
            {data.reviews.map((r) => <ReviewCard key={r.id} review={r} onEdit={() => setEditing(r)} />)}
          </ul>
        )}
      </section>
      <HistorySection />
      {editing && <ReviewDialog key={editing === "new" ? "new" : editing.id} review={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function ReviewCard({ review, onEdit }: { review: StrategicReview; onEdit: () => void }) {
  const [open, setOpen] = useState(false);
  const answered = REVIEW_QUESTIONS.filter((q) => review.answers[q.id]);
  return (
    <li>
      <Card>
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid size-9 place-items-center rounded-xl bg-accent/15 text-accent"><Icon name="history" className="size-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="font-semibold">{review.title || REVIEW_KIND_LABEL[review.kind]}</p>
            <p className="text-xs text-muted">{formatDay(review.date, { year: true })} · {REVIEW_KIND_LABEL[review.kind]}</p>
          </div>
          <Button size="sm" variant="ghost" onClick={() => setOpen(!open)} aria-expanded={open}>{open ? "إخفاء" : "التفاصيل"}</Button>
          <Button size="sm" variant="ghost" onClick={onEdit} aria-label="تعديل المراجعة"><Icon name="edit" className="size-4" /></Button>
        </div>
        {review.decisions.length > 0 && (
          <div className="mt-3">
            <p className="mb-1 text-[11px] font-medium text-accent">القرارات</p>
            <ul className="space-y-1 text-sm">{review.decisions.map((d) => <li key={d} className="flex gap-2"><Icon name="check" className="mt-1 size-3.5 text-accent" />{d}</li>)}</ul>
          </div>
        )}
        {open && (
          <div className="mt-4 space-y-3 border-t border-line pt-4 text-sm">
            {answered.map((q) => (
              <div key={q.id}>
                <p className="text-xs text-muted">{q.prompt}</p>
                <p className="mt-1 whitespace-pre-line leading-7">{review.answers[q.id]}</p>
              </div>
            ))}
            {review.notes && <div><p className="text-xs text-muted">ملاحظات</p><p className="mt-1 whitespace-pre-line leading-7">{review.notes}</p></div>}
          </div>
        )}
      </Card>
    </li>
  );
}

function ReviewDialog({ review, onClose }: { review?: StrategicReview; onClose: () => void }) {
  const service = useVisionService();
  const [kind, setKind] = useState<ReviewKind>(review?.kind ?? "annual");
  const [date, setDate] = useState(review?.date ?? localDate());
  const [title, setTitle] = useState(review?.title ?? "");
  const [answers, setAnswers] = useState<Record<string, string>>(review?.answers ?? {});
  const [notes, setNotes] = useState(review?.notes ?? "");
  const [decisions, setDecisions] = useState(review?.decisions ?? []);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = async () => {
    try {
      await service.saveReview({ id: review?.id, kind, date, title, answers, notes, decisions });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open onClose={onClose} wide title={review ? "المراجعة" : "مراجعة استراتيجية جديدة"}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {review && (confirmDelete
            ? <Button variant="danger" size="sm" onClick={() => void service.removeReview(review.id).then(onClose)}>تأكيد الحذف</Button>
            : <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}><Icon name="trash" className="size-4" />حذف</Button>)}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={() => void save()}>حفظ المراجعة</Button>
        </div>
      }>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Group label="نوع المراجعة"><ChoiceChips value={kind} onChange={setKind} items={(Object.keys(REVIEW_KIND_LABEL) as ReviewKind[]).map((k) => ({ value: k, label: REVIEW_KIND_LABEL[k] }))} /></Group>
          <Field label="التاريخ"><Input type="date" value={date} max={localDate()} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        <Field label="عنوان (اختياري)"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={`مثال: مراجعة ${date.slice(0, 4)}`} /></Field>
        <p className="rounded-xl bg-surface-2 p-3 text-xs leading-6 text-muted">أسئلة للتأمل — أجب عمّا يعنيك منها فقط. يمكنك قبل الإجابة أن تفتح رسالتك ورؤاك في تبويب آخر وتعدّلها؛ النسخة السابقة لا تضيع.</p>
        {REVIEW_QUESTIONS.map((q) => (
          <Field key={q.id} label={q.prompt}>
            <Textarea rows={2} value={answers[q.id] ?? ""} onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })} />
          </Field>
        ))}
        <Field label="ملاحظات"><Textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        <Group label="القرارات"><ListEditor label="القرارات" items={decisions} onChange={setDecisions} placeholder="قرار واحد، ثم Enter" /></Group>
        {!review && <p className="text-[11px] text-faint">عند الحفظ تُحفظ نسخة من رسالتك ورؤاك وقيمك وأدوارك كما هي الآن.</p>}
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}

/* --------------------------------- history -------------------------------- */

function HistorySection() {
  const service = useVisionService();
  const versions = useVersions();
  const docs = useLiveQuery(() => service.documents(), [service]);
  const [docKey, setDocKey] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("current");

  // documents that have history, with the latest title known
  const options = useMemo(() => {
    const map = new Map<string, string>();
    for (const d of docs ?? []) map.set(d.docKey, d.title);
    for (const v of versions ?? []) if (!map.has(v.docKey)) map.set(v.docKey, `${v.title} (محذوف)`);
    return [...map.entries()].filter(([k]) => versions?.some((v) => v.docKey === k));
  }, [docs, versions]);

  const key = docKey || options[0]?.[0] || "";
  const list = (versions ?? []).filter((v) => v.docKey === key);
  const current = docs?.find((d) => d.docKey === key);
  const from = list.find((v) => v.id === fromId) ?? list[0];
  const to: { data: VersionEntry["data"]; label: string } | undefined = toId === "current"
    ? current && { data: current.data, label: "الآن" }
    : (() => { const v = list.find((x) => x.id === toId); return v && { data: v.data, label: dateTime(v.at) }; })();

  return (
    <section>
      <SectionHead eyebrow="كيف تطوّرت" title="سجل الإصدارات" />
      {!options.length ? (
        <EmptyState icon="history" title="لا إصدارات سابقة بعد" hint="حين تعدّل رسالتك أو رؤية أو قيمة، تُحفظ النسخة السابقة هنا ولا تُستبدل." />
      ) : (
        <Card>
          <div className="grid gap-3 md:grid-cols-3">
            <Field label="المستند">
              <Select value={key} onChange={(e) => { setDocKey(e.target.value); setFromId(""); setToId("current"); }}>
                {options.map(([k, title]) => <option key={k} value={k}>{title}</option>)}
              </Select>
            </Field>
            <Field label="من نسخة">
              <Select value={from?.id ?? ""} onChange={(e) => setFromId(e.target.value)}>
                {list.map((v) => <option key={v.id} value={v.id}>{dateTime(v.at)}{v.reason === "review" ? " · مراجعة" : ""}</option>)}
              </Select>
            </Field>
            <Field label="إلى">
              <Select value={toId} onChange={(e) => setToId(e.target.value)}>
                {current && <option value="current">النسخة الحالية</option>}
                {list.filter((v) => v.id !== from?.id).map((v) => <option key={v.id} value={v.id}>{dateTime(v.at)}</option>)}
              </Select>
            </Field>
          </div>
          {from && to ? <Comparison before={from.data} after={to.data} fromLabel={dateTime(from.at)} toLabel={to.label} /> : null}
          <ul className="mt-4 flex flex-wrap gap-1.5 border-t border-line pt-3">
            {list.map((v) => (
              <li key={v.id}>
                <button type="button" onClick={() => setFromId(v.id)} className={cn("rounded-full border px-2.5 py-1 text-[11px]", v.id === from?.id ? "border-accent text-ink" : "border-line text-muted hover:text-ink")}>
                  {formatDay(v.at.slice(0, 10), { year: true })}{v.reason === "review" && " ✦"}
                </button>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] text-faint">✦ نسخة محفوظة عند مراجعة استراتيجية.</p>
        </Card>
      )}
    </section>
  );
}

function Comparison({ before, after, fromLabel, toLabel }: { before: VersionEntry["data"]; after: VersionEntry["data"]; fromLabel: string; toLabel: string }) {
  const rows = compareData(before, after).filter((r) => r.parts.some((p) => p.text.trim()));
  const changed = rows.filter((r) => r.changed).length;
  return (
    <div className="mt-4">
      <p className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>{fromLabel}</span><Icon name="chevron-end" className="size-3.5" /><span>{toLabel}</span>
        <Badge tone={changed ? "accent" : "neutral"}>{changed ? `تغيّر ${changed} من ${rows.length}` : "لا تغيير"}</Badge>
      </p>
      <div className="space-y-3">
        {rows.map((r) => (
          <div key={r.key} className={cn("rounded-xl p-3", r.changed ? "bg-surface-2" : "opacity-60")}>
            <p className="mb-1 text-[11px] font-medium text-muted">{FIELD_LABELS[r.key] ?? r.key}</p>
            <p className="whitespace-pre-line text-sm leading-7"><Diff parts={r.parts} /></p>
          </div>
        ))}
      </div>
    </div>
  );
}

function Diff({ parts }: { parts: DiffPart[] }) {
  return (
    <>
      {parts.map((p, i) =>
        p.type === "same" ? <span key={i}>{p.text}</span>
          : p.type === "add" ? <ins key={i} className="rounded bg-[color:color-mix(in_srgb,var(--accent)_22%,transparent)] px-0.5 no-underline">{p.text}</ins>
          : <del key={i} className="rounded bg-[color:color-mix(in_srgb,var(--danger)_18%,transparent)] px-0.5 text-muted">{p.text}</del>,
      )}
    </>
  );
}
