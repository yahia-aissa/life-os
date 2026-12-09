import { formatTime, localDate } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { Card, CardHeader, cn } from "@life-os/ui";
import { useCalendarData } from "./hooks";
import { PRAYER_LABEL, prayerTimes, type PrayerName } from "./prayer";
import { cityOf, occurrences } from "./service";

type Row = { key: string; start: number; end?: number; title: string; kind: "event" | "block" | "prayer" };

export function TodayScheduleWidget() {
  const today = localDate();
  const { data, settings } = useCalendarData(today, today);
  if (!data) return null;
  const now = new Date();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const rows: Row[] = occurrences(data.events, today, today)
    .filter((o) => o.event.start !== null)
    .map((o) => ({ key: o.event.id, start: o.event.start!, end: o.event.end!, title: o.event.title, kind: o.event.kind }));
  if (settings.showPrayers) {
    const t = prayerTimes(today, cityOf(settings));
    (["fajr", "dhuhr", "asr", "maghrib", "isha"] as PrayerName[]).forEach((p) => rows.push({ key: p, start: t[p], title: `صلاة ${PRAYER_LABEL[p]}`, kind: "prayer" }));
  }
  rows.sort((a, b) => a.start - b.start);
  const upcoming = rows.filter((r) => (r.end ?? r.start + 20) >= nowMin);

  return (
    <Card>
      <CardHeader title="جدول اليوم" icon="calendar" action={<AppLink to="/calendar" className="text-xs text-accent">التقويم</AppLink>} />
      {upcoming.length === 0 ? (
        <p className="py-4 text-center text-sm text-muted">لا شيء آخر في جدول اليوم.</p>
      ) : (
        <ol className="relative space-y-3 border-s border-line ps-4">
          {upcoming.slice(0, 6).map((r) => (
            <li key={r.key} className="relative">
              <span className={cn(
                "absolute -start-[21px] top-1.5 size-2.5 rounded-full ring-4 ring-surface",
                r.kind === "event" && "bg-accent",
                r.kind === "block" && "border-2 border-accent bg-surface",
                r.kind === "prayer" && "bg-warn",
              )} />
              <p className="text-xs text-muted tabular-nums">{formatTime(r.start)}{r.end ? ` – ${formatTime(r.end)}` : ""}</p>
              <p className={cn("text-sm", r.kind === "prayer" ? "text-warn" : "font-medium")}>{r.title}</p>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
