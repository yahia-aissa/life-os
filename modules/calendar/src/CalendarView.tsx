import { addDays, localDate, WEEKDAY_NAMES } from "@life-os/kernel";
import { useAreas, useNavigateTo, useQueryParam } from "@life-os/kernel/react";
import { Button, Card, cn, Dialog, Icon, Input, Tabs } from "@life-os/ui";
import { useMemo, useState } from "react";
import { ActivityDialog, newDraft, type ActivityDraft } from "./ActivityDialog";
import { useCalendarData, useNow, useSettings } from "./hooks";
import { PRAYER_LABEL, prayerTimes } from "./prayer";
import { conflictKeys, DAY, weekOf, weekStartOf } from "./schedule";
import { cityOf } from "./service";
import { TimeGrid, type DragPayload, type GridItem } from "./TimeGrid";
import { CATEGORIES, type Category, type Occurrence } from "./types";
import { categoryIcon, dayFmt, useTone } from "./ui";

export type View = "day" | "week" | "month" | "year" | "agenda";
const VIEWS: { value: View; label: string }[] = [
  { value: "day", label: "يوم" },
  { value: "week", label: "أسبوع" },
  { value: "month", label: "شهر" },
  { value: "year", label: "سنة" },
  { value: "agenda", label: "أجندة" },
];

export interface Filters {
  areas: string[];
  categories: Category[];
  /** dated items from other modules (tasks due, goal deadlines…) */
  others: boolean;
  hideDone: boolean;
}
const FILTER_KEY = "lifeos.calendar.filters";
function useFilters(): [Filters, (f: Filters) => void] {
  const [f, setF] = useState<Filters>(() => {
    try {
      return { areas: [], categories: [], others: true, hideDone: false, ...JSON.parse(localStorage.getItem(FILTER_KEY) ?? "{}") };
    } catch {
      return { areas: [], categories: [], others: true, hideDone: false };
    }
  });
  return [f, (next) => { setF(next); try { localStorage.setItem(FILTER_KEY, JSON.stringify(next)); } catch { /* memory only */ } }];
}

export const passes = (o: Occurrence, f: Filters) =>
  (!f.areas.length || (o.event.areaId !== null && f.areas.includes(o.event.areaId))) &&
  (!f.categories.length || f.categories.includes(o.event.category)) &&
  (!f.hideDone || (o.status !== "done" && o.status !== "skipped" && o.status !== "moved"));

/** The scope question for a dragged repeating activity. */
export function useMoveFlow() {
  const [pending, setPending] = useState<{ o: Occurrence; date: string; start: number; end: number } | null>(null);
  return { pending, setPending };
}

export function CalendarView() {
  const today = localDate();
  const [viewParam, setView] = useQueryParam("view");
  const [dateParam, setDate] = useQueryParam("date");
  const narrow = typeof window !== "undefined" && window.innerWidth < 768;
  const view: View = VIEWS.some((v) => v.value === viewParam) ? (viewParam as View) : narrow ? "day" : "week";
  const anchor = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : today;
  const [filters, setFilters] = useFilters();
  const [showFilters, setShowFilters] = useState(false);
  const settings = useSettings();
  const range = useMemo(() => rangeOf(view, anchor, settings.weekStart), [view, anchor, settings.weekStart]);
  const { service, data } = useCalendarData(range.from, range.to);
  const [open, setOpen] = useState<{ occ?: Occurrence; draft?: ActivityDraft } | null>(null);
  const move = useMoveFlow();
  const navigate = useNavigateTo();
  const tone = useTone();
  const { areas } = useAreas();
  const now = useNow();
  const nowMin = now.getHours() * 60 + now.getMinutes();

  const go = (n: number) => setDate(shift(view, anchor, n));
  const occ = (data?.occ ?? []).filter((o) => passes(o, filters));
  const conflicts = conflictKeys(occ);
  const items: GridItem[] = occ.filter((o) => o.start !== null).map((o) => ({
    key: o.key, date: o.date, start: o.start!, end: o.end!, title: o.title, color: tone(o.event.areaId), flex: o.event.flex, status: o.status, icon: categoryIcon(o.event.category),
    continued: o.continued, conflict: conflicts.has(o.key), movable: !o.continued && o.status !== "done",
  }));
  const byKey = new Map(occ.map((o) => [o.key, o]));
  const allDay = [
    ...occ.filter((o) => o.start === null).map((o) => ({ key: o.key, date: o.date, title: o.title, icon: categoryIcon(o.event.category), onClick: () => setOpen({ occ: o }) })),
    ...(filters.others ? (data?.agenda ?? []).filter((a) => a.start === undefined && (!filters.hideDone || !a.done)).map((a) => ({ key: a.key, date: a.date, title: a.title, icon: a.icon, done: a.done, onClick: () => navigate(a.path) })) : []),
  ];
  const prayers = (d: string) => (settings.showPrayers ? (["fajr", "dhuhr", "asr", "maghrib", "isha"] as const).map((p) => ({ at: prayerTimes(d, cityOf(settings))[p], label: PRAYER_LABEL[p], tone: "warn" as const })) : []);

  const change = (key: string, date: string, start: number, end: number) => {
    const o = byKey.get(key);
    if (!o) return;
    if (o.event.rule.freq !== "none") move.setPending({ o, date, start, end });
    else void service.editOccurrence({ eventId: o.event.id, origin: o.origin }, { date, start, end }, "all");
  };
  const drop = (p: DragPayload, date: string, start: number) => void service.schedule({ type: p.type, id: p.id }, p.title, date, start, start + (p.minutes ?? 60), { areaId: p.areaId ?? null });

  const title = view === "year" ? anchor.slice(0, 4) : view === "day" ? dayFmt(anchor, { weekday: "long", day: "numeric", month: "long", year: "numeric" }) : dayFmt(anchor, { month: "long", year: "numeric" });
  const activeFilters = filters.areas.length + filters.categories.length + (filters.others ? 0 : 1) + (filters.hideDone ? 1 : 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="السابق" onClick={() => go(-1)}><Icon name="chevron-start" /></Button>
          <Button variant="subtle" size="sm" onClick={() => setDate(null)}>اليوم</Button>
          <Button variant="ghost" size="icon" aria-label="التالي" onClick={() => go(1)}><Icon name="chevron-end" /></Button>
        </div>
        <h2 className="text-lg font-semibold">{title}</h2>
        <Input type="date" aria-label="الانتقال إلى تاريخ" value={anchor} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-9 w-40" />
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <div className="overflow-x-auto"><Tabs value={view} onChange={(v) => setView(v)} items={VIEWS} /></div>
          <Button variant={activeFilters ? "subtle" : "ghost"} size="sm" aria-expanded={showFilters} onClick={() => setShowFilters(!showFilters)}><Icon name="layers" className="size-4" />تصفية{activeFilters ? ` (${activeFilters})` : ""}</Button>
          <Button size="sm" onClick={() => setOpen({ draft: newDraft(anchor, Math.min(Math.max(Math.ceil(nowMin / 60) * 60, 8 * 60), 21 * 60)) })}><Icon name="plus" className="size-4" />إضافة</Button>
        </div>
      </div>

      {showFilters && (
        <Card className="space-y-3 p-4 text-sm">
          <div role="group" aria-label="مجالات الحياة" className="flex flex-wrap gap-1.5">
            <span className="me-1 self-center text-xs text-muted">المجالات:</span>
            {areas.map((a) => {
              const on = filters.areas.includes(a.id);
              return <button key={a.id} type="button" aria-pressed={on} onClick={() => setFilters({ ...filters, areas: on ? filters.areas.filter((x) => x !== a.id) : [...filters.areas, a.id] })} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-accent bg-accent/15 text-accent" : "border-line text-muted")}>{a.name}</button>;
            })}
          </div>
          <div role="group" aria-label="نوع النشاط" className="flex flex-wrap gap-1.5">
            <span className="me-1 self-center text-xs text-muted">النوع:</span>
            {CATEGORIES.map((c) => {
              const on = filters.categories.includes(c.value);
              return <button key={c.value} type="button" aria-pressed={on} onClick={() => setFilters({ ...filters, categories: on ? filters.categories.filter((x) => x !== c.value) : [...filters.categories, c.value] })} className={cn("rounded-full border px-2.5 py-1 text-xs", on ? "border-accent bg-accent/15 text-accent" : "border-line text-muted")}>{c.label}</button>;
            })}
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={filters.others} onChange={(e) => setFilters({ ...filters, others: e.target.checked })} />مواعيد المهام والأهداف</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={filters.hideDone} onChange={(e) => setFilters({ ...filters, hideDone: e.target.checked })} />إخفاء المنجز</label>
            {activeFilters > 0 && <button type="button" className="text-accent" onClick={() => setFilters({ areas: [], categories: [], others: true, hideDone: false })}>مسح التصفية</button>}
          </div>
        </Card>
      )}

      {!data ? null : view === "day" || view === "week" ? (
        <Card className="overflow-hidden p-0">
          <TimeGrid
            ariaLabel={view === "day" ? "جدول اليوم" : "جدول الأسبوع"}
            days={range.days}
            items={items}
            allDay={allDay}
            dayStart={settings.dayStart}
            dayEnd={settings.dayEnd}
            today={today}
            nowMin={nowMin}
            marks={prayers}
            dayLabel={(d) => (
              <button type="button" onClick={() => { setDate(d); setView("day"); }} className={cn("w-full", d === today && "text-accent")}>
                <span className="block text-[11px] text-muted">{WEEKDAY_NAMES[new Date(`${d}T12:00:00`).getDay()]}</span>
                <span className={cn("mx-auto mt-0.5 grid size-7 place-items-center rounded-full text-sm font-semibold", d === today && "bg-accent text-on-accent")}>{Number(d.slice(8))}</span>
              </button>
            )}
            onCreate={(date, start) => setOpen({ draft: newDraft(date, start) })}
            onOpen={(key) => { const o = byKey.get(key); if (o) setOpen({ occ: o }); }}
            onChange={change}
            onDropRef={drop}
          />
        </Card>
      ) : view === "month" ? (
        <MonthGrid anchor={anchor} weekStart={settings.weekStart} occ={occ} agenda={filters.others ? data.agenda : []} today={today} onDay={(d) => { setDate(d); setView("day"); }} />
      ) : view === "year" ? (
        <YearGrid year={Number(anchor.slice(0, 4))} weekStart={settings.weekStart} occ={occ} today={today} onDay={(d) => { setDate(d); setView("day"); }} />
      ) : (
        <Agenda days={range.days} occ={occ} agenda={filters.others ? data.agenda : []} today={today} onOpen={(o) => setOpen({ occ: o })} navigate={navigate} />
      )}

      {open && <ActivityDialog key={open.occ?.key ?? "new"} occurrence={open.occ} draft={open.draft} onClose={() => setOpen(null)} />}
      {move.pending && <ScopeDialog pending={move.pending} onClose={() => move.setPending(null)} />}
    </div>
  );
}

/** Asks how far moving one occurrence of a repeating activity reaches. */
export function ScopeDialog({ pending, onClose }: { pending: { o: Occurrence; date: string; start: number; end: number }; onClose: () => void }) {
  const { service } = useCalendarData(pending.date, pending.date);
  const run = async (scope: "this" | "following" | "all") => {
    const { o, date, start, end } = pending;
    await service.editOccurrence({ eventId: o.event.id, origin: o.origin }, scope === "all" ? { start, end } : { date, start, end }, scope);
    onClose();
  };
  return (
    <Dialog open onClose={onClose} title={`نقل «${pending.o.title}»`} footer={<Button variant="ghost" onClick={onClose}>إلغاء</Button>}>
      <p className="text-sm text-muted">هذا نشاط متكرر. ما الذي تريد نقله؟</p>
      <div className="grid gap-2">
        <Button variant="subtle" onClick={() => run("this")}>هذه المرة فقط</Button>
        <Button variant="subtle" onClick={() => run("following")}>هذه المرة والمرات القادمة</Button>
        <Button variant="subtle" onClick={() => run("all")}>كل السلسلة (الوقت فقط)</Button>
      </div>
      <p className="text-[11px] text-faint">المرات المنجزة سابقاً تحتفظ بأوقاتها.</p>
    </Dialog>
  );
}

/* ------------------------------- ranges -------------------------------- */
function monthStart(day: string) {
  return `${day.slice(0, 8)}01`;
}
function monthEnd(day: string) {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return `${day.slice(0, 8)}${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, "0")}`;
}
export function rangeOf(view: View, anchor: string, weekStart: number): { from: string; to: string; days: string[] } {
  if (view === "day") return { from: anchor, to: anchor, days: [anchor] };
  if (view === "week") {
    const days = weekOf(anchor, weekStart);
    return { from: days[0]!, to: days[6]!, days };
  }
  if (view === "month") {
    const from = weekStartOf(monthStart(anchor), weekStart);
    const end = monthEnd(anchor);
    const days: string[] = [];
    for (let d = from; d <= end || days.length % 7; d = addDays(d, 1)) days.push(d);
    return { from, to: days.at(-1)!, days };
  }
  if (view === "year") {
    const y = anchor.slice(0, 4);
    return { from: `${y}-01-01`, to: `${y}-12-31`, days: [] };
  }
  const days = Array.from({ length: 21 }, (_, i) => addDays(anchor, i));
  return { from: anchor, to: days.at(-1)!, days };
}
function shift(view: View, anchor: string, n: number): string {
  if (view === "day") return addDays(anchor, n);
  if (view === "week") return addDays(anchor, 7 * n);
  if (view === "agenda") return addDays(anchor, 21 * n);
  const [y, m] = anchor.split("-").map(Number) as [number, number];
  if (view === "year") return `${y + n}-01-01`;
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, "0")}-01`;
}

/* ------------------------------ month/year ------------------------------ */
function MonthGrid({ anchor, weekStart, occ, agenda, today, onDay }: { anchor: string; weekStart: number; occ: Occurrence[]; agenda: { key: string; date: string; title: string; done?: boolean }[]; today: string; onDay: (d: string) => void }) {
  const { days } = rangeOf("month", anchor, weekStart);
  const month = anchor.slice(0, 7);
  const tone = useTone();
  return (
    <Card className="overflow-hidden p-0">
      <div className="grid grid-cols-7 border-b border-line text-center text-[11px] text-muted">
        {days.slice(0, 7).map((d) => <span key={d} className="py-2">{WEEKDAY_NAMES[new Date(`${d}T12:00:00`).getDay()]}</span>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d) => {
          const list = [...occ.filter((o) => o.date === d && !o.continued).map((o) => ({ key: o.key, title: o.title, color: tone(o.event.areaId), done: o.status === "done" })), ...agenda.filter((a) => a.date === d).map((a) => ({ key: a.key, title: a.title, color: "var(--color-faint)", done: !!a.done }))];
          return (
            <button key={d} type="button" onClick={() => onDay(d)} aria-label={`${dayFmt(d, { day: "numeric", month: "long" })}: ${list.length} عناصر`} className={cn("min-h-24 border-b border-s border-line p-1.5 text-start align-top hover:bg-surface-2 sm:min-h-28", d.slice(0, 7) !== month && "opacity-45")}>
              <span className={cn("mb-1 grid size-6 place-items-center rounded-full text-xs font-semibold", d === today && "bg-accent text-on-accent")}>{Number(d.slice(8))}</span>
              <span className="block space-y-0.5">
                {list.slice(0, 3).map((x) => (
                  <span key={x.key} className={cn("flex items-center gap-1 truncate text-[10.5px]", x.done && "text-faint line-through")}>
                    <span className="size-1.5 shrink-0 rounded-full" style={{ background: x.color }} />{x.title}
                  </span>
                ))}
                {list.length > 3 && <span className="text-[10px] text-faint">+{list.length - 3}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}

function YearGrid({ year, weekStart, occ, today, onDay }: { year: number; weekStart: number; occ: Occurrence[]; today: string; onDay: (d: string) => void }) {
  const counts = new Map<string, number>();
  for (const o of occ) if (!o.continued) counts.set(o.date, (counts.get(o.date) ?? 0) + 1);
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}-01`).map((m) => {
        const { days } = rangeOf("month", m, weekStart);
        return (
          <Card key={m} className="p-3">
            <p className="mb-2 text-sm font-semibold">{dayFmt(m, { month: "long" })}</p>
            <div className="grid grid-cols-7 gap-0.5 text-center text-[10px]">
              {days.map((d) => {
                const n = counts.get(d) ?? 0;
                const inMonth = d.slice(0, 7) === m.slice(0, 7);
                return (
                  <button key={d} type="button" onClick={() => onDay(d)} disabled={!inMonth} aria-label={inMonth ? `${d}: ${n}` : undefined} className={cn("aspect-square rounded-md tabular-nums", !inMonth && "invisible", d === today && "ring-1 ring-accent")} style={inMonth && n ? { background: `color-mix(in oklab, var(--color-accent) ${Math.min(15 + n * 12, 70)}%, transparent)` } : undefined}>
                    {Number(d.slice(8))}
                  </button>
                );
              })}
            </div>
          </Card>
        );
      })}
    </div>
  );
}

function Agenda({ days, occ, agenda, today, onOpen, navigate }: { days: string[]; occ: Occurrence[]; agenda: { key: string; date: string; title: string; icon: string; path: string; done?: boolean; start?: number }[]; today: string; onOpen: (o: Occurrence) => void; navigate: (p: string) => void }) {
  const tone = useTone();
  const withItems = days.filter((d) => occ.some((o) => o.date === d) || agenda.some((a) => a.date === d));
  if (!withItems.length) return <Card><p className="py-8 text-center text-sm text-muted">لا شيء في هذه الأيام.</p></Card>;
  return (
    <Card className="divide-y divide-line/60 p-0">
      {withItems.map((d) => (
        <section key={d} className="flex gap-4 px-4 py-3" aria-label={dayFmt(d, { weekday: "long", day: "numeric", month: "long" })}>
          <div className={cn("w-16 shrink-0 text-center", d === today && "text-accent")}>
            <p className="text-[11px]">{WEEKDAY_NAMES[new Date(`${d}T12:00:00`).getDay()]}</p>
            <p className="text-xl font-semibold">{Number(d.slice(8))}</p>
          </div>
          <ul className="min-w-0 flex-1 space-y-1.5">
            {occ.filter((o) => o.date === d).map((o) => (
              <li key={o.key}>
                <button type="button" onClick={() => onOpen(o)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1 text-start text-sm hover:bg-surface-2">
                  <span className="h-6 w-1 shrink-0 rounded-full" style={{ background: tone(o.event.areaId), opacity: o.event.flex === "fixed" ? 1 : 0.55 }} />
                  <span className="w-24 shrink-0 text-xs tabular-nums text-muted">{o.start === null ? "اليوم كله" : <bdi dir="ltr">{fmt(o.start)} – {fmt(o.end! % DAY)}</bdi>}</span>
                  <span className={cn("truncate", (o.status === "done" || o.status === "skipped" || o.status === "moved") && "text-muted line-through")}>{o.title}</span>
                </button>
              </li>
            ))}
            {agenda.filter((a) => a.date === d).map((a) => (
              <li key={a.key}>
                <button type="button" onClick={() => navigate(a.path)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1 text-start text-sm text-muted hover:bg-surface-2", a.done && "line-through")}>
                  <Icon name={a.icon} className="size-4" /><span className="truncate">{a.title}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </Card>
  );
}
const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
