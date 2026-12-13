import { formatDay, localDate } from "@life-os/kernel";
import { useLiveQuery } from "@life-os/kernel/react";
import { AutoSaveTextarea, Badge, Button, Card, Dialog, EmptyState, Field, Icon, Select, Textarea } from "@life-os/ui";
import { useState } from "react";
import { SeasonDialog } from "./dialogs";
import { useGoalsService, type GoalsData } from "./hooks";
import { isPast, PERIOD_KIND_LABEL, periodChoices, shiftPeriod, type Period } from "./periods";
import { average, DEFAULT_FILTERS, filterGoals } from "./query";
import { DECISIONS, GOAL_STATUS_LABEL, type Goal, type GoalDecision, type PeriodRow } from "./types";
import { GoalProgress, SectionTitle, StatusBadge, TextList } from "./ui";

export function PeriodsView({ data, period, onOpen, onPeriod }: { data: GoalsData; period?: Period; onOpen: (id: string) => void; onPeriod: (id: string) => void }) {
  const service = useGoalsService();
  const [season, setSeason] = useState<PeriodRow | "new" | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const reviews = useLiveQuery(async () => (period ? service.listReviews(period.id) : []), [service, period?.id, data.goals]);
  const row = data.rows.find((r) => r.id === period?.id);
  const goals = period ? filterGoals(data.goals, { ...DEFAULT_FILTERS, status: null, scope: "nested" }, { period, seasons: data.seasons }) : [];
  const counted = goals.filter((g) => g.status !== "cancelled" && g.status !== "idea");
  const done = counted.filter((g) => g.status === "done");
  const unfinished = counted.filter((g) => g.status !== "done");
  const ended = period ? isPast(period) : false;
  const today = localDate();

  return (
    <div className="space-y-4">
      {!period ? (
        <Card><EmptyState icon="calendar" title="اختر فترة" hint="اختر سنة أو فصلاً أو شهراً أو أسبوعاً أو موسماً من الأعلى لترى تركيزها وأولوياتها ومراجعاتها." /></Card>
      ) : (
        <>
          {ended && unfinished.length > 0 && !reviews?.length && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/40 bg-warn/10 p-4 text-sm">
              <span>انتهت {period.label} وفيها {unfinished.length} أهداف غير مكتملة. راجعها وقرر مصير كل هدف — لن يُنقل شيء دون موافقتك.</span>
              <Button size="sm" onClick={() => setReviewing(true)}>مراجعة الفترة</Button>
            </div>
          )}
          <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
            <Card>
              <SectionTitle title={period.label} hint={`${PERIOD_KIND_LABEL[period.kind]} · ${formatDay(period.start, { year: true })} – ${formatDay(period.end, { year: true })}`} action={period.kind === "season" && row ? <Button size="sm" variant="ghost" onClick={() => setSeason(row)}><Icon name="edit" className="size-3.5" />تعديل</Button> : undefined} />
              <div className="space-y-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold">التركيز الرئيسي</span>
                  <AutoSaveTextarea rows={1} value={row?.focusText ?? ""} onSave={(v) => service.savePeriodNotes(period.id, { focusText: v })} placeholder="محور هذه الفترة في جملة" className="w-full resize-none rounded-xl border border-line bg-panel px-3 py-2 text-sm" />
                </label>
                <Priorities key={period.id} values={row?.priorities ?? []} onSave={(v) => service.savePeriodNotes(period.id, { priorities: v })} />
                <label className="block space-y-1.5">
                  <span className="text-xs font-semibold">ملاحظات</span>
                  <AutoSaveTextarea rows={3} value={row?.notes ?? ""} onSave={(v) => service.savePeriodNotes(period.id, { notes: v })} className="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm" />
                </label>
              </div>
            </Card>
            <Card>
              <SectionTitle title="أهداف الفترة" hint="بما فيها أهداف الفترات الداخلية" action={<Button size="sm" variant={ended ? "primary" : "subtle"} onClick={() => setReviewing(true)}><Icon name="history" className="size-3.5" />مراجعة</Button>} />
              <div className="mb-3 grid grid-cols-3 gap-2 text-center">
                <Mini label="مخطط لها" value={counted.length} />
                <Mini label="مكتملة" value={done.length} />
                <Mini label="متوسط التقدم" value={average(counted.map((g) => data.engine.progress(g).value)) ?? "—"} suffix={average(counted.map((g) => data.engine.progress(g).value)) === null ? "" : "%"} />
              </div>
              {goals.length === 0 ? <p className="text-xs text-muted">لا أهداف مرتبطة بهذه الفترة.</p> : (
                <ul className="space-y-2">
                  {goals.slice(0, 12).map((g) => (
                    <li key={g.id}>
                      <button type="button" onClick={() => onOpen(g.id)} className="grid w-full grid-cols-[1fr_auto] items-center gap-2 text-start text-sm hover:text-accent">
                        <span className="truncate">{g.title}</span>
                        <StatusBadge status={g.status} />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <Card>
            <SectionTitle title="مراجعات هذه الفترة" hint="كل مراجعة تحفظ صورة الأهداف كما كانت — لا تتغير لاحقاً" />
            {!reviews?.length ? <p className="text-xs text-muted">لا مراجعات بعد.</p> : (
              <div className="space-y-3">{reviews.map((r) => <ReviewCard key={r.id} review={r} goals={data.goals} onOpen={onOpen} />)}</div>
            )}
          </Card>
        </>
      )}

      <Card>
        <SectionTitle title="المواسم والفترات المخصصة" hint="رمضان، فصل دراسي، تحدٍّ لمدة 90 يوماً… يمكن أن تتداخل مع الأشهر دون احتساب مزدوج" action={<Button size="sm" onClick={() => setSeason("new")}><Icon name="plus" className="size-3.5" />موسم</Button>} />
        {data.seasons.length === 0 ? <p className="text-xs text-muted">لا مواسم بعد.</p> : (
          <ul className="divide-y divide-line/60">
            {data.seasons.map((s) => {
              const n = data.goals.filter((g) => !g.deletedAt && g.periodId === s.id).length;
              const now = s.start <= today && s.end >= today;
              return (
                <li key={s.id} className="flex items-center gap-3 py-2.5">
                  <button type="button" className="min-w-0 flex-1 text-start" onClick={() => onPeriod(s.id)}>
                    <span className="flex items-center gap-2 text-sm font-medium">{s.name}{now && <Badge tone="accent">جارٍ الآن</Badge>}{s.end < today && <Badge>انتهى</Badge>}</span>
                    <span className="text-[11px] text-muted">{formatDay(s.start, { year: true })} – {formatDay(s.end, { year: true })} · {n} أهداف</span>
                  </button>
                  <Button size="icon" variant="ghost" className="size-8" aria-label={`تعديل ${s.name}`} onClick={() => setSeason(s)}><Icon name="edit" className="size-3.5" /></Button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {season && <SeasonDialog season={season === "new" ? undefined : season} onClose={() => setSeason(null)} />}
      {reviewing && period && <ReviewDialog period={period} goals={goals} data={data} onClose={() => setReviewing(false)} />}
    </div>
  );
}

function Mini({ label, value, suffix = "" }: { label: string; value: number | string; suffix?: string }) {
  return (
    <div className="rounded-xl bg-surface-2 p-2">
      <p className="text-lg font-semibold tabular-nums">{value}{suffix}</p>
      <p className="text-[11px] text-muted">{label}</p>
    </div>
  );
}

function Priorities({ values, onSave }: { values: string[]; onSave: (v: string[]) => void }) {
  const [list, setList] = useState(values);
  const dirty = JSON.stringify(list.filter((x) => x.trim())) !== JSON.stringify(values);
  return (
    <div>
      <TextList label="الأولويات" values={list} onChange={setList} />
      {dirty && <Button size="sm" className="mt-2" onClick={() => onSave(list)}>حفظ الأولويات</Button>}
    </div>
  );
}

function ReviewCard({ review, goals, onOpen }: { review: Awaited<ReturnType<ReturnType<typeof useGoalsService>["listReviews"]>>[number]; goals: Goal[]; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const done = review.snapshot.filter((s) => s.status === "done").length;
  return (
    <div className="rounded-2xl border border-line p-3">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-start" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="text-sm font-medium">مراجعة {formatDay(review.date, { year: true })}</span>
        <span className="text-xs text-muted">{done} / {review.snapshot.length} مكتملة</span>
      </button>
      {open && (
        <div className="mt-3 space-y-3 text-sm">
          <ul className="space-y-1">
            {review.snapshot.map((s) => {
              const d = review.decisions.find((x) => x.goalId === s.goalId);
              const exists = goals.some((g) => g.id === s.goalId && !g.deletedAt);
              return (
                <li key={s.goalId} className="flex flex-wrap justify-between gap-2">
                  {exists ? <button type="button" className="hover:text-accent" onClick={() => onOpen(s.goalId)}>{s.title}</button> : <span className="text-muted">{s.title}</span>}
                  <span className="text-xs text-muted">{GOAL_STATUS_LABEL[s.status]} · {s.progress === null ? "بلا بيانات" : `${Math.round(s.progress)}%`}{d ? ` · ${DECISIONS.find((x) => x.value === d.decision)?.label}` : ""}</span>
                </li>
              );
            })}
          </ul>
          {([["العوائق", review.obstacles], ["أسباب التأخير", review.delays], ["الدروس المستفادة", review.lessons], ["القرارات", review.decisionsText]] as const).filter(([, v]) => v).map(([k, v]) => (
            <p key={k}><span className="text-muted">{k}: </span>{v}</p>
          ))}
          {review.nextPriorities.length > 0 && <p><span className="text-muted">أولويات الفترة التالية: </span>{review.nextPriorities.join("، ")}</p>}
        </div>
      )}
    </div>
  );
}

/** A period review: what was planned, what got done, and a decision per unfinished goal. */
function ReviewDialog({ period, goals, data, onClose }: { period: Period; goals: Goal[]; data: GoalsData; onClose: () => void }) {
  const service = useGoalsService();
  const planned = goals.filter((g) => g.status !== "idea" && !g.archivedAt);
  const unfinished = planned.filter((g) => g.status !== "done" && g.status !== "cancelled");
  const nextId = period.kind === "season" ? null : shiftPeriod(period.id, 1);
  const [decisions, setDecisions] = useState<Record<string, { decision: GoalDecision; toPeriodId: string | null }>>(() => Object.fromEntries(unfinished.map((g) => [g.id, { decision: "continue" as GoalDecision, toPeriodId: nextId }])));
  const [text, setText] = useState({ obstacles: "", delays: "", lessons: "", decisionsText: "" });
  const [next, setNext] = useState<string[]>([]);
  const [error, setError] = useState("");
  const save = async () => {
    setError("");
    try {
      await service.saveReview({
        periodId: period.id,
        goalIds: planned.map((g) => g.id),
        ...text,
        nextPriorities: next,
        decisions: Object.entries(decisions).filter(([, d]) => d.decision !== "continue").map(([goalId, d]) => ({ goalId, decision: d.decision, toPeriodId: d.decision === "move" ? d.toPeriodId : null })),
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const done = planned.filter((g) => g.status === "done");
  const avg = average(planned.filter((g) => g.status !== "cancelled").map((g) => data.engine.progress(g).value));
  return (
    <Dialog open wide onClose={onClose} title={`مراجعة ${period.label}`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ المراجعة</Button></>}>
      <div className="grid grid-cols-3 gap-2 text-center">
        <Mini label="مخطط لها" value={planned.length} />
        <Mini label="مكتملة" value={done.length} />
        <Mini label="متوسط التقدم" value={avg ?? "—"} suffix={avg === null ? "" : "%"} />
      </div>
      {done.length > 0 && <p className="text-xs text-muted">أُنجز: {done.map((g) => g.title).join("، ")}</p>}
      {unfinished.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold">قرار كل هدف غير مكتمل</p>
          {unfinished.map((g) => {
            const d = decisions[g.id]!;
            return (
              <div key={g.id} className="rounded-xl bg-surface-2 p-3">
                <div className="mb-2 flex items-center justify-between gap-2 text-sm"><span className="truncate">{g.title}</span><GoalProgress result={data.engine.progress(g)} className="w-32" /></div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select aria-label={`قرار ${g.title}`} value={d.decision} onChange={(e) => setDecisions((x) => ({ ...x, [g.id]: { ...d, decision: e.target.value as GoalDecision } }))}>
                    {DECISIONS.map((x) => <option key={x.value} value={x.value}>{x.label}</option>)}
                  </Select>
                  {d.decision === "move" && (
                    <Select aria-label={`الفترة الجديدة لـ${g.title}`} value={d.toPeriodId ?? ""} onChange={(e) => setDecisions((x) => ({ ...x, [g.id]: { ...d, toPeriodId: e.target.value || null } }))}>
                      <option value="">اختر الفترة…</option>
                      {[...(period.kind === "season" ? [] : periodChoices(period.kind, data.seasons, d.toPeriodId)), ...periodChoices("season", data.seasons)].filter((p) => p.id !== period.id).map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                    </Select>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="العوائق"><Textarea rows={2} value={text.obstacles} onChange={(e) => setText({ ...text, obstacles: e.target.value })} /></Field>
        <Field label="أسباب التأخير"><Textarea rows={2} value={text.delays} onChange={(e) => setText({ ...text, delays: e.target.value })} /></Field>
        <Field label="الدروس المستفادة"><Textarea rows={2} value={text.lessons} onChange={(e) => setText({ ...text, lessons: e.target.value })} /></Field>
        <Field label="قرارات أخرى"><Textarea rows={2} value={text.decisionsText} onChange={(e) => setText({ ...text, decisionsText: e.target.value })} /></Field>
      </div>
      <TextList label="أولويات الفترة القادمة" values={next} onChange={setNext} />
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}


