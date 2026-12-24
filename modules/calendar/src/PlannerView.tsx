import { addDays, localDate, WEEKDAY_NAMES } from "@life-os/kernel";
import { useKernel, useLiveQuery, useQueryParam } from "@life-os/kernel/react";
import { AutoSaveTextarea, Button, Card, CardHeader, cn, Dialog, Field, Icon, Input, Progress } from "@life-os/ui";
import { useState } from "react";
import { ActivityDialog, newDraft, type ActivityDraft } from "./ActivityDialog";
import { ScopeDialog, useMoveFlow } from "./CalendarView";
import { useCalendarData, useNow, useSettings } from "./hooks";
import { conflictKeys, dayLoad, freeSlots, hm, weekOf } from "./schedule";
import { DRAG_MIME, TimeGrid, type DragPayload, type GridItem } from "./TimeGrid";
import { ApplyTemplateDialog } from "./TemplatesView";
import type { Occurrence } from "./types";
import { categoryIcon, dayFmt, useTone } from "./ui";

type Task = { id: string; title: string; dueDate: string | null; priority: number; status: string };
type GoalBrief = { id: string; title: string; progress: number | null; dueDate: string | null };
type WeekGoals = { focus: GoalBrief[]; weekly: GoalBrief[]; due: GoalBrief[]; pinned: GoalBrief[]; projects: { id: string; title: string; status: string; goal: string | null; areaId: string | null }[]; priorities: string[] };
type Habit = { id: string; name: string; done: boolean };
type Routine = { id: string; name: string; minutes: number; areaId: string | null };

/**
 * The weekly planner: the same calendar data (no second schedule), with a
 * board of what the week could hold — read live from goals, tasks, projects,
 * habits and routines through their public tools.
 */
export function PlannerView() {
  const kernel = useKernel();
  const today = localDate();
  const [weekParam, setWeek] = useQueryParam("week");
  const narrow = typeof window !== "undefined" && window.innerWidth < 768;
  const settings = useSettings();
  const anchor = weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? weekParam : today;
  const days = weekOf(anchor, settings.weekStart);
  const [dayIdx, setDayIdx] = useState(() => Math.max(0, days.indexOf(today)));
  const prevDays = days.map((d) => addDays(d, -7));
  const { service, data } = useCalendarData(prevDays[0]!, days[6]!);
  const [open, setOpen] = useState<{ occ?: Occurrence; draft?: ActivityDraft } | null>(null);
  const [applying, setApplying] = useState(false);
  const [saveAs, setSaveAs] = useState(false);
  const move = useMoveFlow();
  const tone = useTone();
  const now = useNow();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const board = useLiveQuery(async () => {
    const safe = <T,>(p: Promise<T>, fallback: T) => p.catch(() => fallback);
    const [tasks, goals, habits, routines, week] = await Promise.all([
      safe(kernel.runTool<Task[]>("planning_list_tasks", { view: "all" }), []),
      safe(kernel.runTool<WeekGoals>("goals_week", { from: days[0], to: days[6] }), null),
      safe(kernel.runTool<{ habits: Habit[] }>("habits_today", {}), { habits: [] }),
      safe(kernel.runTool<Routine[]>("habits_routines", {}), []),
      service.getWeek(days[0]!),
    ]);
    const scheduled = new Set((await service.listEvents()).filter((e) => e.ref?.type === "task").map((e) => e.ref!.id));
    return { tasks: tasks.filter((t) => t.status !== "done"), scheduled, goals, habits: habits.habits, routines, week };
  }, [kernel, service, days[0]]);

  if (!data) return null;
  const week = data.occ.filter((o) => days.includes(o.date));
  const conflicts = conflictKeys(week);
  const byKey = new Map(week.map((o) => [o.key, o]));
  const items: GridItem[] = week.filter((o) => o.start !== null).map((o) => ({
    key: o.key, date: o.date, start: o.start!, end: o.end!, title: o.title, color: tone(o.event.areaId), flex: o.event.flex, status: o.status, icon: categoryIcon(o.event.category),
    continued: o.continued, conflict: conflicts.has(o.key), movable: !o.continued && o.status !== "done",
  }));
  const carried = data.occ.filter((o) => prevDays.includes(o.date) && o.event.kind === "block" && !o.continued && (o.status === "skipped" || o.status === "partial" || (o.status === "planned" && o.date < today)) && o.event.flex !== "open");
  const shownDays = narrow ? [days[dayIdx]!] : days;

  const drop = (p: DragPayload, date: string, start: number) => void service.schedule({ type: p.type, id: p.id }, p.title, date, start, start + (p.minutes ?? 60), { areaId: p.areaId ?? null });
  const change = (key: string, date: string, start: number, end: number) => {
    const o = byKey.get(key);
    if (!o) return;
    if (o.event.rule.freq !== "none") move.setPending({ o, date, start, end });
    else void service.editOccurrence({ eventId: o.event.id, origin: o.origin }, { date, start, end }, "all");
  };
  const scheduleDraft = (p: DragPayload) => {
    const d = days.includes(today) ? today : days[0]!;
    const slot = freeSlots(data.occ, d, Math.max(settings.dayStart, d === today ? Math.ceil(nowMin / 30) * 30 : 0), settings.dayEnd, p.minutes ?? 60)[0];
    setOpen({ draft: newDraft(d, slot?.start ?? 540, "block", { ref: { type: p.type, id: p.id }, title: p.title, end: (slot?.start ?? 540) + (p.minutes ?? 60), category: ({ task: "task", project: "project", goal: "focus", habit: "habit", routine: "routine" } as const)[p.type as "task"] ?? "focus", areaId: p.areaId ?? null }) });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="الأسبوع السابق" onClick={() => setWeek(addDays(days[0]!, -7))}><Icon name="chevron-start" /></Button>
        <Button variant="subtle" size="sm" onClick={() => setWeek(null)}>هذا الأسبوع</Button>
        <Button variant="ghost" size="icon" aria-label="الأسبوع التالي" onClick={() => setWeek(addDays(days[0]!, 7))}><Icon name="chevron-end" /></Button>
        <h2 className="text-lg font-semibold">{dayFmt(days[0]!, { day: "numeric", month: "long" })} – {dayFmt(days[6]!, { day: "numeric", month: "long", year: "numeric" })}</h2>
        <div className="ms-auto flex flex-wrap gap-2">
          <Button size="sm" variant="subtle" onClick={() => setApplying(true)}><Icon name="layers" className="size-4" />تطبيق قالب</Button>
          <Button size="sm" variant="ghost" onClick={() => setSaveAs(true)}>حفظ الأسبوع كقالب</Button>
          <Button size="sm" onClick={() => setOpen({ draft: newDraft(days.includes(today) ? today : days[0]!, 540, "block") })}><Icon name="plus" className="size-4" />تخصيص وقت</Button>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-3">
          {narrow && (
            <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="أيام الأسبوع">
              {days.map((d, i) => (
                <button key={d} type="button" role="tab" aria-selected={i === dayIdx} onClick={() => setDayIdx(i)} className={cn("min-w-12 rounded-xl px-2 py-1.5 text-center text-xs", i === dayIdx ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>
                  <span className="block">{WEEKDAY_NAMES[new Date(`${d}T12:00:00`).getDay()]}</span><b>{Number(d.slice(8))}</b>
                </button>
              ))}
            </div>
          )}
          <Card className="overflow-hidden p-0">
            <TimeGrid
              ariaLabel="البرنامج الأسبوعي"
              days={shownDays}
              items={items}
              dayStart={settings.dayStart}
              dayEnd={settings.dayEnd}
              today={today}
              nowMin={nowMin}
              hourPx={narrow ? 56 : 44}
              marks={(d) => (settings.sleep && d ? [{ at: settings.sleep.from, label: "النوم", tone: "muted" as const }, { at: settings.sleep.to, label: "الاستيقاظ", tone: "muted" as const }] : [])}
              dayLabel={(d) => {
                const load = dayLoad(week, d);
                const cap = settings.capacity[new Date(`${d}T12:00:00`).getDay()] ?? 0;
                const over = settings.overloadAlerts && cap > 0 && load.planned > cap;
                return (
                  <span className={cn("block", d === today && "text-accent")}>
                    <span className="block text-[11px] text-muted">{WEEKDAY_NAMES[new Date(`${d}T12:00:00`).getDay()]} {Number(d.slice(8))}</span>
                    <span className={cn("block text-[10px] tabular-nums", over ? "text-warn" : "text-faint")} title="المخطط / الوقت المتاح">{hm(load.planned)}{cap ? ` / ${hm(cap)}` : ""}</span>
                  </span>
                );
              }}
              onCreate={(date, start) => setOpen({ draft: newDraft(date, start, "block") })}
              onOpen={(key) => { const o = byKey.get(key); if (o) setOpen({ occ: o }); }}
              onChange={change}
              onDropRef={drop}
            />
          </Card>
          <p className="text-[11px] text-faint">اسحب مهمة أو مشروعاً أو عادة من اللوحة إلى الوقت المناسب، أو استعمل زر «جدولة». اسحب الأنشطة لنقلها، ومن حافتها السفلى لتغيير مدتها. ليس كل وقت يجب أن يُجدول.</p>
        </div>

        <aside className="space-y-3" aria-label="لوحة التخطيط الأسبوعي">
          <Card>
            <CardHeader title="أولويات الأسبوع" icon="flag" />
            <AutoSaveTextarea
              key={days[0]}
              rows={3}
              value={(board?.week?.priorities ?? []).join("\n")}
              onSave={(v) => service.saveWeek(days[0]!, { priorities: v.split("\n") })}
              placeholder="سطر لكل أولوية"
              aria-label="أولويات الأسبوع"
              className="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm"
            />
            {board?.goals && (board.goals.focus.length > 0 || board.goals.weekly.length > 0) && (
              <div className="mt-3">
                <p className="mb-1.5 text-[11px] font-semibold text-muted">أهداف التركيز والأسبوع (من نظام الأهداف)</p>
                <DragList items={[...new Map([...board.goals.focus, ...board.goals.weekly].map((g) => [g.id, g])).values()].map((g) => ({ type: "goal", id: g.id, title: g.title, minutes: 60, sub: g.progress === null ? undefined : `${g.progress}%` }))} onSchedule={scheduleDraft} />
              </div>
            )}
          </Card>

          <Card>
            <CardHeader title="الوقت المتاح" icon="clock" />
            <ul className="space-y-1.5 text-xs">
              {days.map((d) => {
                const load = dayLoad(week, d);
                const cap = settings.capacity[new Date(`${d}T12:00:00`).getDay()] ?? 0;
                const over = settings.overloadAlerts && cap > 0 && load.planned > cap;
                return (
                  <li key={d} className="grid grid-cols-[52px_1fr_auto] items-center gap-2">
                    <span className={cn(d === today && "font-semibold text-accent")}>{WEEKDAY_NAMES[new Date(`${d}T12:00:00`).getDay()]}</span>
                    {cap ? <Progress value={Math.min(100, (load.planned / cap) * 100)} tone={over ? "warn" : "accent"} /> : <span className="text-faint">—</span>}
                    <span className={cn("tabular-nums", over ? "text-warn" : "text-muted")}>{cap ? (over ? `+${hm(load.planned - cap)}` : `${hm(cap - load.planned)} متبقٍ`) : hm(load.planned)}</span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[11px] text-faint">الراحة والوقت الحر لا تُحسب ضمن الحمل. غيّر الوقت المتاح من إعدادات التقويم.</p>
          </Card>

          {carried.length > 0 && (
            <Card>
              <CardHeader title="مؤجلة من الأسبوع الماضي" icon="history" />
              <ul className="space-y-1.5">
                {carried.slice(0, 8).map((o) => (
                  <li key={o.key} className="flex items-center gap-2 text-sm">
                    <span className="min-w-0 flex-1 truncate">{o.title}<span className="block text-[10px] text-faint">{dayFmt(o.date, { weekday: "long" })} · {o.status === "planned" ? "لم تُسجل حالته" : o.status === "skipped" ? "لم يُنفذ" : "نُفذ جزئياً"}</span></span>
                    <Button size="sm" variant="ghost" onClick={() => service.reschedule(o, addDays(o.date, 7), o.start, o.end)}>هذا الأسبوع</Button>
                    <Button size="sm" variant="ghost" aria-label={`ترك ${o.title}`} onClick={() => service.setStatus({ ...o, eventId: o.event.id }, "skipped")}><Icon name="close" className="size-3.5" /></Button>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="مهام غير مجدولة" icon="tasks" />
            {!board ? null : (() => {
              const free = board.tasks.filter((t) => !board.scheduled.has(t.id));
              const dueWeek = free.filter((t) => t.dueDate && t.dueDate <= days[6]!);
              const rest = free.filter((t) => !dueWeek.includes(t));
              return free.length === 0 ? <p className="text-xs text-muted">كل المهام المفتوحة لها وقت، أو لا مهام.</p> : (
                <div className="space-y-2">
                  {dueWeek.length > 0 && (
                    <>
                      <p className="text-[11px] font-semibold text-warn">مستحقة حتى نهاية الأسبوع</p>
                      <DragList items={dueWeek.map((t) => ({ type: "task", id: t.id, title: t.title, minutes: 60, sub: t.dueDate ?? undefined }))} onSchedule={scheduleDraft} />
                    </>
                  )}
                  <DragList items={rest.slice(0, 12).map((t) => ({ type: "task", id: t.id, title: t.title, minutes: 60, sub: t.dueDate ?? undefined }))} onSchedule={scheduleDraft} />
                  {rest.length > 12 && <p className="text-[11px] text-faint">و{rest.length - 12} مهام أخرى في قسم المهام.</p>}
                </div>
              );
            })()}
          </Card>

          {board?.goals && board.goals.projects.length > 0 && (
            <Card>
              <CardHeader title="المشاريع النشطة" icon="layers" />
              <DragList items={board.goals.projects.slice(0, 10).map((p) => ({ type: "project", id: p.id, title: p.title, minutes: 90, sub: p.goal ?? undefined, areaId: p.areaId }))} onSchedule={scheduleDraft} />
            </Card>
          )}

          {board && (board.habits.length > 0 || board.routines.length > 0) && (
            <Card>
              <CardHeader title="العادات والروتين" icon="habits" />
              <DragList items={[...board.routines.map((r) => ({ type: "routine", id: r.id, title: r.name, minutes: Math.max(15, r.minutes), sub: `${r.minutes} د`, areaId: r.areaId })), ...board.habits.map((h) => ({ type: "habit", id: h.id, title: h.name, minutes: 30 }))]} onSchedule={scheduleDraft} />
            </Card>
          )}

          <Card>
            <CardHeader title="ملاحظات الأسبوع" icon="notebook" />
            <AutoSaveTextarea key={`n-${days[0]}`} rows={2} value={board?.week?.notes ?? ""} onSave={(v) => service.saveWeek(days[0]!, { notes: v })} aria-label="ملاحظات الأسبوع" className="w-full rounded-xl border border-line bg-panel px-3 py-2 text-sm" />
          </Card>
        </aside>
      </div>

      {open && <ActivityDialog key={open.occ?.key ?? "new"} occurrence={open.occ} draft={open.draft} onClose={() => setOpen(null)} />}
      {move.pending && <ScopeDialog pending={move.pending} onClose={() => move.setPending(null)} />}
      {applying && <ApplyTemplateDialog initialWeek={days[0]!} onClose={() => setApplying(false)} />}
      {saveAs && <SaveWeekDialog days={days} onClose={() => setSaveAs(false)} />}
    </div>
  );
}

function DragList({ items, onSchedule }: { items: (DragPayload & { sub?: string })[]; onSchedule: (p: DragPayload) => void }) {
  return (
    <ul className="space-y-1">
      {items.map((p) => (
        <li
          key={`${p.type}:${p.id}`}
          draggable
          onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, JSON.stringify(p)); e.dataTransfer.effectAllowed = "copy"; }}
          className="group flex cursor-grab items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2 active:cursor-grabbing"
        >
          <Icon name="grip" className="size-3.5 shrink-0 text-faint" />
          <span className="min-w-0 flex-1 truncate">{p.title}{p.sub && <span className="ms-1 text-[10px] text-faint">{p.sub}</span>}</span>
          <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px]" aria-label={`جدولة ${p.title}`} onClick={() => onSchedule(p)}>جدولة</Button>
        </li>
      ))}
    </ul>
  );
}

function SaveWeekDialog({ days, onClose }: { days: string[]; onClose: () => void }) {
  const { service } = useCalendarData(days[0]!, days[6]!);
  const [name, setName] = useState("");
  const [done, setDone] = useState(false);
  return (
    <Dialog open onClose={onClose} title="حفظ الأسبوع كقالب" footer={<><Button variant="ghost" onClick={onClose}>إغلاق</Button>{!done && <Button disabled={!name.trim()} onClick={async () => { await service.templateFromDays(name, days); setDone(true); }}>حفظ</Button>}</>}>
      {done ? <p className="text-sm">حُفظ القالب «{name}». تجده في تبويب «البرنامج الأسبوعي الثابت».</p> : (
        <>
          <Field label="اسم القالب"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="الأسبوع العادي، أسبوع مكثف…" /></Field>
          <p className="text-xs text-muted">يحفظ أوقات الأنشطة لكل يوم من أيام الأسبوع. الأسبوع نفسه لا يتغير.</p>
        </>
      )}
    </Dialog>
  );
}

