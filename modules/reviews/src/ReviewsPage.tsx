import { addDays, formatDay, localDate, type Metric } from "@life-os/kernel";
import { useKernel, useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { Badge, Button, Card, cn, EmptyState, Icon, Input, PageHeader, Signed, Stat, Textarea } from "@life-os/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { byModule, createReviewsService, delta, dueReview, periodRange, previousRange, topMetrics } from "./service";
import { CORE_QUESTIONS, MODULE_ID, PERIOD_LABEL, type Period, type Review } from "./types";

const STEPS = ["نظرة عامة", "الإنجازات", "التأمل", "الفترة القادمة"];

export function useReviewsService() {
  const ctx = useModuleContext(MODULE_ID);
  return useMemo(() => createReviewsService(ctx), [ctx]);
}

export function formatMetric(m: Metric): string {
  if (m.value === null) return "—";
  switch (m.format) {
    case "percent": return `${m.value}%`;
    case "hours": return `${m.value} س`;
    case "score": return `${m.value} ${m.suffix ?? ""}`.trim();
    default: return String(m.value);
  }
}

function rangeLabel(period: Period, start: string, end: string) {
  return period === "weekly"
    ? `أسبوع ${formatDay(start)} – ${formatDay(end)}`
    : new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { month: "long", year: "numeric" }).format(new Date(`${start}T12:00:00`));
}

export function ReviewsPage() {
  const service = useReviewsService();
  const today = localDate();
  const reviews = useLiveQuery(() => service.reviews.list(), [service]);
  const [openId, setOpenId] = useState<string | null>(null);
  if (!reviews) return null;

  const due = dueReview(reviews, today);
  const current = reviews.find((r) => r.id === openId);
  const start = async (period: Period, s: string, e: string) => setOpenId((await service.open(period, s, e)).id);
  const week = periodRange("weekly", today);
  const month = periodRange("monthly", today);
  const past = [...reviews].sort((a, b) => b.start.localeCompare(a.start) || a.period.localeCompare(b.period));

  return (
    <div className="mx-auto max-w-6xl">
      {current ? (
        <ReviewWizard key={current.id} review={current} onClose={() => setOpenId(null)} />
      ) : (
        <>
          <PageHeader title="المراجعات" subtitle="توقف قليلاً، انظر إلى الصورة الكاملة، وقرّر الخطوة التالية." />
          <div className="grid gap-4 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <Card className={cn(due && "border-accent/40 bg-accent/5")}>
                {due ? (
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="grid size-12 place-items-center rounded-2xl bg-accent text-on-accent"><Icon name="layers" /></span>
                    <div className="flex-1">
                      <p className="text-sm text-muted">حان وقت</p>
                      <p className="text-lg font-bold">{PERIOD_LABEL[due.period]} — {rangeLabel(due.period, due.start, due.end)}</p>
                      <p className="text-xs text-muted">حوالي 10 دقائق · الأرقام تُجمع تلقائياً من كل الوحدات</p>
                    </div>
                    <Button onClick={() => start(due.period, due.start, due.end)}>ابدأ المراجعة<Icon name="chevron-end" className="size-4" /></Button>
                  </div>
                ) : (
                  <EmptyState icon="check" title="لا مراجعة مستحقة الآن" hint="المراجعة الأسبوعية تُفتح يوم الخميس، والشهرية في آخر يومين من الشهر." />
                )}
              </Card>
              <div className="grid gap-3 sm:grid-cols-2">
                <Button variant="subtle" className="h-auto justify-start p-4" onClick={() => start("weekly", week.start, week.end)}>
                  <Icon name="calendar" />
                  <span className="text-start"><b className="block">مراجعة هذا الأسبوع</b><span className="text-xs text-muted">{rangeLabel("weekly", week.start, week.end)}</span></span>
                </Button>
                <Button variant="subtle" className="h-auto justify-start p-4" onClick={() => start("monthly", month.start, month.end)}>
                  <Icon name="layers" />
                  <span className="text-start"><b className="block">مراجعة هذا الشهر</b><span className="text-xs text-muted">{rangeLabel("monthly", month.start, month.end)}</span></span>
                </Button>
              </div>
            </div>
            <Card>
              <p className="mb-3 text-sm font-semibold">المراجعات السابقة</p>
              {past.length === 0 ? (
                <p className="text-xs text-muted">ستظهر مراجعاتك هنا.</p>
              ) : (
                <ul className="space-y-1">
                  {past.map((r) => (
                    <li key={r.id}>
                      <button type="button" onClick={() => setOpenId(r.id)} className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-start text-sm hover:bg-surface-2">
                        <span className="truncate">{rangeLabel(r.period, r.start, r.end)}</span>
                        <Badge tone={r.status === "done" ? "accent" : "warn"}>{r.status === "done" ? (r.period === "weekly" ? "أسبوعية" : "شهرية") : "مسودة"}</Badge>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function ReviewWizard({ review, onClose }: { review: Review; onClose: () => void }) {
  const service = useReviewsService();
  const kernel = useKernel();
  const [step, setStep] = useState(review.status === "done" ? 4 : review.step);
  const prev = previousRange(review.period, review.start);
  const stats = useLiveQuery(async () => {
    const [cur, before] = await Promise.all([kernel.metrics(review.start, review.end), kernel.metrics(prev.start, prev.end)]);
    return { cur, before };
  }, [kernel, review.start, review.end]);
  const known = (stats?.cur.metrics ?? []).filter((m) => m.value !== null);
  const questions = [
    ...CORE_QUESTIONS.filter((q) => q.periods.includes(review.period)),
    ...kernel.reviewQuestions.filter((q) => (q.periods as string[]).includes(review.period)),
  ];
  const [winsQ, ...reflectQs] = questions;
  const [priorities, setPriorities] = useState<string[]>(() => [...review.priorities, "", "", ""].slice(0, 3));
  const [asTasks, setAsTasks] = useState(true);
  const hasAi = kernel.aiTools().some((t) => t.name === "assistant_review_insight");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const go = (s: number) => { setStep(s); void service.update(review.id, { step: Math.min(s, 3) }); };
  const finish = async () => {
    const clean = priorities.map((p) => p.trim()).filter(Boolean);
    await service.update(review.id, { priorities: clean });
    if (asTasks && review.status !== "done") {
      const due = addDays(review.end, 1);
      for (const title of clean) await kernel.runTool("planning_create_task", { title, dueDate: due, priority: 2, tags: ["أولوية"] }).catch(() => undefined);
    }
    await service.complete({ ...review, priorities: clean }, stats?.cur.metrics ?? [], stats?.cur.highlights ?? []);
    setStep(4);
  };
  const askAi = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const text = await kernel.runTool<string>("assistant_review_insight", { reviewId: review.id });
      await service.update(review.id, { aiSummary: text });
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "تعذّرت قراءة المساعد الآن. أعد المحاولة بعد قليل.");
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <Badge tone="accent">{PERIOD_LABEL[review.period]}</Badge>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">{rangeLabel(review.period, review.start, review.end)}</h1>
        </div>
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>{review.status === "done" ? "رجوع" : "حفظ والخروج"}</Button>
          {step < 3 && <Button onClick={() => go(step + 1)}>التالي: {STEPS[step + 1]}<Icon name="chevron-end" className="size-4" /></Button>}
          {step === 3 && <Button onClick={finish}><Icon name="check" className="size-4" />إنهاء المراجعة</Button>}
          {step === 4 && <Button variant="subtle" onClick={() => go(0)}><Icon name="edit" className="size-4" />تعديل</Button>}
        </div>
      </div>

      {step < 4 && (
        <ol className="mb-6 flex items-center gap-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <button type="button" onClick={() => go(i)} className="flex items-center gap-2">
                <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold", i < step ? "bg-accent text-on-accent" : i === step ? "border-2 border-accent text-accent" : "bg-surface-2 text-muted")}>
                  {i < step ? <Icon name="check" className="size-4" /> : i + 1}
                </span>
                <span className={cn("hidden text-sm sm:inline", i === step ? "font-semibold" : "text-muted")}>{s}</span>
              </button>
              {i < STEPS.length - 1 && <span className={cn("h-px flex-1", i < step ? "bg-accent" : "bg-line")} />}
            </li>
          ))}
        </ol>
      )}

      {/* every module keeps a tile: its first indicator; all of them are listed below, by module (AUD-04) */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {topMetrics(known, step === 0 || step === 4 ? 8 : 4).map((m) => {
          const d = delta(m, stats?.before.metrics.find((x) => x.id === m.id));
          const good = d !== null && (m.higherIsBetter === false ? d < 0 : d > 0);
          return (
            <Stat
              key={m.id}
              icon={m.icon}
              label={m.label}
              value={formatMetric(m)}
              delta={d !== null && Math.abs(d) >= (m.format === "score" ? 0.05 : 0.5) ? <span className={good ? "text-accent" : "text-warn"}><Signed value={d} digits={m.format === "score" || m.format === "hours" ? 1 : 0} suffix={m.format === "percent" ? " نقطة" : ""} /> عن الفترة السابقة</span> : "مثل الفترة السابقة"}
            />
          );
        })}
      </div>
      {(step === 0 || step === 4) && known.length > 0 && (
        <details className="mb-4 rounded-2xl border border-line px-4 py-3">
          <summary className="cursor-pointer text-sm font-semibold">كل المؤشرات ({known.length})</summary>
          <div className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {byModule(known).map(([moduleId, list]) => (
              <div key={moduleId}>
                <p className="mb-1 text-xs font-semibold text-muted">{kernel.modules.find((x) => x.id === moduleId)?.name ?? moduleId}</p>
                <ul className="space-y-1 text-sm">{list.map((m) => {
                  const d = delta(m, stats?.before.metrics.find((x) => x.id === m.id));
                  return <li key={m.id} className="flex justify-between gap-2"><span className="text-muted">{m.label}</span><span className="tabular-nums">{formatMetric(m)}{d !== null && Math.abs(d) >= 0.5 ? <span className="ms-1 text-[11px] text-muted">(<Signed value={d} digits={m.format === "score" || m.format === "hours" ? 1 : 0} />)</span> : null}</span></li>;
                })}</ul>
              </div>
            ))}
          </div>
        </details>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {step === 0 && (
            <Card>
              <p className="mb-3 text-sm font-semibold">أبرز ما حدث</p>
              {stats?.cur.highlights.length ? (
                <ul className="space-y-2 text-sm">{stats.cur.highlights.map((h) => <li key={h} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />{h}</li>)}</ul>
              ) : (
                <p className="text-sm text-muted">لا إنجازات مسجلة تلقائياً في هذه الفترة — ستضيفها بنفسك في الخطوة التالية.</p>
              )}
            </Card>
          )}
          {step === 1 && winsQ && <QuestionCard review={review} q={winsQ} chips={stats?.cur.highlights} />}
          {step === 2 && reflectQs.map((q) => <QuestionCard key={q.id} review={review} q={q} />)}
          {step === 3 && (
            <Card>
              <p className="mb-1 text-sm font-semibold">أهم 3 أولويات للفترة القادمة</p>
              <p className="mb-4 text-xs text-muted">اختر ما سيُحدث أكبر فرق — ليس كل ما يجب فعله.</p>
              <div className="space-y-2">
                {priorities.map((p, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-accent/10 text-xs font-semibold text-accent">{i + 1}</span>
                    <Input value={p} onChange={(e) => setPriorities((x) => x.map((v, j) => (j === i ? e.target.value : v)))} placeholder={["مثال: اختيار مزود الدفع وإنهاء الربط", "مثال: 4 جلسات رياضة", "مثال: إنهاء كتاب العادات الذرية"][i]} />
                  </div>
                ))}
              </div>
              <label className="mt-4 flex items-center gap-2 text-sm">
                <input type="checkbox" checked={asTasks} onChange={(e) => setAsTasks(e.target.checked)} className="size-4 accent-[var(--accent)]" />
                أضفها كمهام مهمة تبدأ {formatDay(addDays(review.end, 1), { weekday: true })}
              </label>
            </Card>
          )}
          {step === 4 && (
            <>
              {questions.filter((q) => review.answers[q.id]?.trim()).map((q) => (
                <Card key={q.id}>
                  <p className="mb-2 text-sm font-semibold">{q.prompt}</p>
                  <p className="whitespace-pre-wrap text-sm leading-7 text-muted">{review.answers[q.id]}</p>
                </Card>
              ))}
              {review.priorities.length > 0 && (
                <Card>
                  <p className="mb-2 text-sm font-semibold">أولويات الفترة القادمة</p>
                  <ol className="list-decimal space-y-1 ps-5 text-sm">{review.priorities.map((p) => <li key={p}>{p}</li>)}</ol>
                </Card>
              )}
            </>
          )}
        </div>
        <div className="space-y-4">
          <Card className="border-accent/30 bg-accent/5">
            <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="sparkles" className="size-4" />قراءة المساعد</p>
            {review.aiSummary ? (
              <p className="whitespace-pre-wrap text-sm leading-7">{review.aiSummary}</p>
            ) : hasAi ? (
              <>
                <p className="mb-3 text-xs leading-relaxed text-muted">يقرأ المساعد أرقامك وإجاباتك ويقترح ملاحظات وخطوات.</p>
                <Button size="sm" onClick={askAi} disabled={aiLoading}>{aiLoading ? "يحلل…" : "اطلب قراءة المساعد"}</Button>
                {aiError && <p role="alert" className="mt-3 text-xs leading-relaxed text-danger">{aiError}</p>}
              </>
            ) : (
              <p className="text-xs leading-relaxed text-muted">فعّل المساعد الذكي من الإعدادات ليحلل مراجعتك ويقترح الخطوات.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function QuestionCard({ review, q, chips }: { review: Review; q: { id: string; prompt: string; moduleId?: string }; chips?: string[] }) {
  const service = useReviewsService();
  const [text, setText] = useState(review.answers[q.id] ?? "");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const pending = useRef<string | null>(null);
  const latest = useRef(review);
  latest.current = review;
  const flush = () => {
    clearTimeout(timer.current);
    if (pending.current === null) return;
    const v = pending.current;
    pending.current = null;
    void service.update(review.id, { answers: { ...latest.current.answers, [q.id]: v } });
  };
  const save = (v: string) => {
    pending.current = v;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 500);
  };
  // never lose an answer typed just before leaving the step
  useEffect(() => () => flush(), []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card>
      <p className="mb-2 text-sm font-semibold">{q.prompt}</p>
      {chips && chips.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {chips.map((c) => (
            <button key={c} type="button" onClick={() => { const v = text ? `${text}\n• ${c}` : `• ${c}`; setText(v); save(v); }} className="rounded-full border border-dashed border-accent/40 px-2.5 py-1 text-[11px] text-accent">+ {c}</button>
          ))}
        </div>
      )}
      <Textarea value={text} onChange={(e) => { setText(e.target.value); save(e.target.value); }} onBlur={flush} placeholder="اكتب إجابتك…" rows={4} className="bg-surface-2/50" />
    </Card>
  );
}
