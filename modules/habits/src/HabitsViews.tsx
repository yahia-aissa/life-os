import { addDays, formatDay, localDate, startOfWeek, WEEKDAY_NAMES } from "@life-os/kernel";
import { AreaOptions, useAreas } from "@life-os/kernel/react";
import { BarChart, Button, Card, CardHeader, cn, EmptyState, Icon, Input, LineChart, Select, Stat, useSortable } from "@life-os/ui";
import { useState, type ReactNode } from "react";
import { criterionLabel, dayInfo, planSuggestion, quotaState, scheduleLabel, stats, streak, weekdayPattern, type DayState } from "./engine";
import { useHabitsData } from "./hooks";
import { HABIT_STATUS_LABEL, MEASURE_LABEL, type Habit, type HabitStatus, type Measure } from "./types";
import { dayLabel, HabitIcon, Heatmap, LogControl, QuotaLine, STATE_LABEL, StateDot, StatusBadge } from "./ui";

const PREF = "lifeos.habits.view";
function usePrefs<T extends object>(initial: T): [T, (p: Partial<T>) => void] {
  const [v, setV] = useState<T>(() => {
    try { return { ...initial, ...JSON.parse(localStorage.getItem(PREF) ?? "{}") }; } catch { return initial; }
  });
  return [v, (p) => { const n = { ...v, ...p }; setV(n); try { localStorage.setItem(PREF, JSON.stringify(n)); } catch { /* memory */ } }];
}

/* -------------------------------- overview -------------------------------- */
export function OverviewView({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, idx } = useHabitsData();
  const today = localDate();
  const [date, setDate] = useState(today);
  if (!data) return null;
  const habits = data.habits;
  const infos = habits.map((h) => ({ h, i: dayInfo(h, idx, date, today), q: quotaState(h, idx, date, today) }));
  const dueToday = infos.filter(({ i }) => i.required || ["done", "partial", "skipped", "missed", "rest"].includes(i.state) && !!i.log && !(i.state === "optional"));
  const flexible = infos.filter(({ h }) => h.schedule.kind === "quota" && h.status === "active");
  const doneToday = infos.filter(({ i }) => i.required && i.state === "done").length;
  const requiredToday = infos.filter(({ i }) => i.required).length;
  const weekFrom = startOfWeek(today);
  const week = habits.map((h) => stats(h, idx, weekFrom, today, today));
  const weekDone = week.reduce((s, x) => s + x.done, 0);
  const unrecorded7 = habits.reduce((s, h) => s + stats(h, idx, addDays(today, -7), addDays(today, -1), today).unrecorded, 0);
  const month = habits.map((h) => stats(h, idx, `${today.slice(0, 8)}01`, today, today));
  const monthDone = month.reduce((s, x) => s + x.done, 0);
  const seasonal = habits.filter((h) => h.periodId || h.seasons.some((s) => s.from <= today && s.to >= today));
  const fresh = habits.filter((h) => h.startDate >= addDays(today, -14));
  const review = habits.filter((h) => {
    // a habit younger than two weeks has too little data to judge
    if (h.status !== "active" || h.startDate > addDays(today, -14)) return false;
    const s = stats(h, idx, addDays(today, -28), addDays(today, -1), today);
    return planSuggestion(h, idx, today) || (s.rate !== null && s.rate < 40 && s.required - s.unrecorded >= 5) || (s.coverage !== null && s.coverage < 50 && s.required >= 7) || (h.plan?.reviewOn && h.plan.reviewOn <= today);
  });
  const latest = [...data.logs].filter((l) => !l.deletedAt).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6);
  const byId = new Map(data.all.map((h) => [h.id, h]));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="check" label="المطلوبة اليوم" value={`${doneToday}/${requiredToday}`} tone="violet" />
        <Stat icon="calendar" label="ممارسات هذا الأسبوع" value={weekDone} />
        <Stat icon="chart" label="ممارسات هذا الشهر" value={monthDone} />
        <Stat icon="eye-off" label="أيام بلا تسجيل (7 أيام)" value={unrecorded7} delta="بيانات ناقصة — لا تُعد فائتة" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader title={`عادات ${dayLabel(date, today)}`} icon="habits" action={
            <span className="flex items-center gap-1">
              <Button variant="ghost" size="icon" className="size-7" aria-label="اليوم السابق" onClick={() => setDate(addDays(date, -1))}><Icon name="chevron-start" className="size-4" /></Button>
              {date !== today && <Button size="sm" variant="ghost" onClick={() => setDate(today)}>اليوم</Button>}
              <Button variant="ghost" size="icon" className="size-7" aria-label="اليوم التالي" disabled={date >= today} onClick={() => setDate(addDays(date, 1))}><Icon name="chevron-end" className="size-4" /></Button>
            </span>
          } />
          {date !== today && <p className="mb-2 rounded-lg bg-warn/10 px-3 py-1.5 text-xs text-warn">تصحيح سجلات {formatDay(date, { weekday: true })} — يُحدَّث السجل نفسه ولا يتكرر.</p>}
          {dueToday.length === 0 && flexible.length === 0 ? <p className="py-4 text-center text-sm text-muted">لا عادات مطلوبة في هذا اليوم.</p> : (
            <ul className="space-y-1">
              {[...dueToday.filter(({ h }) => h.priority), ...dueToday.filter(({ h }) => !h.priority)].map(({ h, i }) => (
                <HabitLine key={h.id} habit={h} sub={`${criterionLabel(h, i.target)}${h.preferredAt !== null ? ` · ${String(Math.floor(h.preferredAt / 60)).padStart(2, "0")}:${String(h.preferredAt % 60).padStart(2, "0")}` : ""}`} onOpen={onOpen} date={date} state={i.state} />
              ))}
            </ul>
          )}
          {flexible.length > 0 && (
            <div className="mt-3 border-t border-line pt-3">
              <p className="mb-1 text-xs font-semibold text-muted">مرنة — أي يوم في الفترة</p>
              <ul className="space-y-1">
                {flexible.map(({ h, i }) => <HabitLine key={h.id} habit={h} sub={<QuotaLine habit={h} idx={idx} date={date} />} onOpen={onOpen} date={date} state={i.state} />)}
              </ul>
            </div>
          )}
        </Card>

        <div className="space-y-4">
          {review.length > 0 && (
            <Card>
              <CardHeader title="تحتاج إلى مراجعة" icon="history" />
              <ul className="space-y-1.5 text-sm">
                {review.map((h) => {
                  const sug = planSuggestion(h, idx, today);
                  return <li key={h.id}><button type="button" className="text-start hover:text-accent" onClick={() => onOpen(h.id)}>{h.name}<span className="block text-[11px] text-muted">{sug ? sug.reason : h.plan?.reviewOn && h.plan.reviewOn <= today ? "حان موعد مراجعة الخطة" : "نسبة منخفضة أو تسجيل قليل في آخر 4 أسابيع — ربما يحتاج المعيار أو التكرار إلى تعديل"}</span></button></li>;
                })}
              </ul>
            </Card>
          )}
          {seasonal.length > 0 && (
            <Card>
              <CardHeader title="عادات موسمية" icon="sun" />
              <ul className="space-y-1 text-sm">{seasonal.map((h) => <li key={h.id}><button type="button" className="hover:text-accent" onClick={() => onOpen(h.id)}>{h.name}</button>{h.seasons.find((s) => s.from <= today && s.to >= today) && <span className="ms-1 text-[11px] text-accent">({h.seasons.find((s) => s.from <= today && s.to >= today)!.label})</span>}</li>)}</ul>
            </Card>
          )}
          {fresh.length > 0 && (
            <Card>
              <CardHeader title="عادات جديدة" icon="sprout" />
              <ul className="space-y-1 text-sm">{fresh.map((h) => <li key={h.id}><button type="button" className="hover:text-accent" onClick={() => onOpen(h.id)}>{h.name}</button><span className="ms-1 text-[11px] text-muted">منذ {formatDay(h.startDate)}</span></li>)}</ul>
            </Card>
          )}
          <Card>
            <CardHeader title="آخر الممارسات المسجلة" icon="list" />
            {latest.length === 0 ? <p className="text-xs text-muted">لا سجلات بعد.</p> : (
              <ul className="space-y-1.5 text-sm">
                {latest.map((l) => { const h = byId.get(l.habitId); return h ? <li key={l.id} className="flex justify-between gap-2"><button type="button" className="truncate hover:text-accent" onClick={() => onOpen(h.id)}>{h.name}</button><span className="shrink-0 text-xs text-muted">{dayLabel(l.date, today)} · {STATE_LABEL[dayInfo(h, idx, l.date, today).state]}</span></li> : null; })}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

function HabitLine({ habit, sub, onOpen, date, state }: { habit: Habit; sub: ReactNode; onOpen: (id: string) => void; date: string; state: DayState }) {
  const { idx } = useHabitsData();
  return (
    <li className="flex items-center gap-3 rounded-xl px-1 py-1.5 hover:bg-surface-2/60">
      <HabitIcon habit={habit} muted={state !== "done"} />
      <button type="button" className="min-w-0 flex-1 text-start" onClick={() => onOpen(habit.id)}>
        <span className={cn("block truncate text-sm", state === "done" && "text-muted")}>{habit.name}{habit.priority && <Icon name="flag" className="ms-1 inline size-3 text-warn" />}</span>
        <span className="block truncate text-[11px] text-muted">{sub}</span>
      </button>
      <LogControl habit={habit} idx={idx} date={date} />
    </li>
  );
}

/* ------------------------------- habits list ------------------------------ */
export function HabitsListView({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, idx, service } = useHabitsData();
  const { areaOf } = useAreas({ includeArchived: true });
  const today = localDate();
  const [p, setP] = usePrefs({ q: "", area: "", measure: "", status: "current", schedule: "", sort: "order", mode: "cards" as "cards" | "list" });
  const all = data?.all ?? [];
  const filtered = all.filter((h) =>
    (!p.q || `${h.name} ${h.description}`.includes(p.q)) && (!p.area || h.areaId === p.area) && (!p.measure || h.measure === p.measure) &&
    (p.status === "all" || (p.status === "current" ? h.status !== "archived" && h.status !== "stopped" : h.status === p.status)) &&
    (!p.schedule || (p.schedule === "flexible" ? h.schedule.kind === "quota" : p.schedule === "seasonal" ? !!h.periodId || h.seasons.length > 0 : h.schedule.kind === "rule")));
  const rate = (h: Habit) => stats(h, idx, addDays(today, -27), today, today).rate ?? -1;
  const sorted = [...filtered].sort((a, b) => (p.sort === "name" ? a.name.localeCompare(b.name, "ar") : p.sort === "rate" ? rate(b) - rate(a) : p.sort === "area" ? (areaOf(a.areaId)?.name ?? "ي").localeCompare(areaOf(b.areaId)?.name ?? "ي", "ar") : a.order - b.order));
  const sort = useSortable(sorted.map((h) => h.id), (ids) => void service.reorder(ids), "habits");
  if (!data) return null;
  const byId = new Map(sorted.map((h) => [h.id, h]));
  const ordered = p.sort === "order" ? sort.order.map((id) => byId.get(id)).filter((h): h is Habit => !!h) : sorted;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={p.q} onChange={(e) => setP({ q: e.target.value })} placeholder="ابحث في العادات…" aria-label="بحث" className="min-w-40 flex-1" />
        <Select aria-label="المجال" value={p.area} onChange={(e) => setP({ area: e.target.value })} className="w-40"><option value="">كل المجالات</option><AreaOptions value={p.area || null} /></Select>
        <Select aria-label="النوع" value={p.measure} onChange={(e) => setP({ measure: e.target.value })} className="w-36"><option value="">كل الأنواع</option>{(["binary", "quantity", "duration"] as Measure[]).map((m) => <option key={m} value={m}>{MEASURE_LABEL[m]}</option>)}</Select>
        <Select aria-label="التكرار" value={p.schedule} onChange={(e) => setP({ schedule: e.target.value })} className="w-36"><option value="">كل التكرارات</option><option value="fixed">أيام محددة</option><option value="flexible">مرنة</option><option value="seasonal">موسمية</option></Select>
        <Select aria-label="الحالة" value={p.status} onChange={(e) => setP({ status: e.target.value })} className="w-36"><option value="current">الحالية</option><option value="all">الكل</option>{(Object.keys(HABIT_STATUS_LABEL) as HabitStatus[]).map((s) => <option key={s} value={s}>{HABIT_STATUS_LABEL[s]}</option>)}</Select>
        <Select aria-label="الترتيب" value={p.sort} onChange={(e) => setP({ sort: e.target.value })} className="w-40"><option value="order">ترتيبي</option><option value="name">الاسم</option><option value="rate">نسبة التحقيق</option><option value="area">المجال</option></Select>
        <div className="flex gap-1 rounded-xl border border-line p-1" role="radiogroup" aria-label="طريقة العرض">
          {(["cards", "list"] as const).map((m) => <button key={m} type="button" role="radio" aria-checked={p.mode === m} aria-label={m === "cards" ? "بطاقات" : "قائمة"} onClick={() => setP({ mode: m })} className={cn("grid size-8 place-items-center rounded-lg", p.mode === m ? "bg-accent text-on-accent" : "text-muted")}><Icon name={m === "cards" ? "grid" : "list"} className="size-4" /></button>)}
        </div>
      </div>
      {ordered.length === 0 ? <Card><EmptyState icon="habits" title="لا عادات تطابق التصفية" /></Card> : p.mode === "cards" ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {ordered.map((h) => {
            const s = stats(h, idx, addDays(today, -27), today, today);
            return (
              <Card key={h.id} className="p-4">
                <div className="flex items-start gap-3">
                  <HabitIcon habit={h} />
                  <button type="button" className="min-w-0 flex-1 text-start" onClick={() => onOpen(h.id)}>
                    <span className="block truncate font-semibold hover:text-accent">{h.name}</span>
                    <span className="block text-[11px] text-muted">{scheduleLabel(h.schedule)} · {criterionLabel(h, dayInfo(h, idx, today, today).target)}</span>
                  </button>
                  <StatusBadge habit={h} />
                </div>
                <div className="mt-3 flex items-center justify-between gap-2 text-xs text-muted">
                  <span>{s.rate === null ? "لا بيانات كافية" : `${s.rate}% في 4 أسابيع`}{h.showStreak && streak(h, idx, today) > 1 ? ` · استمرار ${streak(h, idx, today)}` : ""}</span>
                  {h.status === "active" && <LogControl habit={h} idx={idx} date={today} compact />}
                </div>
                <div className="mt-2"><Heatmap habit={h} idx={idx} days={56} /></div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="p-2">
          <ul className="divide-y divide-line/60">
            {ordered.map((h) => (
              <li key={h.id} {...(p.sort === "order" ? sort.item(h.id) : {})} className={cn("flex items-center gap-3 px-2 py-2", sort.draggingId === h.id && "opacity-50")}>
                {p.sort === "order" && <span {...sort.handle(h.id, `إعادة ترتيب ${h.name}`)} className="cursor-grab text-faint"><Icon name="grip" className="size-4" /></span>}
                <HabitIcon habit={h} size="sm" />
                <button type="button" className="min-w-0 flex-1 text-start" onClick={() => onOpen(h.id)}>
                  <span className="block truncate text-sm">{h.name}</span>
                  <span className="block text-[11px] text-muted">{areaOf(h.areaId)?.name ?? "بلا مجال"} · {scheduleLabel(h.schedule)}</span>
                </button>
                <StatusBadge habit={h} />
                {h.status === "active" && <LogControl habit={h} idx={idx} date={today} compact />}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

/* ----------------------------- tracking log ------------------------------- */
export function TrackingView({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, idx, service } = useHabitsData();
  const today = localDate();
  const [mode, setMode] = usePrefs({ log: "week" as "week" | "month" | "heat" });
  const [anchor, setAnchor] = useState(today);
  if (!data) return null;
  const habits = data.habits;
  const days = mode.log === "week"
    ? Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i))
    : Array.from({ length: Number(new Date(Date.UTC(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)), 0)).getUTCDate()) }, (_, i) => `${anchor.slice(0, 8)}${String(i + 1).padStart(2, "0")}`);
  /** tap cycles a binary day: nothing → done → missed → rest → nothing (one record, updated) */
  const cycle = async (h: Habit, d: string) => {
    const s = dayInfo(h, idx, d, today).state;
    if (s === "done") await service.log(h.id, d, { status: "missed", value: 0 });
    else if (s === "missed") await service.log(h.id, d, { status: "rest", value: 0 });
    else if (s === "rest" || s === "skipped" || s === "partial") await service.clear(h.id, d);
    else await service.log(h.id, d, { status: "done", value: dayInfo(h, idx, d, today).target });
  };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-xl border border-line p-1" role="tablist" aria-label="عرض السجل">
          {([["week", "أسبوعي"], ["month", "شهري"], ["heat", "الخريطة الحرارية"]] as const).map(([v, l]) => <button key={v} type="button" role="tab" aria-selected={mode.log === v} onClick={() => setMode({ log: v })} className={cn("rounded-lg px-3 py-1 text-xs", mode.log === v ? "bg-accent text-on-accent" : "text-muted")}>{l}</button>)}
        </div>
        {mode.log !== "heat" && (
          <span className="flex items-center gap-1">
            <Button variant="ghost" size="icon" className="size-8" aria-label="السابق" onClick={() => setAnchor(mode.log === "week" ? addDays(anchor, -7) : addDays(`${anchor.slice(0, 8)}01`, -1))}><Icon name="chevron-start" className="size-4" /></Button>
            <span className="text-sm font-semibold">{mode.log === "week" ? `${formatDay(days[0]!)} – ${formatDay(days[6]!)}` : new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { month: "long", year: "numeric" }).format(new Date(`${anchor.slice(0, 8)}15T12:00:00`))}</span>
            <Button variant="ghost" size="icon" className="size-8" aria-label="التالي" disabled={days.at(-1)! >= today} onClick={() => setAnchor(mode.log === "week" ? addDays(anchor, 7) : addDays(days.at(-1)!, 1))}><Icon name="chevron-end" className="size-4" /></Button>
          </span>
        )}
        <p className="ms-auto flex flex-wrap gap-2 text-[11px] text-muted">{(["done", "partial", "missed", "rest", "unrecorded", "pending"] as DayState[]).map((s) => <span key={s} className="flex items-center gap-1"><StateDot state={s} />{STATE_LABEL[s]}</span>)}</p>
      </div>
      {mode.log === "heat" ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {habits.map((h) => <Card key={h.id} className="p-4"><button type="button" onClick={() => onOpen(h.id)} className="mb-2 flex items-center gap-2 text-sm font-medium hover:text-accent"><HabitIcon habit={h} size="sm" />{h.name}</button><Heatmap habit={h} idx={idx} days={364} /></Card>)}
        </div>
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-line text-muted">
                <th className="sticky start-0 bg-[var(--surface)] p-2 text-start font-normal">العادة</th>
                {days.map((d) => <th key={d} className={cn("p-1 text-center font-normal", d === today && "text-accent")}>{mode.log === "week" ? <>{WEEKDAY_NAMES[new Date(`${d}T12:00:00`).getDay()]}<span className="block">{Number(d.slice(8))}</span></> : Number(d.slice(8))}</th>)}
                {mode.log === "week" && <th className="p-2 font-normal">الأسبوع</th>}
              </tr>
            </thead>
            <tbody>
              {habits.map((h) => {
                const s = stats(h, idx, days[0]!, days.at(-1)!, today);
                return (
                  <tr key={h.id} className="border-b border-line/50">
                    <th scope="row" className="sticky start-0 max-w-40 truncate bg-[var(--surface)] p-2 text-start font-normal"><button type="button" className="hover:text-accent" onClick={() => onOpen(h.id)}>{h.name}</button></th>
                    {days.map((d) => {
                      const i = dayInfo(h, idx, d, today);
                      const future = d > today;
                      return (
                        <td key={d} className="p-0.5 text-center">
                          <button
                            type="button"
                            disabled={future || i.state === "inactive"}
                            onClick={() => (h.measure === "binary" ? cycle(h, d) : onOpen(h.id))}
                            aria-label={`${h.name} ${formatDay(d)}: ${STATE_LABEL[i.state]}`}
                            className={cn("grid size-7 place-items-center rounded-md hover:bg-surface-2 disabled:opacity-30", mode.log === "month" && "size-6")}
                          >
                            {h.measure !== "binary" && i.value > 0 ? <span className="text-[10px] tabular-nums">{Math.round(i.value)}</span> : <StateDot state={i.state} />}
                          </button>
                        </td>
                      );
                    })}
                    {mode.log === "week" && <td className="p-2 text-center text-muted">{h.schedule.kind === "quota" ? <QuotaLine habit={h} idx={idx} date={days[0]!} /> : s.rate === null ? "—" : `${s.done}/${s.required - s.pending}`}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="p-3 text-[11px] text-faint">النقر على يوم لعادة ثنائية: مكتملة ← فائتة ← راحة ← بلا تسجيل. للعادات الكمية والزمنية افتح العادة لتسجيل القيمة.</p>
        </Card>
      )}
    </div>
  );
}

/* -------------------------------- analytics ------------------------------- */
export function AnalyticsView({ onOpen }: { onOpen: (id: string) => void }) {
  const { data, idx } = useHabitsData();
  const { areaOf } = useAreas({ includeArchived: true });
  const today = localDate();
  const [pick, setPick] = useState("");
  if (!data) return null;
  const habits = pick ? data.all.filter((h) => h.id === pick) : data.habits;
  const one = pick ? habits[0] : undefined;
  // weekly achievement (rule habits: done ÷ known days; quota: met windows) — same engine as everywhere
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const from = addDays(startOfWeek(today), -7 * (11 - i));
    const to = addDays(from, 6);
    let done = 0;
    let known = 0;
    for (const h of habits) {
      const s = stats(h, idx, from, to < today ? to : addDays(today, -1), today);
      // the engine's own windows: only weeks the habit was active and that ended
      if (h.schedule.kind === "quota") { known += s.windows; done += s.windowsMet; }
      else { done += s.done; known += s.required - s.unrecorded - s.pending; }
    }
    return { label: formatDay(from), value: known ? Math.round((done / known) * 100) : null };
  });
  const months = Array.from({ length: 6 }, (_, i) => {
    const [y, m] = today.split("-").map(Number) as [number, number];
    const t = y * 12 + (m - 1) - (5 - i);
    const first = `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`;
    const last = addDays(`${Math.floor((t + 1) / 12)}-${String(((t + 1) % 12) + 1).padStart(2, "0")}-01`, -1);
    return { label: new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { month: "short" }).format(new Date(`${first}T12:00:00`)), value: habits.reduce((s, h) => s + stats(h, idx, first, last, today).done, 0) };
  });
  const pattern = Array.from({ length: 7 }, (_, wd) => ({ wd, done: 0, known: 0 }));
  for (const h of habits) for (const r of weekdayPattern(h, idx, addDays(today, -84), today, today)) { pattern[r.weekday]!.done += r.done; pattern[r.weekday]!.known += r.known; }
  const byArea = new Map<string, number>();
  for (const h of data.all) byArea.set(h.areaId ?? "", (byArea.get(h.areaId ?? "") ?? 0) + stats(h, idx, addDays(today, -27), today, today).practiced);
  const trend = one && one.measure !== "binary" ? Array.from({ length: 30 }, (_, i) => { const d = addDays(today, i - 29); const v = dayInfo(one, idx, d, today); return { label: formatDay(d), value: v.log ? v.value : null }; }) : null;
  const seasonal = data.all.filter((h) => h.seasons.length).map((h) => ({ h, rows: h.seasons.map((s) => ({ s, st: stats(h, idx, s.from, s.to < today ? s.to : today, today) })) }));
  const obstacles = data.all.flatMap((h) => [...h.obstacles.map((o) => ({ h, text: o.text })), ...data.logs.filter((l) => l.habitId === h.id && !l.deletedAt && l.note && ["missed", "skipped"].includes(l.status ?? "")).map((l) => ({ h, text: l.note! }))]).slice(0, 12);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="العادة" value={pick} onChange={(e) => setPick(e.target.value)} className="w-64"><option value="">كل العادات النشطة</option>{data.all.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select>
        <p className="text-[11px] text-muted">النسب من الأيام المسجلة فقط؛ الأيام بلا تسجيل بيانات ناقصة. الأنماط ارتباطات لا تثبت أسباباً.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="التحقيق أسبوعياً (12 أسبوعاً)" icon="trend" /><LineChart ariaLabel="نسبة التحقيق الأسبوعية" min={0} max={100} data={weeks.map((w) => ({ ...w, display: w.value === null ? undefined : `${w.value}%` }))} /></Card>
        <Card><CardHeader title="الممارسات المكتملة شهرياً" icon="chart" /><BarChart ariaLabel="الممارسات المكتملة في آخر ستة أشهر" data={months} /></Card>
        <Card>
          <CardHeader title="الأيام الأسهل (آخر 12 أسبوعاً)" icon="calendar" />
          <BarChart ariaLabel="نسبة التحقيق حسب يوم الأسبوع" data={[6, 0, 1, 2, 3, 4, 5].map((wd) => ({ label: WEEKDAY_NAMES[wd]!, value: pattern[wd]!.known >= 2 ? Math.round((pattern[wd]!.done / pattern[wd]!.known) * 100) : null, display: pattern[wd]!.known >= 2 ? `${Math.round((pattern[wd]!.done / pattern[wd]!.known) * 100)}%` : "بيانات قليلة" }))} />
        </Card>
        <Card>
          <CardHeader title="الممارسات حسب مجالات الحياة (4 أسابيع)" icon="layers" />
          <ul className="space-y-2 text-xs">
            {[...byArea].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([a, n]) => <li key={a || "none"} className="flex justify-between"><span>{areaOf(a || null)?.name ?? "بلا مجال"}</span><span className="tabular-nums text-muted">{n}</span></li>)}
            {![...byArea.values()].some((n) => n > 0) && <li className="text-muted">لا ممارسات مسجلة بعد.</li>}
          </ul>
        </Card>
        {trend && <Card><CardHeader title={`تطور القيم: ${one!.name} (${one!.unit || "دقيقة"})`} icon="trend" /><LineChart ariaLabel="القيم المسجلة في آخر 30 يوماً" data={trend} /></Card>}
        {seasonal.length > 0 && (
          <Card>
            <CardHeader title="العادات الموسمية" icon="sun" />
            <ul className="space-y-1.5 text-sm">{seasonal.flatMap(({ h, rows }) => rows.map(({ s, st }) => <li key={h.id + s.id} className="flex justify-between gap-2"><button type="button" className="hover:text-accent" onClick={() => onOpen(h.id)}>{h.name} · {s.label}</button><span className="text-xs text-muted">{s.from > today ? "لم يبدأ" : st.rate === null ? "لا بيانات" : `${st.rate}%`}</span></li>))}</ul>
          </Card>
        )}
        {obstacles.length > 0 && (
          <Card>
            <CardHeader title="العقبات التي سجلتها" icon="shield" />
            <ul className="space-y-1 text-sm">{obstacles.map((o, i) => <li key={i}><span className="text-muted">{o.h.name}: </span>{o.text}</li>)}</ul>
          </Card>
        )}
      </div>
    </div>
  );
}
