import { formatDay } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, Checkbox, cn, EntityPicker, Icon, IconBubble, Input, Progress, Tabs } from "@life-os/ui";
import { useState, type FormEvent, type ReactNode } from "react";
import { CompleteDialog, GoalDialog, MoveDialog, ProjectDialog } from "./dialogs";
import { ancestors, childLevel, daysLeftText, krProgress, signals } from "./engine";
import { useGoalLinks, useGoalsService, type GoalsData, type ProjectView } from "./hooks";
import { currentPeriod, resolvePeriod } from "./periods";
import { GOAL_ENTITY, GOAL_STATUS_LABEL, KINDS, LEVEL_LABEL, MEASURE_LABEL, METHODS, PRIORITY_LABEL, PROJECT_ENTITY, PROJECT_STATUS_LABEL, type Goal, type Project } from "./types";
import { AreaTag, GoalProgress, PriorityBadge, SectionTitle, SignalBadges, StatusBadge } from "./ui";

type Tab = "overview" | "children" | "execution" | "details" | "history";
const VISION_TYPES = ["vision", "core-value", "life-role"];

export function GoalDetail({ goalId, data, onBack, onOpen, initialTab }: { goalId: string; data: GoalsData; onBack: () => void; onOpen: (id: string) => void; initialTab?: string | null }) {
  const service = useGoalsService();
  const kernel = useKernel();
  const links = useGoalLinks(goalId);
  const goal = data.goals.find((g) => g.id === goalId);
  const deleted = useLiveQuery(async () => (goal ? null : (await service.deletedGoals()).find((g) => g.id === goalId) ?? null), [goal, goalId, service]);
  const [tab, setTab] = useState<Tab>(initialTab === "execution" ? "execution" : "overview");
  const [dialog, setDialog] = useState<"edit" | "child" | "move" | "complete" | "link-vision" | "link-work" | null>(null);
  const [notice, setNotice] = useState("");

  if (!goal) {
    return (
      <Card>
        <p className="mb-3 text-sm">{deleted ? `الهدف «${deleted.title}» محذوف.` : "الهدف غير موجود."}</p>
        <div className="flex gap-2">
          {deleted && <Button size="sm" onClick={() => service.restoreGoal(deleted.id)}><Icon name="restore" className="size-4" />استعادة</Button>}
          <Button size="sm" variant="ghost" onClick={onBack}>العودة إلى الأهداف</Button>
        </div>
      </Card>
    );
  }

  const { engine, seasons } = data;
  const result = engine.progress(goal);
  const sig = signals(goal);
  const path = ancestors(data.goals, goal.id).reverse();
  const kids = engine.children(goal.id);
  const period = resolvePeriod(goal.periodId, seasons);
  const kind = KINDS.find((k) => k.value === goal.kind);
  const hasDetails = !!(goal.resources.length || goal.obstacles.length || goal.attachments.length || goal.notes || goal.smart && Object.values(goal.smart).some(Boolean) || goal.outcome || goal.successCriteria || goal.tags.length);
  const tabs: { value: Tab; label: string; count?: number }[] = [
    { value: "overview", label: "نظرة عامة" },
    { value: "children", label: "الأهداف الفرعية", count: kids.length },
    { value: "execution", label: "التنفيذ", count: links ? links.projects.length + links.tasks.length + links.habits.length : undefined },
    ...(hasDetails ? [{ value: "details" as Tab, label: "التفاصيل" }] : []),
    { value: "history", label: "السجل" },
  ];
  const act = async (fn: () => Promise<unknown>, msg?: string) => {
    try {
      await fn();
      if (msg) setNotice(msg);
    } catch (e) {
      setNotice(e instanceof Error ? e.message : String(e));
    }
  };
  const focusPeriod = goal.periodId ?? currentPeriod("month");

  return (
    <div className="space-y-4">
      {/* path: vision → ancestors → this goal */}
      <nav aria-label="مسار الهدف" className="flex flex-wrap items-center gap-1 text-xs text-muted">
        <button type="button" onClick={onBack} className="hover:text-accent">الأهداف</button>
        {links?.serves.filter((s) => VISION_TYPES.includes(s.info.type)).slice(0, 2).map((s) => (
          <span key={s.linkId} className="flex items-center gap-1"><Icon name="chevron-end" className="size-3" /><AppLink to={s.info.path} className="hover:text-accent"><Icon name={s.info.icon} className="me-0.5 inline size-3" />{s.info.title}</AppLink></span>
        ))}
        {path.map((a) => (
          <span key={a.id} className="flex items-center gap-1"><Icon name="chevron-end" className="size-3" /><button type="button" className="hover:text-accent" onClick={() => onOpen(a.id)}>{a.title}</button></span>
        ))}
        <span className="flex items-center gap-1 text-ink"><Icon name="chevron-end" className="size-3" />{goal.title}</span>
      </nav>

      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <IconBubble icon="goals" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <StatusBadge status={goal.status} />
              <PriorityBadge priority={goal.priority} />
              <Badge>{LEVEL_LABEL[goal.level]}</Badge>
              <AreaTag areaId={goal.areaId} />
              {goal.archivedAt && <Badge><Icon name="archive" className="size-3" />مؤرشف</Badge>}
              <SignalBadges s={sig} />
            </div>
            <h1 className="mt-2 font-display text-xl font-semibold leading-snug md:text-2xl">{goal.title}</h1>
            {goal.description && <p className="mt-1 text-sm text-muted">{goal.description}</p>}
            <p className="mt-1.5 text-xs text-muted">
              {[period && `الفترة: ${period.label}`, goal.startDate && `من ${formatDay(goal.startDate, { year: true })}`, goal.dueDate && `حتى ${formatDay(goal.dueDate, { year: true })}`, goal.status !== "done" && goal.dueDate && daysLeftText(sig.daysLeft)].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-surface-2 p-4">
          <GoalProgress result={result} big />
          <p className="mt-2 text-[11px] text-muted"><Icon name="gauge" className="me-1 inline size-3" />{MEASURE_LABEL[goal.measure]}: {result.explanation}</p>
          {goal.status === "done" && goal.completion && (
            <p className="mt-2 text-xs"><Icon name="check" className="me-1 inline size-3 text-accent" />اكتمل في {formatDay(goal.completion.at, { year: true })}{goal.completion.result ? ` — ${goal.completion.result}` : ""}</p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant="subtle" onClick={() => setDialog("edit")}><Icon name="edit" className="size-3.5" />تعديل</Button>
          {(goal.status === "idea" || goal.status === "planned" || goal.status === "paused") && <Button size="sm" variant="subtle" onClick={() => act(() => service.setStatus(goal.id, "active"))}><Icon name="zap" className="size-3.5" />{goal.status === "paused" ? "استئناف" : "بدء التنفيذ"}</Button>}
          {goal.status !== "done" && goal.status !== "cancelled" && <Button size="sm" variant="subtle" onClick={() => setDialog("complete")}><Icon name="check" className="size-3.5" />إكمال</Button>}
          {goal.status === "active" && <Button size="sm" variant="ghost" onClick={() => act(() => service.setStatus(goal.id, "paused"))}>إيقاف مؤقت</Button>}
          {(goal.status === "done" || goal.status === "cancelled") && <Button size="sm" variant="subtle" onClick={() => act(() => service.setStatus(goal.id, "active"), "أُعيد فتح الهدف؛ سجل الإكمال السابق محفوظ.")}><Icon name="restore" className="size-3.5" />إعادة فتح</Button>}
          <Button size="sm" variant="ghost" onClick={() => act(() => service.togglePin(goal.id))}><Icon name="star" className={cn("size-3.5", goal.focus && "fill-warn text-warn")} />{goal.focus ? "مثبّت في اللوحة" : "تثبيت في اللوحة"}</Button>
          <Button size="sm" variant="ghost" onClick={() => act(() => service.addFocus(focusPeriod, goal.id), `أُضيف إلى تركيز ${resolvePeriod(focusPeriod, seasons)?.label ?? ""}`)}><Icon name="compass" className="size-3.5" />إلى التركيز</Button>
          <Button size="sm" variant="ghost" onClick={() => setDialog("child")}><Icon name="plus" className="size-3.5" />هدف فرعي</Button>
          <Button size="sm" variant="ghost" onClick={() => setDialog("move")}><Icon name="share" className="size-3.5" />نقل</Button>
          <MoreActions goal={goal} onCopied={(id) => { onOpen(id); setNotice("أُنشئت نسخة جديدة بتقدم من الصفر."); }} onDeleted={onBack} act={act} />
        </div>
        {notice && <p role="status" className="mt-3 rounded-xl bg-accent/10 px-3 py-2 text-xs">{notice}</p>}
      </Card>

      <div className="overflow-x-auto pb-1"><Tabs value={tab} onChange={setTab} items={tabs} /></div>

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
          <Card>
            <SectionTitle title="تحديث التقدم" hint={result.auto ? "يُحسب تلقائياً من البيانات؛ حدّث المصدر لا النسبة." : undefined} />
            <ProgressEditor goal={goal} parts={result.parts} />
          </Card>
          <div className="space-y-4">
            {goal.why && <Card><SectionTitle title="لماذا هذا الهدف؟" /><p className="text-sm leading-relaxed">{goal.why}</p></Card>}
            <Card>
              <SectionTitle title="يخدم" hint="الرؤية والقيم والأدوار التي يخدمها هذا الهدف" action={<Button size="sm" variant="ghost" onClick={() => setDialog("link-vision")}><Icon name="link" className="size-3.5" />ربط</Button>} />
              <LinkChips items={links?.serves ?? []} empty="اربطه برؤية أو قيمة أو دور ليظهر المسار كاملاً." />
            </Card>
            <Card>
              <SectionTitle title="معلومات" />
              <dl className="grid grid-cols-2 gap-y-2 text-xs">
                <Info label="النوع" value={kind?.label} />
                <Info label="طريقة التخطيط" value={METHODS.find((m) => m.value === goal.method)?.label} />
                <Info label="الأولوية" value={PRIORITY_LABEL[goal.priority]} />
                <Info label="الوزن" value={goal.parentId ? String(goal.weight) : undefined} />
                <Info label="آخر تحديث للتقدم" value={goal.lastProgressAt ? formatDay(goal.lastProgressAt.slice(0, 10), { year: true }) : "لم يُحدَّث بعد"} />
              </dl>
            </Card>
          </div>
        </div>
      )}

      {tab === "children" && (
        <Card>
          <SectionTitle title="الأهداف الفرعية" hint={goal.measure === "children" ? "تقدّم هذا الهدف = متوسط موزون لتقدم فروعه." : "تقدّم الفروع لا يدخل في نسبة هذا الهدف لأن طريقة قياسه مختلفة."} action={<Button size="sm" onClick={() => setDialog("child")}><Icon name="plus" className="size-3.5" />هدف فرعي</Button>} />
          {kids.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-4 text-center text-xs text-muted">قسّم هذا الهدف إلى أهداف أصغر (سنوي ← شهري ← أسبوعي) أو أبقه مستقلاً.</p>
          ) : (
            <ul className="divide-y divide-line/60">
              {kids.map((k) => (
                <li key={k.id}>
                  <button type="button" onClick={() => onOpen(k.id)} className={cn("grid w-full grid-cols-[1fr_auto] items-center gap-3 py-2.5 text-start hover:text-accent sm:grid-cols-[1fr_160px_auto]", (k.status === "cancelled" || k.archivedAt) && "opacity-55")}>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{k.title}</span>
                      <span className="text-[11px] text-muted">{LEVEL_LABEL[k.level]} · الوزن {k.weight}{k.status === "cancelled" ? " · لا يُحتسب" : ""}</span>
                    </span>
                    <GoalProgress result={engine.progress(k)} className="hidden sm:flex" />
                    <StatusBadge status={k.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "execution" && <Execution goal={goal} links={links} onLink={() => setDialog("link-work")} />}

      {tab === "details" && <Details goal={goal} />}

      {tab === "history" && <History goal={goal} data={data} />}

      {dialog === "edit" && <GoalDialog goal={goal} goals={data.goals} seasons={seasons} onClose={() => setDialog(null)} />}
      {dialog === "child" && <GoalDialog defaults={{ parentId: goal.id, areaId: goal.areaId, level: childLevel(goal) }} goals={data.goals} seasons={seasons} onClose={() => setDialog(null)} />}
      {dialog === "move" && <MoveDialog goal={goal} goals={data.goals} seasons={seasons} onClose={() => setDialog(null)} />}
      {dialog === "complete" && <CompleteDialog goal={goal} onClose={() => setDialog(null)} />}
      {dialog === "link-vision" && (
        <EntityPicker
          title="ربط برؤية أو قيمة أو دور"
          onClose={() => setDialog(null)}
          search={(q) => kernel.entities.search(q, 40).then((r) => r.filter((x) => VISION_TYPES.includes(x.type)))}
          onPick={(item) => kernel.links.link({ type: GOAL_ENTITY, id: goal.id }, { type: item.type, id: item.id }, "serves")}
        />
      )}
      {dialog === "link-work" && (
        <EntityPicker
          title="ربط مهمة أو عادة أو عنصر بالهدف"
          onClose={() => setDialog(null)}
          search={(q) => kernel.entities.search(q, 40).then((r) => r.filter((x) => ![GOAL_ENTITY, PROJECT_ENTITY, ...VISION_TYPES].includes(x.type)))}
          onPick={(item) => kernel.links.link({ type: item.type, id: item.id }, { type: GOAL_ENTITY, id: goal.id }, "serves")}
        />
      )}
    </div>
  );
}

function Info({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

function MoreActions({ goal, onCopied, onDeleted, act }: { goal: Goal; onCopied: (id: string) => void; onDeleted: () => void; act: (fn: () => Promise<unknown>, msg?: string) => Promise<void> }) {
  const service = useGoalsService();
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  return (
    <div className="relative">
      <Button size="sm" variant="ghost" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="more" className="size-3.5" />المزيد</Button>
      {open && (
        <div className="glass absolute end-0 z-20 mt-1 w-52 rounded-2xl border border-line p-1.5 text-sm shadow-xl">
          <MenuItem icon="layers" onClick={() => act(async () => onCopied((await service.copyGoal(goal.id)).id))}>نسخ الهدف</MenuItem>
          {goal.status !== "cancelled" && goal.status !== "done" && <MenuItem icon="close" onClick={() => act(() => service.setStatus(goal.id, "cancelled"), "أُلغي الهدف؛ لم يعد يُحتسب في تقدم الهدف الرئيسي.")}>إلغاء الهدف</MenuItem>}
          <MenuItem icon="history" onClick={() => act(() => service.setNeedsReview(goal.id, !goal.needsReview))}>{goal.needsReview ? "تمت مراجعته" : "يحتاج مراجعة"}</MenuItem>
          <MenuItem icon="archive" onClick={() => act(() => service.archive(goal.id, !goal.archivedAt), goal.archivedAt ? "أُعيد من الأرشيف." : "أُرشف الهدف — يمكنك استعادته من الأرشيف.")}>{goal.archivedAt ? "إلغاء الأرشفة" : "أرشفة"}</MenuItem>
          {confirm ? (
            <div className="rounded-xl bg-danger/10 p-2 text-xs">
              <p className="mb-2">يُحذف هذا الهدف فقط؛ أهدافه الفرعية تبقى. يمكن استعادته لاحقاً.</p>
              <Button size="sm" variant="danger" onClick={() => act(async () => { await service.removeGoal(goal.id); onDeleted(); })}>تأكيد الحذف</Button>
            </div>
          ) : (
            <MenuItem icon="trash" danger onClick={() => setConfirm(true)} keepOpen>حذف…</MenuItem>
          )}
        </div>
      )}
    </div>
  );
  function MenuItem({ icon, children, onClick, danger, keepOpen }: { icon: string; children: ReactNode; onClick: () => void; danger?: boolean; keepOpen?: boolean }) {
    return (
      <button type="button" className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start hover:bg-surface-2", danger && "text-danger")} onClick={() => { onClick(); if (!keepOpen) setOpen(false); }}>
        <Icon name={icon} className="size-4" />{children}
      </button>
    );
  }
}

/* ------------------------------ progress editor ----------------------------- */
function ProgressEditor({ goal, parts }: { goal: Goal; parts: { label: string; value: number | null; weight: number }[] }) {
  const service = useGoalsService();
  const [manual, setManual] = useState(String(goal.manualProgress ?? ""));
  const [metric, setMetric] = useState(String(goal.metric?.current ?? ""));
  const [error, setError] = useState("");
  const run = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const submit = (e: FormEvent, fn: () => Promise<unknown>) => {
    e.preventDefault();
    void run(fn);
  };

  let body: ReactNode = null;
  switch (goal.measure) {
    case "manual":
      body = (
        <form onSubmit={(e) => submit(e, () => service.setManualProgress(goal.id, Number(manual)))} className="flex items-center gap-2">
          <Input type="number" min={0} max={100} value={manual} onChange={(e) => setManual(e.target.value)} aria-label="النسبة الحالية" className="w-28" />
          <span className="text-sm text-muted">%</span>
          <Button size="sm" type="submit" disabled={manual.trim() === ""}>تسجيل</Button>
        </form>
      );
      break;
    case "binary":
      body = <p className="text-sm text-muted">{goal.status === "done" ? "هذا الهدف مكتمل." : "يكتمل عند تحديده «مكتملاً» من الأعلى."}</p>;
      break;
    case "numeric":
    case "duration":
    case "count": {
      const m = goal.metric;
      body = m ? (
        <form onSubmit={(e) => submit(e, () => service.setMetricValue(goal.id, Number(metric)))} className="space-y-2">
          <p className="text-xs text-muted">{m.direction === "range" ? `النطاق المطلوب: ${m.min} – ${m.max}` : `البداية ${m.start} ← المستهدف ${m.target}`} {m.unit}</p>
          <div className="flex items-center gap-2">
            <Input type="number" value={metric} onChange={(e) => setMetric(e.target.value)} aria-label="القيمة الحالية" className="w-32" />
            <span className="text-sm text-muted">{m.unit}</span>
            <Button size="sm" type="submit" disabled={metric.trim() === ""}>تسجيل</Button>
          </div>
        </form>
      ) : <p className="text-sm text-muted">حدّد القيم من «تعديل».</p>;
      break;
    }
    case "keyResults":
      body = goal.keyResults.length ? (
        <div className="grid gap-2 sm:grid-cols-2">
          {goal.keyResults.map((k) => {
            const step = k.target >= k.start ? 1 : -1;
            const v = krProgress(k);
            return (
              <div key={k.id} className={cn("rounded-xl bg-surface-2 p-3", k.weight === 0 && "opacity-60")}>
                <p className="flex justify-between gap-2 text-[11px] text-muted"><span className="truncate">{k.title}</span><span>وزن {k.weight ?? 1}</span></p>
                <div className="mt-1 flex items-center gap-2">
                  <Button variant="ghost" size="icon" className="size-7 bg-surface" aria-label={`إنقاص ${k.title}`} onClick={() => run(() => service.setKeyResult(goal.id, k.id, k.current - step))}>−</Button>
                  <KrInput value={k.current} label={k.title} onCommit={(n) => run(() => service.setKeyResult(goal.id, k.id, n))} />
                  <span className="text-xs text-muted">/ {k.target.toLocaleString("en")} {k.unit}</span>
                  <Button variant="ghost" size="icon" className="ms-auto size-7 bg-accent text-on-accent hover:bg-accent-strong hover:text-on-accent" aria-label={`زيادة ${k.title}`} onClick={() => run(() => service.setKeyResult(goal.id, k.id, k.current + step))}>+</Button>
                </div>
                {v === null ? <p className="mt-2 text-[11px] text-faint">قيم غير صالحة (البداية = المستهدف)</p> : <Progress value={v} className="mt-2 h-1" />}
              </div>
            );
          })}
        </div>
      ) : <p className="text-sm text-muted">لا نتائج رئيسية بعد — أضفها من «تعديل».</p>;
      break;
    case "milestones":
      body = goal.milestones.length ? (
        <ul className="space-y-1.5">
          {goal.milestones.map((m) => (
            <li key={m.id} className="flex items-center gap-2 text-sm">
              <Checkbox checked={m.done} onChange={() => run(() => service.toggleMilestone(goal.id, m.id))} label={m.title} />
              <span className={cn("flex-1", m.done && "text-muted line-through")}>{m.title}</span>
              <span className="text-[11px] text-faint">{m.dueDate ? formatDay(m.dueDate) : ""} · وزن {m.weight}</span>
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">لا مراحل بعد — أضفها من «تعديل».</p>;
      break;
    default:
      body = null;
  }

  return (
    <div className="space-y-3">
      {body}
      {(goal.measure === "children" || goal.measure === "linked") && parts.length === 0 && (
        <p className="text-sm text-muted">{goal.measure === "children" ? "أضف أهدافاً فرعية ليُحسب التقدم منها." : "اربط مشاريع أو مهام من تبويب «التنفيذ»."}</p>
      )}
      {parts.length > 0 && (goal.measure === "children" || goal.measure === "linked") && (
        <div>
          <p className="mb-1.5 text-[11px] font-semibold text-muted">مكونات الحساب</p>
          <ul className="space-y-1 text-xs">
            {parts.map((p, i) => (
              <li key={i} className="flex items-center justify-between gap-2">
                <span className="truncate">{p.label}</span>
                <span className="shrink-0 text-muted">{p.value === null ? "بلا بيانات" : `${Math.round(p.value)}%`} · وزن {p.weight}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-danger">{error}</p>}
    </div>
  );
}

function KrInput({ value, label, onCommit }: { value: number; label: string; onCommit: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      type="number"
      value={text ?? value}
      aria-label={label}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => { if (text !== null && text.trim() !== "" && Number(text) !== value) onCommit(Number(text)); setText(null); }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="w-20 rounded-lg bg-surface px-2 py-1 text-center text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-accent/30"
    />
  );
}

/* -------------------------------- execution -------------------------------- */
type Links = ReturnType<typeof useGoalLinks>;

function LinkChips({ items, empty }: { items: { linkId: string; info: { icon: string; path: string; title: string; done?: boolean } }[]; empty: string }) {
  const kernel = useKernel();
  if (!items.length) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map(({ linkId, info }) => (
        <li key={linkId} className="flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs">
          <Icon name={info.icon} className="size-3.5 text-muted" />
          <AppLink to={info.path} className={cn("hover:text-accent", info.done && "text-muted line-through")}>{info.title}</AppLink>
          <button type="button" aria-label={`إزالة الربط مع ${info.title}`} className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(linkId)}><Icon name="close" className="size-3" /></button>
        </li>
      ))}
    </ul>
  );
}

function Execution({ goal, links, onLink }: { goal: Goal; links: Links; onLink: () => void }) {
  const kernel = useKernel();
  const [projectDialog, setProjectDialog] = useState<Project | "new" | null>(null);
  const [task, setTask] = useState("");
  if (!links) return null;
  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!task.trim()) return;
    const t = await kernel.runTool<{ id: string }>("planning_create_task", { title: task.trim() });
    await kernel.links.link({ type: "task", id: t.id }, { type: GOAL_ENTITY, id: goal.id }, "serves");
    setTask("");
  };
  const nextStep = links.projects.filter((p) => p.project.status !== "done").flatMap((p) => p.tasks.filter((t) => !t.done).map((t) => ({ t, p: p.project.title })))[0] ?? links.tasks.filter((t) => !t.info.done).map((t) => ({ t: t.info, p: "" }))[0];
  return (
    <div className="space-y-4">
      {nextStep && (
        <div className="rounded-2xl border border-dashed border-accent/40 bg-accent/5 p-3 text-sm">
          <span className="text-muted">الخطوة التالية: </span><b>{nextStep.t.title}</b>{nextStep.p && <span className="text-muted"> · {nextStep.p}</span>}
        </div>
      )}
      <Card>
        <SectionTitle title="المشاريع" hint="المشاريع ومهامها تُقرأ من مصدرها مباشرة" action={<Button size="sm" variant="ghost" onClick={() => setProjectDialog("new")}><Icon name="plus" className="size-3.5" />مشروع</Button>} />
        {links.projects.length === 0 ? <p className="text-xs text-muted">قسّم الهدف إلى مشاريع، والمشاريع إلى مهام صغيرة.</p> : (
          <ul className="divide-y divide-line/60">{links.projects.map((p) => <ProjectRow key={p.project.id} view={p} onEdit={() => setProjectDialog(p.project)} />)}</ul>
        )}
      </Card>
      <Card>
        <SectionTitle title="المهام المرتبطة مباشرة" action={<Button size="sm" variant="ghost" onClick={onLink}><Icon name="link" className="size-3.5" />ربط عنصر</Button>} />
        <ul className="mb-2 space-y-1">
          {links.tasks.map(({ linkId, info }) => (
            <li key={linkId} className="flex items-center gap-2 text-sm">
              <Checkbox checked={!!info.done} onChange={(v) => kernel.runTool("planning_set_done", { taskId: info.id, done: v })} label={info.title} />
              <AppLink to={info.path} className={cn("flex-1 hover:text-accent", info.done && "text-faint line-through")}>{info.title}</AppLink>
              <button type="button" aria-label={`إزالة الربط مع ${info.title}`} className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(linkId)}><Icon name="close" className="size-3.5" /></button>
            </li>
          ))}
        </ul>
        <form onSubmit={addTask}><Input value={task} onChange={(e) => setTask(e.target.value)} placeholder="+ مهمة جديدة لهذا الهدف" className="h-9 border-dashed text-xs" /></form>
      </Card>
      <Card>
        <SectionTitle title="العادات والعناصر الأخرى" hint="العادات تُتابع هنا ولا تتحول إلى نسبة تقدم" />
        <LinkChips items={[...links.habits, ...links.others]} empty="اربط العادات أو الملاحظات أو الكتب التي تخدم هذا الهدف." />
      </Card>
      {projectDialog && <ProjectDialog key={projectDialog === "new" ? "new" : projectDialog.id} project={projectDialog === "new" ? undefined : projectDialog} goalId={goal.id} onClose={() => setProjectDialog(null)} />}
    </div>
  );
}

function ProjectRow({ view, onEdit }: { view: ProjectView; onEdit: () => void }) {
  const kernel = useKernel();
  const [open, setOpen] = useState(view.project.status !== "done");
  const [text, setText] = useState("");
  const { project, tasks, progress } = view;
  const done = tasks.filter((t) => t.done).length;
  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const task = await kernel.runTool<{ id: string }>("planning_create_task", { title: text.trim() });
    await kernel.links.link({ type: "task", id: task.id }, { type: PROJECT_ENTITY, id: project.id }, "belongs");
    setText("");
  };
  return (
    <li className="py-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => setOpen(!open)} className="flex min-w-0 flex-1 items-center gap-3 text-start" aria-expanded={open}>
          <span className={cn("size-2.5 shrink-0 rounded-full", project.status === "done" ? "bg-accent" : project.status === "active" ? "bg-warn" : "bg-line")} />
          <span className="truncate text-sm font-medium">{project.title}</span>
        </button>
        <span className="hidden text-xs text-muted sm:inline">{done} / {tasks.length} مهمة</span>
        {progress === null ? <span className="text-[11px] text-faint">بلا مهام</span> : <Progress value={progress} className="w-20" />}
        <Badge>{PROJECT_STATUS_LABEL[project.status]}</Badge>
        <Button variant="ghost" size="icon" className="size-7" onClick={onEdit} aria-label={`تعديل المشروع ${project.title}`}><Icon name="edit" className="size-3.5" /></Button>
      </div>
      {open && (
        <div className="mt-2 ps-5">
          <ul className="space-y-1">
            {tasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-sm">
                <Checkbox checked={!!t.done} onChange={(v) => kernel.runTool("planning_set_done", { taskId: t.id, done: v })} label={t.title} />
                <span className={cn(t.done && "text-faint line-through")}>{t.title}</span>
              </li>
            ))}
          </ul>
          {project.status !== "done" && (
            <form onSubmit={addTask} className="mt-2"><Input value={text} onChange={(e) => setText(e.target.value)} placeholder="+ مهمة جديدة في هذا المشروع" className="h-9 border-dashed text-xs" /></form>
          )}
        </div>
      )}
    </li>
  );
}

/* --------------------------------- details --------------------------------- */
function Details({ goal }: { goal: Goal }) {
  const service = useGoalsService();
  const smart = goal.smart && Object.values(goal.smart).some(Boolean) ? goal.smart : null;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {(goal.outcome || goal.successCriteria) && (
        <Card>
          <SectionTitle title="النتيجة ومعايير النجاح" />
          {goal.outcome && <p className="mb-2 text-sm"><span className="text-muted">النتيجة المتوقعة: </span>{goal.outcome}</p>}
          {goal.successCriteria && <p className="text-sm"><span className="text-muted">معايير النجاح: </span>{goal.successCriteria}</p>}
        </Card>
      )}
      {smart && (
        <Card>
          <SectionTitle title="SMART" />
          <dl className="space-y-1.5 text-sm">
            {([["محدد", smart.specific], ["قابل للقياس", smart.measurable], ["قابل للتحقيق", smart.achievable], ["ذو صلة", smart.relevant], ["محدد بزمن", smart.timeBound]] as const).filter(([, v]) => v).map(([k, v]) => (
              <div key={k}><dt className="inline text-muted">{k}: </dt><dd className="inline">{v}</dd></div>
            ))}
          </dl>
        </Card>
      )}
      {goal.obstacles.length > 0 && (
        <Card>
          <SectionTitle title="العوائق والحلول" />
          <ul className="space-y-2">
            {goal.obstacles.map((o) => (
              <li key={o.id} className="flex items-start gap-2 text-sm">
                <Checkbox checked={o.resolved} label={`تم حل ${o.text}`} onChange={(v) => service.saveGoal({ id: goal.id, title: goal.title, obstacles: goal.obstacles.map((x) => (x.id === o.id ? { ...x, resolved: v } : x)) })} />
                <span className={cn(o.resolved && "text-muted line-through")}>{o.text}{o.solution && <span className="block text-xs text-muted">الحل: {o.solution}</span>}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {goal.resources.length > 0 && (
        <Card><SectionTitle title="الموارد" /><ul className="list-inside list-disc space-y-1 text-sm">{goal.resources.map((r, i) => <li key={i}>{r}</li>)}</ul></Card>
      )}
      {goal.attachments.length > 0 && (
        <Card>
          <SectionTitle title="المرفقات والروابط" />
          <ul className="space-y-1 text-sm">{goal.attachments.map((a) => <li key={a.id}>{/^https?:\/\//.test(a.url) ? <a href={a.url} target="_blank" rel="noreferrer noopener" className="text-accent hover:underline">{a.title}</a> : <span>{a.title} <span className="text-muted">{a.url}</span></span>}</li>)}</ul>
        </Card>
      )}
      {goal.tags.length > 0 && <Card><SectionTitle title="الوسوم" /><div className="flex flex-wrap gap-1.5">{goal.tags.map((t) => <Badge key={t}>#{t}</Badge>)}</div></Card>}
      {goal.notes && <Card className="lg:col-span-2"><SectionTitle title="ملاحظات" /><p className="whitespace-pre-wrap text-sm leading-relaxed">{goal.notes}</p></Card>}
    </div>
  );
}

/* --------------------------------- history --------------------------------- */
const FIELD_LABEL: Record<string, string> = { status: "الحالة", period: "الفترة", parent: "الهدف الرئيسي", dueDate: "الموعد", measure: "طريقة القياس", reopened: "إعادة فتح", copied: "نسخ" };

function History({ goal, data }: { goal: Goal; data: GoalsData }) {
  const service = useGoalsService();
  const h = useLiveQuery(async () => {
    const [progress, changes, reviews] = await Promise.all([service.progressHistory(goal.id), service.changeHistory(goal.id), service.listReviews()]);
    return { progress, changes, reviews: reviews.filter((r) => r.snapshot.some((s) => s.goalId === goal.id)) };
  }, [service, goal.id, goal.updatedAt]);
  if (!h) return null;
  const label = (field: string, v: string) => {
    if (!v) return "—";
    if (field === "status" || field === "reopened") return GOAL_STATUS_LABEL[v as Goal["status"]] ?? v;
    if (field === "period") return resolvePeriod(v, data.seasons)?.label ?? v;
    if (field === "parent" || field === "copied") return data.goals.find((g) => g.id === v)?.title ?? "هدف محذوف";
    if (field === "measure") return MEASURE_LABEL[v as Goal["measure"]] ?? v;
    return v;
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card>
        <SectionTitle title="سجل التقدم" />
        {h.progress.length === 0 ? <p className="text-xs text-muted">لا تحديثات بعد.</p> : (
          <ol className="space-y-2">
            {h.progress.slice(0, 40).map((p) => (
              <li key={p.id} className="flex items-start justify-between gap-3 text-sm">
                <span><span className="block">{p.detail}</span><span className="text-[11px] text-faint">{formatDay(p.at.slice(0, 10), { year: true })}</span></span>
                <span className="shrink-0 text-xs font-semibold tabular-nums">{p.value === null ? "—" : `${Math.round(p.value)}%`}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
      <div className="space-y-4">
        <Card>
          <SectionTitle title="سجل التغييرات" />
          {h.changes.length === 0 ? <p className="text-xs text-muted">لا تغييرات بعد.</p> : (
            <ol className="space-y-2 text-sm">
              {h.changes.map((c) => (
                <li key={c.id}>
                  <span className="text-muted">{FIELD_LABEL[c.field]}: </span>
                  {c.field === "copied" ? c.note : <>{label(c.field, c.from)} ← {label(c.field, c.to)}</>}
                  {c.note && c.field !== "copied" && <span className="text-muted"> ({c.note})</span>}
                  <span className="block text-[11px] text-faint">{formatDay(c.at.slice(0, 10), { year: true })}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card>
          <SectionTitle title="المراجعات السابقة" />
          {h.reviews.length === 0 ? <p className="text-xs text-muted">لم يدخل هذا الهدف في مراجعة بعد.</p> : (
            <ul className="space-y-2 text-sm">
              {h.reviews.map((r) => {
                const s = r.snapshot.find((x) => x.goalId === goal.id)!;
                const d = r.decisions.find((x) => x.goalId === goal.id);
                return (
                  <li key={r.id}>
                    <b>{r.periodLabel}</b> · {GOAL_STATUS_LABEL[s.status]} · {s.progress === null ? "بلا بيانات" : `${Math.round(s.progress)}%`}
                    {d && <span className="text-muted"> · القرار: {({ continue: "الاستمرار", move: "النقل", rescope: "تعديل النطاق", pause: "إيقاف مؤقت", cancel: "إلغاء" } as const)[d.decision]}</span>}
                    <span className="block text-[11px] text-faint">{formatDay(r.date, { year: true })}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

