import { addDays, formatTime, localDate, type WidgetProps } from "@life-os/kernel";
import { AppLink, useLiveQuery } from "@life-os/kernel/react";
import { Button, Card, CardHeader, cn, Icon } from "@life-os/ui";
import { useState } from "react";
import { ActivityDialog } from "./ActivityDialog";
import { useCalendarData, useNow, useTick } from "./hooks";
import { PRAYER_LABEL, prayerTimes, type PrayerName } from "./prayer";
import { DAY, freeSlots, hm, isRunning } from "./schedule";
import { cityOf } from "./service";
import { TimerCard } from "./TimeView";
import type { Occurrence } from "./types";
import { useTone } from "./ui";

/**
 * Today's program — the same calendar data (editing here is editing the
 * calendar): what's on now and next, free time, prayers, tasks due, the timer,
 * and blocks that passed without a status (do again later, move, or leave).
 */
export function TodayScheduleWidget({ date }: Partial<WidgetProps>) {
  const realToday = localDate();
  // the home page's chosen day (ADR-0022); "now" is the real time only on today itself
  const today = date ?? realToday;
  const { service, data, settings } = useCalendarData(today, today);
  const entries = useLiveQuery(() => service.listEntries(addDays(today, -1), today), [service, today]);
  const tick = useTick((entries ?? []).some((e) => isRunning(e)));
  const now = useNow();
  const nowMin = today === realToday ? now.getHours() * 60 + now.getMinutes() : today < realToday ? DAY : -1;
  const tone = useTone();
  const [open, setOpen] = useState<Occurrence | null>(null);
  if (!data) return null;

  const timed = data.occ.filter((o) => o.start !== null).sort((a, b) => a.start! - b.start!);
  const current = timed.filter((o) => o.start! <= nowMin && Math.min(o.end!, DAY) > nowMin && o.status !== "moved" && o.status !== "skipped");
  const next = timed.find((o) => o.start! > nowMin && o.status !== "moved" && o.status !== "skipped");
  const unmarked = timed.filter((o) => o.event.kind === "block" && o.event.flex !== "open" && !o.continued && o.status === "planned" && Math.min(o.end!, DAY) <= nowMin);
  const upcoming = timed.filter((o) => Math.min(o.end!, DAY) > nowMin && o.status !== "moved");
  const prayers = settings.showPrayers ? (["fajr", "dhuhr", "asr", "maghrib", "isha"] as PrayerName[]).map((p) => ({ name: p, at: prayerTimes(today, cityOf(settings))[p] })).filter((p) => p.at >= nowMin) : [];
  const free = freeSlots(data.occ, today, Math.max(settings.dayStart, Math.ceil(nowMin / 15) * 15), settings.dayEnd, 30);
  const due = data.agenda.filter((a) => a.date === today && !a.done);

  type Row = { key: string; at: number; end?: number; title: string; kind: "occ" | "prayer"; o?: Occurrence };
  const rows: Row[] = [...upcoming.map((o) => ({ key: o.key, at: o.start!, end: o.end!, title: o.title, kind: "occ" as const, o })), ...prayers.map((p) => ({ key: p.name, at: p.at, title: `صلاة ${PRAYER_LABEL[p.name]}`, kind: "prayer" as const }))].sort((a, b) => a.at - b.at);

  return (
    <Card>
      <CardHeader title={today === realToday ? "برنامج اليوم" : "برنامج هذا اليوم"} icon="calendar" action={<AppLink to="/calendar?tab=planner" className="text-xs text-accent">البرنامج</AppLink>} />

      {(current.length > 0 || next) && (
        <div className="mb-3 grid gap-2 sm:grid-cols-2">
          {current.map((o) => (
            <button key={o.key} type="button" onClick={() => setOpen(o)} className="rounded-2xl border border-accent/40 bg-accent/10 p-3 text-start">
              <span className="text-[11px] text-accent">الآن · حتى {formatTime(Math.min(o.end!, DAY) % DAY)}</span>
              <span className="block truncate font-semibold">{o.title}</span>
            </button>
          ))}
          {next && (
            <button type="button" onClick={() => setOpen(next)} className="rounded-2xl border border-line p-3 text-start hover:bg-surface-2">
              <span className="text-[11px] text-muted">التالي · {formatTime(next.start!)} (بعد {hm(next.start! - nowMin)})</span>
              <span className="block truncate font-semibold">{next.title}</span>
            </button>
          )}
        </div>
      )}

      {entries && today === realToday && <div className="mb-3"><TimerCard entries={entries} now={tick} compact /></div>}

      {unmarked.length > 0 && (
        <div className="mb-3 rounded-2xl bg-surface-2 p-3">
          <p className="mb-2 text-xs font-semibold">أوقات مضت — كيف سارت؟</p>
          <ul className="space-y-1.5">
            {unmarked.slice(0, 4).map((o) => (
              <li key={o.key} className="flex flex-wrap items-center gap-1.5 text-sm">
                <span className="min-w-0 flex-1 truncate">{o.title}</span>
                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => service.setStatus({ ...o, eventId: o.event.id }, "done", o.event.ref ? [o.event.ref] : [])}>نُفذ</Button>
                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => { const slot = free.find((s) => s.end - s.start >= o.end! - o.start!); if (slot) void service.reschedule(o, today, slot.start, slot.start + (o.end! - o.start!)); else void service.reschedule(o, addDays(today, 1), o.start, o.end); }}>لاحقاً</Button>
                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => service.setStatus({ ...o, eventId: o.event.id }, "skipped")}>تركه</Button>
              </li>
            ))}
          </ul>
          <p className="mt-1 text-[10px] text-faint">«لاحقاً» ينقله إلى أول وقت متاح اليوم، أو إلى الغد.</p>
        </div>
      )}

      {rows.length === 0 && due.length === 0 ? (
        <p className="py-3 text-center text-sm text-muted">لا شيء آخر في برنامج اليوم.</p>
      ) : (
        <ol className="relative space-y-2.5 border-s border-line ps-4">
          {rows.slice(0, 8).map((r) => (
            <li key={r.key} className="relative">
              <span className={cn("absolute -start-[21px] top-1.5 size-2.5 rounded-full ring-4 ring-surface", r.kind === "prayer" && "bg-warn")} style={r.o ? { background: r.o.event.flex === "fixed" ? tone(r.o.event.areaId) : "var(--color-surface)", border: `2px solid ${tone(r.o.event.areaId)}` } : undefined} />
              {r.o ? (
                <button type="button" onClick={() => setOpen(r.o!)} className="w-full text-start">
                  <span className="text-xs tabular-nums text-muted"><bdi dir="ltr">{formatTime(r.at)}{r.end ? ` – ${formatTime(r.end % DAY)}` : ""}</bdi></span>
                  <span className={cn("block text-sm font-medium", r.o.status === "done" && "text-muted line-through")}>{r.title}</span>
                </button>
              ) : (
                <>
                  <span className="text-xs tabular-nums text-muted">{formatTime(r.at)}</span>
                  <span className="block text-sm text-warn">{r.title}</span>
                </>
              )}
            </li>
          ))}
        </ol>
      )}

      {(free.length > 0 || due.length > 0) && (
        <div className="mt-3 space-y-2 border-t border-line pt-3 text-xs">
          {free.length > 0 && <p className="text-muted"><Icon name="sun" className="me-1 inline size-3.5" />وقت متاح: {free.slice(0, 3).map((s, i) => <span key={s.start}>{i > 0 && "، "}<bdi dir="ltr">{formatTime(s.start)}–{formatTime(s.end)}</bdi></span>)}</p>}
          {due.length > 0 && (
            <p className="text-muted"><Icon name="tasks" className="me-1 inline size-3.5" />مستحق اليوم: {due.slice(0, 4).map((a) => a.title).join("، ")}{due.length > 4 ? "…" : ""}</p>
          )}
        </div>
      )}
      {open && <ActivityDialog key={open.key} occurrence={open} onClose={() => setOpen(null)} />}
    </Card>
  );
}
