import { addDays, dayToDate, formatTime, localDate, WEEKDAY_NAMES, weekDays } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { Button, Card, cn, Icon, Select, Tabs } from "@life-os/ui";
import { useEffect, useState } from "react";
import { EventDialog, type EventDraft } from "./EventDialog";
import { useCalendarData } from "./hooks";
import { ALGERIAN_CITIES, nextPrayer, PRAYER_LABEL, prayerTimes, type PrayerName } from "./prayer";
import { cityOf, layoutDay, occurrences } from "./service";
import type { Occurrence } from "./types";

const HOUR = 48; // px per hour
const PRAYERS: PrayerName[] = ["fajr", "dhuhr", "asr", "maghrib", "isha"];

function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);
  return now;
}

export function CalendarPage() {
  const today = localDate();
  const [anchor, setAnchor] = useState(today);
  const [mode, setMode] = useState<"day" | "week">(() => (typeof window !== "undefined" && window.innerWidth < 768 ? "day" : "week"));
  const days = mode === "week" ? weekDays(anchor) : [anchor];
  const { service, data, settings } = useCalendarData(days[0]!, days.at(-1)!);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const now = useNow();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  if (!data) return null;

  const city = cityOf(settings);
  const occ = occurrences(data.events, days[0]!, days.at(-1)!);
  const start = Math.floor(Math.min(settings.dayStart, ...occ.filter((o) => o.event.start !== null).map((o) => o.event.start!)) / 60) * 60;
  const end = Math.ceil(Math.max(settings.dayEnd, ...occ.filter((o) => o.event.end !== null).map((o) => o.event.end!)) / 60) * 60;
  const hours = Array.from({ length: (end - start) / 60 }, (_, i) => start + i * 60);
  const top = (m: number) => ((m - start) / 60) * HOUR;

  const newDraft = (date: string, startMin: number | null, kind: EventDraft["kind"] = "event"): EventDraft => ({
    title: "", date, start: startMin, end: startMin === null ? null : startMin + 60, kind, notes: "", repeat: { type: "none" },
  });
  const edit = (o: Occurrence) => setDraft({ ...o.event, end: o.event.end });

  const monthLabel = new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { month: "long", year: "numeric" }).format(dayToDate(anchor));
  const rangeLabel = mode === "week"
    ? `${Number(days[0]!.slice(8))} – ${Number(days[6]!.slice(8))} ${new Intl.DateTimeFormat("ar-DZ", { month: "long" }).format(dayToDate(days[6]!))}`
    : new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { weekday: "long", day: "numeric", month: "long" }).format(dayToDate(anchor));
  const step = mode === "week" ? 7 : 1;
  const todayPrayers = prayerTimes(today, city);
  const next = nextPrayer(todayPrayers, nowMin);

  return (
    <div className="mx-auto max-w-7xl">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{monthLabel}</h1>
        <span className="text-sm text-muted">{rangeLabel}</span>
        <div className="flex gap-1">
          <Button variant="ghost" size="icon" aria-label="السابق" onClick={() => setAnchor(addDays(anchor, -step))}><Icon name="chevron-start" /></Button>
          <Button variant="subtle" size="sm" onClick={() => setAnchor(today)}>اليوم</Button>
          <Button variant="ghost" size="icon" aria-label="التالي" onClick={() => setAnchor(addDays(anchor, step))}><Icon name="chevron-end" /></Button>
        </div>
        <div className="ms-auto flex items-center gap-2">
          <Tabs value={mode} onChange={setMode} items={[{ value: "day", label: "يوم" }, { value: "week", label: "أسبوع" }]} />
          <Button onClick={() => setDraft(newDraft(anchor, Math.min(Math.max(Math.ceil(nowMin / 60) * 60, 8 * 60), 21 * 60)))}><Icon name="plus" className="size-4" />حدث</Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_250px]">
        <Card className="overflow-hidden p-0">
          <div className="grid border-b border-line" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0,1fr))` }}>
            <span />
            {days.map((d) => (
              <button key={d} type="button" onClick={() => { setAnchor(d); setMode("day"); }} className={cn("py-2 text-center", d === today && "text-accent")}>
                <p className="text-[11px] text-muted">{WEEKDAY_NAMES[dayToDate(d).getDay()]}</p>
                <p className={cn("mx-auto mt-0.5 grid size-7 place-items-center rounded-full text-sm font-semibold", d === today && "bg-accent text-on-accent")}>{Number(d.slice(8))}</p>
              </button>
            ))}
          </div>

          {/* All-day row: tasks due (from other modules via the kernel agenda) and all-day events */}
          <div className="grid border-b border-line bg-surface-2/50 text-[11px]" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0,1fr))` }}>
            <span className="py-1.5 text-center text-faint">اليوم كله</span>
            {days.map((d) => (
              <div key={d} className="min-h-8 space-y-1 border-s border-line p-1">
                {occ.filter((o) => o.date === d && o.event.start === null).map((o) => (
                  <button key={o.event.id} type="button" onClick={() => edit(o)} className="block w-full truncate rounded-md bg-accent px-1.5 py-0.5 text-start text-on-accent">{o.event.title}</button>
                ))}
                {data.agenda.filter((a) => a.date === d && a.start === undefined).map((a) => (
                  <AppLink key={a.key} to={a.path} className={cn("flex items-center gap-1 truncate rounded-md bg-surface px-1.5 py-0.5", a.done && "text-faint line-through")}>
                    <span className={cn("size-2.5 shrink-0 rounded-[3px] border", a.done ? "border-accent bg-accent" : "border-faint")} />
                    {a.title}
                  </AppLink>
                ))}
              </div>
            ))}
          </div>

          <div className="relative grid" style={{ gridTemplateColumns: `52px repeat(${days.length}, minmax(0,1fr))`, height: hours.length * HOUR }}>
            <div className="relative">
              {hours.map((h, i) => i > 0 && (
                <span key={h} className="absolute end-2 -translate-y-1/2 text-[10px] text-faint" style={{ top: i * HOUR }}>{formatTime(h)}</span>
              ))}
            </div>
            {days.map((d, di) => {
              const dayOcc = occ.filter((o) => o.date === d && o.event.start !== null);
              const layout = layoutDay(dayOcc);
              const prayers = settings.showPrayers ? prayerTimes(d, city) : null;
              return (
                <div
                  key={d}
                  className={cn("relative border-s border-line", d === today && "bg-accent/[0.03]")}
                  onClick={(e) => {
                    if (e.target !== e.currentTarget) return;
                    const y = e.nativeEvent.offsetY;
                    const m = start + Math.floor((y / HOUR) * 2) * 30;
                    setDraft(newDraft(d, m));
                  }}
                >
                  {hours.map((h, i) => <span key={h} className="pointer-events-none absolute inset-x-0 border-t border-line/60" style={{ top: i * HOUR }} />)}
                  {prayers && PRAYERS.filter((p) => prayers[p] >= start && prayers[p] <= end).map((p) => (
                    <span key={p} className="pointer-events-none absolute inset-x-0 border-t border-dashed border-warn/60" style={{ top: top(prayers[p]) }}>
                      {(di === days.length - 1) && <span className="absolute -top-2 start-1 rounded bg-surface px-1 text-[9px] text-warn">{PRAYER_LABEL[p]} {formatTime(prayers[p])}</span>}
                    </span>
                  ))}
                  {dayOcc.map((o) => {
                    const pos = layout.get(o)!;
                    const h = ((o.event.end! - o.event.start!) / 60) * HOUR;
                    return (
                      <button
                        key={o.event.id}
                        type="button"
                        onClick={() => edit(o)}
                        className={cn(
                          "absolute overflow-hidden rounded-lg px-2 py-1 text-start text-[11px] leading-tight shadow-sm transition-transform hover:z-10 hover:scale-[1.02]",
                          o.event.kind === "event" ? "bg-accent text-on-accent" : "border border-accent/40 bg-[color-mix(in_oklab,var(--accent)_12%,var(--surface))] text-accent",
                        )}
                        style={{ top: top(o.event.start!) + 1, height: Math.max(h - 2, 20), insetInlineStart: `calc(${(pos.lane / pos.lanes) * 100}% + 3px)`, width: `calc(${100 / pos.lanes}% - 6px)` }}
                      >
                        <p className="font-medium">{o.event.title}</p>
                        {h >= 36 && <p className="opacity-80">{formatTime(o.event.start!)} – {formatTime(o.event.end!)}</p>}
                      </button>
                    );
                  })}
                  {d === today && nowMin >= start && nowMin <= end && (
                    <span className="pointer-events-none absolute inset-x-0 z-10 border-t-2 border-danger" style={{ top: top(nowMin) }}>
                      <span className="absolute -start-1 -top-[5px] size-2 rounded-full bg-danger" />
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </Card>

        <div className="space-y-4">
          {settings.showPrayers && (
            <Card>
              <p className="mb-3 flex items-center justify-between text-sm font-semibold">
                <span>مواقيت الصلاة اليوم</span>
                <span className="text-[11px] font-normal text-muted">{city.name}</span>
              </p>
              <ul className="space-y-1.5 text-sm">
                {(["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as PrayerName[]).map((p) => (
                  <li key={p} className={cn("flex justify-between rounded-lg px-2 py-1", next.name === p && next.at < 1440 && "bg-warn/10 font-semibold text-warn")}>
                    <span>{PRAYER_LABEL[p]}</span>
                    <span className="tabular-nums">{formatTime(todayPrayers[p])}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-muted">
                القادمة: <b className="text-ink">{PRAYER_LABEL[next.name]}</b> بعد {Math.floor((next.at - nowMin) / 60) > 0 ? `${Math.floor((next.at - nowMin) / 60)} س و ` : ""}{(next.at - nowMin) % 60} د
              </p>
            </Card>
          )}
          <Card>
            <p className="mb-3 text-sm font-semibold">الإعدادات</p>
            <label className="mb-3 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={settings.showPrayers} onChange={(e) => service.saveSettings({ showPrayers: e.target.checked })} className="size-4 accent-[var(--accent)]" />
              إظهار أوقات الصلاة
            </label>
            <Select value={settings.cityId} onChange={(e) => service.saveSettings({ cityId: e.target.value })} aria-label="المدينة">
              {ALGERIAN_CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <p className="mt-2 text-[11px] leading-relaxed text-faint">الحساب محلي دون إنترنت: الفجر 18°، العشاء 17°، العصر بظل المثل (وزارة الشؤون الدينية).</p>
          </Card>
          <Card>
            <p className="mb-3 text-sm font-semibold">المفتاح</p>
            <ul className="space-y-2 text-xs text-muted">
              <li className="flex items-center gap-2"><span className="size-3 rounded bg-accent" />موعد / حدث</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded border border-accent/40 bg-accent/10" />وقت محجوز لعمل</li>
              <li className="flex items-center gap-2"><span className="size-3 rounded-[3px] border border-faint" />مهمة مستحقة</li>
              {settings.showPrayers && <li className="flex items-center gap-2"><span className="h-0 w-3 border-t border-dashed border-warn" />وقت صلاة</li>}
            </ul>
            <p className="mt-3 text-[11px] text-faint">انقر على أي خانة فارغة لإضافة حدث في ذلك الوقت.</p>
          </Card>
        </div>
      </div>
      {draft && <EventDialog key={draft.id ?? `${draft.date}-${draft.start}`} draft={draft} onClose={() => setDraft(null)} />}
    </div>
  );
}
