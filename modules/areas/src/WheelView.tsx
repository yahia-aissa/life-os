import { areaColor, daysBetween, formatDay, localDate, type LifeArea } from "@life-os/kernel";
import { useAreas } from "@life-os/kernel/react";
import { Button, Card, CardHeader, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, LineChart, RadarChart, Select, Signed, Textarea, type RadarSeries } from "@life-os/ui";
import { useState } from "react";
import { useAreasService, useAssessments } from "./hooks";
import { averageScore, compareAssessments, scoreSeries } from "./service";
import { PERIOD_LABEL, type Assessment, type AssessmentPeriod } from "./types";
import { areaStyle } from "./ui";

export function WheelView() {
  const { areas } = useAreas();
  const assessments = useAssessments();
  const service = useAreasService();
  const [rating, setRating] = useState<Assessment | "new" | null>(null);
  const [compareId, setCompareId] = useState<string | null>(null);
  const [trendArea, setTrendArea] = useState<string>("avg");
  if (!assessments) return null;

  const axes = areas.filter((a) => !a.parentId && !a.hidden);
  const current = assessments[0];
  const previous = assessments.find((a) => a.id === compareId) ?? assessments[1];
  const delta = current && previous ? compareAssessments(current, previous) : {};
  const since = current ? daysBetween(current.date, localDate()) : null;

  const series: RadarSeries[] = [];
  if (previous && previous !== current) series.push({ label: formatDay(previous.date, { year: true }), values: axes.map((a) => previous.scores[a.id] ?? null), color: "var(--violet)", dashed: true });
  if (current) series.push({ label: formatDay(current.date, { year: true }), values: axes.map((a) => current.scores[a.id] ?? null), color: "var(--accent)" });

  const trend = trendArea === "avg"
    ? [...assessments].reverse().map((a) => ({ label: formatDay(a.date), value: averageScore(a) }))
    : scoreSeries(assessments, trendArea).map((s) => ({ label: formatDay(s.date), value: s.score }));

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">عجلة الحياة</h2>
            <p className="text-xs text-muted">
              {current ? `آخر تقييم ${formatDay(current.date, { year: true })} (${PERIOD_LABEL[current.period]})${since ? ` — قبل ${since} يوماً` : " — اليوم"}` : "قيّم رضاك عن كل مجال من 1 إلى 10 لترى توازن حياتك."}
            </p>
          </div>
          <Button onClick={() => setRating("new")}><Icon name="gauge" className="size-4" />تقييم جديد</Button>
        </div>
        {!current ? (
          <EmptyState icon="gauge" title="لا تقييمات بعد" hint="التقييم شعورك أنت تجاه كل مجال الآن، لا حساباً من نشاطك. خذ دقيقتين وكن صادقاً مع نفسك." />
        ) : (
          <div className="grid items-center gap-6 lg:grid-cols-[3fr_2fr]">
            <RadarChart axes={axes.map((a) => ({ label: a.name, color: areaColor(a) }))} series={series} ariaLabel="عجلة الحياة: الرضا عن كل مجال" />
            <div>
              <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
                <span className="flex items-center gap-1.5"><span className="h-0.5 w-5 rounded bg-accent" />الحالي</span>
                {previous && previous !== current && <span className="flex items-center gap-1.5"><span className="h-0 w-5 border-t-2 border-dashed border-violet" />مقارنة بـ</span>}
                {assessments.length > 1 && (
                  <Select className="h-8 w-auto text-xs" value={previous?.id ?? ""} onChange={(e) => setCompareId(e.target.value)} aria-label="المقارنة مع تقييم">
                    {assessments.slice(1).map((a) => <option key={a.id} value={a.id}>{formatDay(a.date, { year: true })} · {PERIOD_LABEL[a.period]}</option>)}
                  </Select>
                )}
              </div>
              <ul className="space-y-1.5">
                {axes.map((a) => {
                  const v = current.scores[a.id];
                  const d = delta[a.id];
                  return (
                    <li key={a.id} className="flex items-center gap-2 text-sm" style={areaStyle(a)}>
                      <span className="size-2.5 shrink-0 rounded-full" style={{ background: "var(--area)" }} />
                      <span className="min-w-0 flex-1 truncate">{a.name}</span>
                      <span className="w-12 text-end font-semibold">{typeof v === "number" ? `${v}/10` : <span className="text-xs font-normal text-faint">—</span>}</span>
                      <span className={cn("w-10 text-end text-xs", d === undefined ? "" : d > 0 ? "text-accent" : d < 0 ? "text-warn" : "text-faint")}>{d === undefined ? "" : d === 0 ? "=" : <Signed value={d} />}</span>
                    </li>
                  );
                })}
              </ul>
              {averageScore(current) !== null && <p className="mt-3 border-t border-line pt-3 text-xs text-muted">المتوسط: <span className="font-semibold text-ink">{averageScore(current)}</span> / 10{previous && previous !== current && averageScore(previous) !== null && <> (كان {averageScore(previous)})</>}</p>}
              {current.note && <p className="mt-3 rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">{current.note}</p>}
            </div>
          </div>
        )}
        <p className="mt-4 text-[11px] text-faint">الرضا هنا مستقل عن تقدم أهدافك. انخفاض النشاط في مجال لا يعني بالضرورة أن فيه مشكلة، فلكل مجال موسمه.</p>
      </Card>

      {assessments.length > 1 && (
        <Card>
          <CardHeader title="تطور الرضا عبر الزمن" icon="trend" action={
            <Select className="h-8 w-auto text-xs" value={trendArea} onChange={(e) => setTrendArea(e.target.value)} aria-label="المجال">
              <option value="avg">متوسط كل المجالات</option>
              {areas.filter((a) => !a.hidden).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </Select>
          } />
          {trend.filter((t) => t.value !== null).length < 2 ? <p className="text-sm text-faint">يحتاج هذا المجال تقييمين على الأقل.</p> : <LineChart data={trend} min={0} max={10} ariaLabel="تطور الرضا" />}
        </Card>
      )}

      {assessments.length > 0 && (
        <Card>
          <CardHeader title="سجل التقييمات" icon="layers" />
          <ul className="divide-y divide-line">
            {assessments.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
                <span className="w-32">{formatDay(a.date, { year: true })}</span>
                <span className="rounded-lg bg-surface-2 px-2 py-0.5 text-[11px] text-muted">{PERIOD_LABEL[a.period]}</span>
                <span className="text-xs text-muted">{Object.keys(a.scores).length} مجالات · المتوسط {averageScore(a) ?? "—"}</span>
                <span className="flex-1" />
                {a !== current && <Button size="sm" variant="ghost" onClick={() => setCompareId(a.id)}>قارن</Button>}
                <Button size="sm" variant="ghost" onClick={() => setRating(a)}><Icon name="edit" className="size-3.5" />تعديل</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {rating && <RateDialog axes={axes} subs={areas.filter((a) => a.parentId && !a.hidden)} assessment={rating === "new" ? undefined : rating}
        onClose={() => setRating(null)} onDelete={rating === "new" ? undefined : async () => { await service.remove(rating.id); setRating(null); }} />}
    </div>
  );
}

function RateDialog({ axes, subs, assessment, onClose, onDelete }: { axes: LifeArea[]; subs: LifeArea[]; assessment?: Assessment; onClose: () => void; onDelete?: () => void }) {
  const service = useAreasService();
  const [date, setDate] = useState(assessment?.date ?? localDate());
  const [period, setPeriod] = useState<AssessmentPeriod>(assessment?.period ?? "monthly");
  const [scores, setScores] = useState<Record<string, number | null>>(assessment?.scores ?? {});
  const [notes, setNotes] = useState<Record<string, string>>(assessment?.notes ?? {});
  const [note, setNote] = useState(assessment?.note ?? "");
  const [withSubs, setWithSubs] = useState(subs.some((s) => typeof assessment?.scores[s.id] === "number"));
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const rows = withSubs ? axes.flatMap((a) => [a, ...subs.filter((s) => s.parentId === a.id)]) : axes;
  const rated = rows.filter((a) => typeof scores[a.id] === "number").length;

  const save = async () => {
    try {
      await service.saveAssessment({ id: assessment?.id, date, period, scores, notes, note });
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Dialog open wide onClose={onClose} title={assessment ? "تعديل التقييم" : "تقييم عجلة الحياة"}
      footer={<>
        {onDelete && <Button variant="danger" className="me-auto" onClick={onDelete}><Icon name="trash" className="size-4" />حذف</Button>}
        <Button variant="ghost" onClick={onClose}>إلغاء</Button>
        <Button onClick={save} disabled={!rated}>حفظ ({rated})</Button>
      </>}>
      <div className="grid gap-3 sm:grid-cols-[auto_1fr]">
        <Field label="التاريخ"><Input type="date" value={date} max={localDate()} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        <Field label="نوع المراجعة"><ChoiceChips value={period} onChange={setPeriod} items={(Object.keys(PERIOD_LABEL) as AssessmentPeriod[]).map((p) => ({ value: p, label: PERIOD_LABEL[p] }))} /></Field>
      </div>
      <p className="text-xs text-muted">ما مدى رضاك الآن عن كل مجال؟ 1 = غير راضٍ إطلاقاً، 10 = راضٍ تماماً. اترك ما لا تريد تقييمه.</p>
      {subs.length > 0 && (
        <label className="flex items-center gap-2 text-xs text-muted"><input type="checkbox" checked={withSubs} onChange={(e) => setWithSubs(e.target.checked)} className="accent-[var(--accent)]" />قيّم المجالات الفرعية أيضاً</label>
      )}
      <ul className="space-y-3">
        {rows.map((a) => {
          const v = scores[a.id] ?? null;
          return (
            <li key={a.id} style={areaStyle(a)} className={cn(a.parentId && "ps-5")}>
              <div className="mb-1.5 flex items-center gap-2 text-sm">
                <span className="size-2.5 rounded-full" style={{ background: "var(--area)" }} />
                <span className="flex-1 font-medium">{a.name}</span>
                <button type="button" className="text-[11px] text-faint hover:text-ink" onClick={() => setOpenNote(openNote === a.id ? null : a.id)}>{notes[a.id] ? "ملاحظة ✓" : "ملاحظة"}</button>
                {v !== null && <button type="button" className="text-[11px] text-faint hover:text-ink" onClick={() => setScores((s) => ({ ...s, [a.id]: null }))}>مسح</button>}
              </div>
              <div className="grid grid-cols-10 gap-1" role="radiogroup" aria-label={`الرضا عن ${a.name}`}>
                {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
                  <button key={n} type="button" role="radio" aria-checked={v === n} aria-label={String(n)} onClick={() => setScores((s) => ({ ...s, [a.id]: n }))}
                    className={cn("h-8 rounded-lg text-xs font-medium motion-safe:transition-colors", v !== null && n <= v ? "text-white" : "bg-surface-2 text-muted hover:text-ink")}
                    style={v !== null && n <= v ? { background: `color-mix(in srgb, var(--area) ${45 + n * 5}%, transparent)` } : undefined}>
                    {n}
                  </button>
                ))}
              </div>
              {openNote === a.id && <Input className="mt-2" value={notes[a.id] ?? ""} onChange={(e) => setNotes((x) => ({ ...x, [a.id]: e.target.value }))} placeholder="لماذا هذا التقييم؟ (اختياري)" aria-label={`ملاحظة عن ${a.name}`} />}
            </li>
          );
        })}
      </ul>
      <Field label="تأمل عام (اختياري)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="ما الذي لاحظته في توازن حياتك؟" /></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
