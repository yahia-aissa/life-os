import { useKernel, useLiveQuery, AppLink } from "@life-os/kernel/react";
import { AutoSaveTextarea, Button, Card, CheckboxField, cn, Dialog, Icon, Input, Progress } from "@life-os/ui";
import { useEffect, useState } from "react";
import { criterionLabel, logOf, outcome, targetOn, type LogIndex } from "./engine";
import { useRoutineService, useRoutinesData } from "./hooks";
import { availableSteps, currentStep, elapsedMs, progress, stepMs, type FullSession } from "./routine";
import type { CompleteInput } from "./routineService";
import { fmtClock, fmtMin, SessionBadge, StepGlyph } from "./routineUi";
import { LOG_STATUS_LABEL, STEP_KIND_LABEL, STEP_STATUS_LABEL, type Habit, type StepExecution, type StepSnapshot, type StepStatus } from "./types";

function useTick(on: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

const STEP_TONE: Record<StepStatus, string> = { pending: "bg-surface-2 text-muted", active: "border-2 border-accent text-accent", done: "bg-accent text-on-accent", partial: "bg-accent/40 text-ink", skipped: "bg-surface-2 text-faint line-through" };

/**
 * Execution mode: one step at a time, calm and without distractions. Leaving
 * keeps the session (it lives in the database); the timer, if any, is the
 * calendar's. A timer running out never completes a step.
 */
export function RoutineRunner({ sessionId, onExit }: { sessionId: string; onExit: () => void }) {
  const { service, data, idx } = useRoutinesData();
  const s = data?.sessions.find((x) => x.id === sessionId);
  const now = useTick(!!s && s.status === "running");
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<{ step: StepSnapshot; exec: StepExecution } | null>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);
  if (!data) return null;
  if (!s) return <Card><p className="mb-3 text-sm">الجلسة غير موجودة.</p><Button size="sm" variant="ghost" onClick={onExit}>العودة</Button></Card>;

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const p = progress(s, now);
  const finished = !!s.endedAt || s.status === "skipped";
  const cur = finished ? null : s.current ? s.snapshot.steps.find((x) => x.id === s.current) ?? currentStep(s) : currentStep(s);
  const curExec = cur ? s.steps.find((e) => e.stepId === cur.id) : undefined;
  const avail = availableSteps(s);
  const order = s.snapshot.steps;
  const i = cur ? order.findIndex((x) => x.id === cur.id) : -1;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onExit}><Icon name="chevron-start" className="size-4" />خروج</Button>
        <span className="text-[11px] text-muted">{finished ? "" : "الجلسة محفوظة؛ يمكنك العودة إليها في أي وقت"}</span>
        <span className="ms-auto"><SessionBadge status={s.status} /></span>
      </div>

      <div className="text-center">
        <h2 className="text-xl font-semibold">{s.snapshot.name}</h2>
        {s.snapshot.variant && <p className="text-xs text-muted">{s.snapshot.variant}</p>}
        <p className="mt-2 font-mono text-3xl tabular-nums" aria-label="الوقت المنقضي">{fmtClock(elapsedMs(s, now))}</p>
        <p className="text-xs text-muted">
          {p.done + p.partial + p.skipped} من {p.total} · بقيت {p.remaining} · المخطط {fmtMin(p.plannedMin)}
          {s.entryId ? " · يُسجَّل في تتبع الوقت" : ""}
        </p>
        <Progress value={p.total ? ((p.done + p.partial + p.skipped) / p.total) * 100 : 0} className="mx-auto mt-3 max-w-sm" />
      </div>
      {error && <p role="alert" className="rounded-xl bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      {finished ? (
        <SessionSummary session={s} habits={data.habits} idx={idx} />
      ) : cur ? (
        <Card className="space-y-4">
          <div className="flex items-start gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent"><StepGlyph kind={cur.kind} icon={cur.icon} className="size-5" /></span>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] text-muted">الخطوة {i + 1} · {STEP_KIND_LABEL[cur.kind ?? "activity"]}{cur.optional ? " · اختيارية" : ""}{cur.group ? ` · ${cur.group}` : ""}</p>
              <h3 className="text-lg font-semibold">{cur.title}</h3>
              {cur.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{cur.notes}</p>}
              {cur.criterion && <p className="mt-1 text-xs"><span className="text-muted">معيار الإكمال: </span>{cur.criterion}</p>}
            </div>
            <div className="text-end">
              <p className="font-mono text-sm tabular-nums" aria-label="وقت الخطوة">{fmtClock(curExec ? stepMs(curExec, s, now) : 0)}</p>
              <p className="text-[11px] text-muted">{cur.minutes ? `المخطط ${fmtMin(cur.minutes)}` : "بلا مدة"}</p>
            </div>
          </div>
          {curExec && cur.minutes > 0 && stepMs(curExec, s, now) > cur.minutes * 60000 && curExec.status !== "done" && (
            <p aria-live="polite" className="rounded-xl bg-surface-2 px-3 py-2 text-xs text-muted">انتهت المدة المخططة لهذه الخطوة. أكملها حين تنتهي فعلاً، أو انتقل لغيرها — الوقت وحده لا يعني الإكمال.</p>
          )}
          {curExec && (curExec.status === "done" || curExec.status === "partial" || curExec.status === "skipped") ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm">سُجّلت: {STEP_STATUS_LABEL[curExec.status]}{curExec.value ? ` · ${curExec.value}` : ""}</span>
              <Button size="sm" variant="ghost" onClick={() => setUndo({ step: cur, exec: curExec })}><Icon name="undo" className="size-3.5" />تراجع</Button>
              {avail[0] && <Button size="sm" onClick={() => act(() => service.goTo(s.id, avail[0]!))}>المتابعة</Button>}
            </div>
          ) : (
            <StepActions key={cur.id} session={s} step={cur} habits={data.habits} idx={idx} now={now} onDo={(input) => act(() => service.completeStep(s.id, cur.id, input))} onSkip={() => act(() => service.skipStep(s.id, cur.id))} />
          )}
          <div className="flex flex-wrap items-center gap-2 border-t border-line/60 pt-3">
            <Button size="sm" variant="ghost" disabled={i <= 0} onClick={() => act(() => service.goTo(s.id, order[i - 1]!.id))}><Icon name="chevron-start" className="size-4" />السابقة</Button>
            {s.snapshot.flow === "sequential"
              ? order[i + 1] && <span className="text-xs text-muted">التالي: {order[i + 1]!.title}</span>
              : avail.filter((id) => id !== cur.id).length > 0 && (
                <span className="flex flex-wrap items-center gap-1 text-xs text-muted">أو اختر:
                  {avail.filter((id) => id !== cur.id).slice(0, 6).map((id) => <button key={id} type="button" onClick={() => act(() => service.goTo(s.id, id))} className="rounded-full border border-line px-2 py-0.5 text-ink hover:border-accent">{order.find((x) => x.id === id)?.title}</button>)}
                </span>
              )}
          </div>
        </Card>
      ) : (
        <Card className="text-center">
          <p className="mb-3 text-sm">لا خطوات متبقية.</p>
          <Button onClick={() => act(() => service.finish(s.id))}><Icon name="check" className="size-4" />إنهاء الجلسة وعرض الملخص</Button>
        </Card>
      )}

      {!finished && (
        <div className="flex flex-wrap justify-center gap-2">
          {s.status === "paused"
            ? <Button variant="subtle" onClick={() => act(() => service.resume(s.id))}><Icon name="play" className="size-4" />استئناف</Button>
            : <Button variant="subtle" onClick={() => act(() => service.pause(s.id))}><Icon name="pause" className="size-4" />إيقاف مؤقت</Button>}
          <Button variant="ghost" onClick={() => (p.remaining > 0 ? setConfirmEnd(true) : act(() => service.finish(s.id)))}><Icon name="flag" className="size-4" />إنهاء الجلسة</Button>
        </div>
      )}

      {!finished && (
        <Card>
          <ol className="space-y-1" aria-label="خطوات الجلسة">
            {order.map((st, j) => {
              const e = s.steps.find((x) => x.stepId === st.id);
              const status = e?.status ?? "pending";
              const canGo = st.id !== cur?.id && (avail.includes(st.id) || status === "done" || status === "partial" || status === "skipped");
              return (
                <li key={st.id}>
                  <button type="button" disabled={!canGo} onClick={() => act(() => service.goTo(s.id, st.id))} className={cn("flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-start text-sm", canGo && "hover:bg-surface-2", st.id === cur?.id && "bg-surface-2")}>
                    <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px] font-semibold", STEP_TONE[st.id === cur?.id && status === "pending" ? "active" : status])}>
                      {status === "done" ? <Icon name="check" className="size-3.5" /> : j + 1}
                    </span>
                    <span className={cn("flex-1", status === "skipped" && "text-faint line-through")}>{st.title}{st.optional && <span className="ms-1 text-[10px] text-faint">اختيارية</span>}</span>
                    <span className="text-[11px] text-muted">{status !== "pending" && status !== "active" ? STEP_STATUS_LABEL[status] : st.minutes ? fmtMin(st.minutes) : ""}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </Card>
      )}

      {undo && <UndoDialog session={s} step={undo.step} exec={undo.exec} habits={data.habits} onClose={() => setUndo(null)} onError={setError} />}
      {confirmEnd && (
        <Dialog open onClose={() => setConfirmEnd(false)} title="إنهاء الجلسة الآن؟" footer={<><Button variant="ghost" onClick={() => setConfirmEnd(false)}>متابعة الروتين</Button><Button onClick={() => { setConfirmEnd(false); void act(() => service.finish(s.id)); }}>إنهاء</Button></>}>
          <p className="text-sm">بقيت {p.remaining} {p.remaining === 1 ? "خطوة" : "خطوات"}. ستُحفظ الجلسة «منتهية مبكراً» بما أنجزته فيها، دون أي حكم عليك.</p>
        </Dialog>
      )}
    </div>
  );
}


/** The buttons for the current step, by what it points to. */
function StepActions({ session, step, habits, idx, now, onDo, onSkip }: { session: FullSession; step: StepSnapshot; habits: Habit[]; idx: LogIndex; now: Date; onDo: (input: CompleteInput) => void; onSkip: () => void }) {
  const kernel = useKernel();
  const habit = step.ref?.type === "habit" ? habits.find((h) => h.id === step.ref!.id) : undefined;
  const task = useLiveQuery(async () => (step.ref?.type === "task" ? kernel.runTool<{ title: string; status: string } | null>("planning_get_task", { taskId: step.ref.id }).catch(() => null) : null), [kernel, step.ref?.id]);
  const item = useLiveQuery(async () => (step.ref && step.ref.type !== "habit" && step.ref.type !== "task" ? kernel.entities.resolve(step.ref) : undefined), [kernel, step.ref?.id]);
  const exec = session.steps.find((e) => e.stepId === step.id);
  const [value, setValue] = useState<string>(() => (habit?.measure === "duration" && exec ? String(Math.max(1, Math.round(stepMs(exec, session, now) / 60000))) : ""));
  const [taskDone, setTaskDone] = useState(false);
  const skip = step.skippable !== false && <Button variant="ghost" onClick={onSkip}><Icon name="skip" className="size-4" />تخطٍّ</Button>;

  if (step.ref?.type === "habit") {
    if (!habit) return <div className="space-y-2"><p className="text-xs text-muted">العادة المرتبطة لم تعد موجودة؛ تُسجَّل الخطوة وحدها.</p><div className="flex flex-wrap gap-2"><Button onClick={() => onDo({ habit: "none" })}><Icon name="check" className="size-4" />تمّ</Button>{skip}</div></div>;
    const log = logOf(idx, habit.id, session.date);
    const target = targetOn(habit, session.date);
    const state = outcome(log, target);
    const v = Number(value);
    return (
      <div className="space-y-3">
        <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs">
          عادة «{habit.name}» · المعيار: {criterionLabel(habit, target)}
          {log && <span className="block text-muted">مسجلة اليوم: {state ? LOG_STATUS_LABEL[state] : "—"}{habit.measure !== "binary" && log.value ? ` · ${log.value} ${habit.unit}` : ""}{log.via === "routine" ? " (من الروتين)" : ""}</span>}
        </p>
        {habit.measure !== "binary" && (
          <label className="flex items-center gap-2 text-sm">
            {habit.measure === "duration" ? "الدقائق المنجزة الآن" : `المنجز الآن (${habit.unit || "قيمة"})`}
            <Input type="number" min={0} value={value} onChange={(e) => setValue(e.target.value)} className="h-9 w-24" aria-label="القيمة المنجزة" />
          </label>
        )}
        <div className="flex flex-wrap gap-2">
          {habit.measure === "binary" ? (
            <>
              <Button onClick={() => onDo({ habit: "new" })}><Icon name="check" className="size-4" />{state === "done" ? "تمّ (الممارسة مسجلة، لن تتكرر)" : "تمّ"}</Button>
              {state !== "done" && <Button variant="subtle" onClick={() => onDo({ habit: "new", status: "partial" })}>جزئياً</Button>}
            </>
          ) : (
            <>
              <Button disabled={!(v > 0)} onClick={() => onDo({ habit: "new", value: v, status: (log?.value ?? 0) + v >= target ? "done" : "partial" })}><Icon name="check" className="size-4" />سجّل وأكمل الخطوة</Button>
            </>
          )}
          {log && state && <Button variant="subtle" onClick={() => onDo({ habit: "existing", status: state === "done" ? "done" : "partial" })}>استخدم الممارسة المسجلة</Button>}
          {skip}
        </div>
        <button type="button" className="text-[11px] text-muted underline-offset-2 hover:underline" onClick={() => onDo({ habit: "none", status: "done" })}>أكمل الخطوة دون تسجيل ممارسة للعادة</button>
      </div>
    );
  }
  if (step.ref?.type === "task") {
    return (
      <div className="space-y-3">
        {task === null ? <p className="text-xs text-muted">المهمة المرتبطة لم تعد موجودة.</p> : task && (
          <p className="rounded-xl bg-surface-2 px-3 py-2 text-xs">مهمة «{task.title}» · {task.status === "done" ? "منجزة" : "مفتوحة"}</p>
        )}
        {task && task.status !== "done" && <CheckboxField checked={taskDone} onChange={setTaskDone} label="أنجزت المهمة الأصلية بالكامل" />}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => onDo({ taskDone })}><Icon name="check" className="size-4" />تمّ</Button>
          <Button variant="subtle" onClick={() => onDo({ status: "partial" })}>عملت عليها جزئياً</Button>
          {skip}
        </div>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {item && <p className="text-xs text-muted">مرتبطة بـ <AppLink to={item.path} className="text-accent">{item.title}</AppLink>. إكمال الخطوة لا يغيّر حالته.</p>}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => onDo({})}><Icon name="check" className="size-4" />تمّ</Button>
        <Button variant="subtle" onClick={() => onDo({ status: "partial" })}>جزئياً</Button>
        {skip}
      </div>
    </div>
  );
}

/** Undoing a step: says what happens to the habit practice and the task, and asks. */
export function UndoDialog({ session, step, exec, habits, onClose, onError }: { session: FullSession; step: StepSnapshot; exec: StepExecution; habits: Habit[]; onClose: () => void; onError: (m: string) => void }) {
  const service = useRoutineService();
  const habit = exec.habit ? habits.find((h) => h.id === exec.habit!.habitId) : undefined;
  const canRevert = !!exec.habit && (exec.habit.created || !!exec.habit.added);
  const [revertHabit, setRevertHabit] = useState(canRevert);
  const [reopenTask, setReopenTask] = useState(false);
  return (
    <Dialog open onClose={onClose} title={`تراجع عن «${step.title}»`} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { try { await service.undoStep(session.id, step.id, { revertHabit, reopenTask }); onClose(); } catch (e) { onError(e instanceof Error ? e.message : String(e)); onClose(); } }}>تراجع</Button></>}>
      <div className="space-y-3 text-sm">
        <p>تعود الخطوة إلى «لم تبدأ» في هذه الجلسة.</p>
        {exec.habit && (canRevert ? (
          <CheckboxField checked={revertHabit} onChange={setRevertHabit} label={exec.habit.added ? `اطرح ${exec.habit.added} مما سجلته هذه الخطوة في عادة «${habit?.name ?? "العادة"}»` : `احذف ممارسة «${habit?.name ?? "العادة"}» التي سجلتها هذه الخطوة`} />
        ) : <p className="text-xs text-muted">ممارسة «{habit?.name ?? "العادة"}» سُجّلت من مكان آخر، وستبقى كما هي.</p>)}
        {exec.task?.changed && <CheckboxField checked={reopenTask} onChange={setReopenTask} label="أعد فتح المهمة الأصلية أيضاً" />}
        {exec.task && !exec.task.changed && <p className="text-xs text-muted">المهمة كانت منجزة قبل هذه الخطوة، ولن تتغير.</p>}
      </div>
    </Dialog>
  );
}

/** What a session really was: steps, time, habits and tasks — also used in the history to correct it. */
export function SessionSummary({ session: s, habits, idx }: { session: FullSession; habits: Habit[]; idx: LogIndex }) {
  const service = useRoutineService();
  const [error, setError] = useState("");
  const [undo, setUndo] = useState<{ step: StepSnapshot; exec: StepExecution } | null>(null);
  const p = progress(s);
  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  const habitName = (id: string) => habits.find((h) => h.id === id)?.name ?? "عادة";
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <SessionBadge status={s.status} />
        {s.status === "completed" && <span className="text-sm">أنجزت كل الخطوات المطلوبة.</span>}
        {s.status === "skipped" && <span className="text-sm text-muted">لم تُنفَّذ هذه المرة — اختيار، لا فشل.</span>}
      </div>
      {s.status !== "skipped" && (
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          {[["مكتملة", p.done], ["جزئية", p.partial], ["متخطاة", p.skipped], ["متبقية", p.remaining]].map(([l, v]) => (
            <div key={l as string} className="rounded-xl bg-surface-2 py-2"><p className="text-lg font-semibold tabular-nums">{v}</p><p className="text-[11px] text-muted">{l}</p></div>
          ))}
        </div>
      )}
      {s.startedAt && (
        <p className="text-sm">
          المدة: <span className="font-semibold">{fmtMin(p.actualMin)}</span> فعلياً مقابل {fmtMin(p.plannedMin)} مخططة
          {p.breakMin > 0 ? ` · منها ${fmtMin(p.breakMin)} استراحة` : ""}
          {s.entryId ? " · مسجلة في تتبع الوقت" : ""}
        </p>
      )}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <ol className="divide-y divide-line/60">
        {s.snapshot.steps.map((st) => {
          const e = s.steps.find((x) => x.stepId === st.id);
          const status = e?.status ?? "pending";
          const resolved = status === "done" || status === "partial" || status === "skipped";
          const habitLog = st.ref?.type === "habit" ? logOf(idx, st.ref.id, s.date) : undefined;
          return (
            <li key={st.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <span className={cn("grid size-6 shrink-0 place-items-center rounded-full text-[11px]", STEP_TONE[status === "active" ? "pending" : status])}>{status === "done" ? <Icon name="check" className="size-3.5" /> : status === "skipped" ? "–" : ""}</span>
              <span className="min-w-0 flex-1">
                {st.title}
                <span className="ms-1 text-[11px] text-muted">{STEP_STATUS_LABEL[status === "active" ? "pending" : status]}{e && e.activeMs > 30000 ? ` · ${fmtMin(Math.round(e.activeMs / 60000))}` : ""}</span>
                {e?.habit && <span className="block text-[11px] text-accent">{e.habit.created || e.habit.added ? `سُجّلت ممارسة «${habitName(e.habit.habitId)}»${e.habit.added ? ` (+${e.habit.added})` : ""}` : `استُخدمت ممارسة «${habitName(e.habit.habitId)}» المسجلة`}</span>}
                {e?.task?.changed && <span className="block text-[11px] text-accent">أُنجزت المهمة الأصلية</span>}
              </span>
              {resolved && <Button size="sm" variant="ghost" onClick={() => setUndo({ step: st, exec: e! })}><Icon name="undo" className="size-3.5" />تراجع</Button>}
              {!resolved && s.endedAt && (st.ref?.type !== "habit"
                ? <Button size="sm" variant="ghost" onClick={() => act(() => service.completeStep(s.id, st.id, {}))}>تمّت</Button>
                : habitLog ? <Button size="sm" variant="ghost" onClick={() => act(() => service.completeStep(s.id, st.id, { habit: "existing" }))}>تمّت (بالممارسة المسجلة)</Button>
                : <AppLink to={`/habits?id=${st.ref.id}`} className="text-[11px] text-accent">سجّل الممارسة من صفحة العادة</AppLink>)}
            </li>
          );
        })}
      </ol>
      {s.status !== "skipped" && (
        <div>
          <p className="mb-1 text-xs font-semibold text-muted">ملاحظة على الجلسة (اختيارية)</p>
          <AutoSaveTextarea rows={2} value={s.note} onSave={(v) => service.saveNote(s.id, v)} placeholder="ما الذي ساعدك؟ ما الذي تريد تغييره؟" aria-label="ملاحظة الجلسة" />
        </div>
      )}
      {s.startedAt && s.endedAt && !s.entryId && (
        <Button size="sm" variant="subtle" onClick={() => act(() => service.logTime(s.id))}><Icon name="clock" className="size-3.5" />أضف مدة الجلسة إلى تتبع الوقت</Button>
      )}
      {undo && <UndoDialog session={s} step={undo.step} exec={undo.exec} habits={habits} onClose={() => setUndo(null)} onError={setError} />}
    </Card>
  );
}
