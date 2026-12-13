import { addDays, localDate, WEEKDAY_NAMES, type Metric } from "@life-os/kernel";
import { useAreas, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { BarChart, Card, CardHeader, EmptyState, Icon, LineChart, PageHeader, Signed, Stat, Tabs, type ChartPoint, type Tone } from "@life-os/ui";
import { useState } from "react";
import { areaShares, bestWeekday, biggestChanges, buckets, previousPeriod, type Range } from "./logic";

const KEY_METRICS = ["tasks-done", "habits-rate", "goals-progress", "journal-mood", "focus-hours", "learning-hours"];
/** Same tint per area everywhere in the app (Today tiles use the same families). */
const TONES: Record<string, Tone> = { "tasks-done": "amber", "habits-rate": "violet", "goals-progress": "sky", "journal-mood": "rose" };

export function fmt(m: Pick<Metric, "value" | "format" | "suffix">): string {
  if (m.value === null) return "—";
  switch (m.format) {
    case "percent": return `${m.value}%`;
    case "hours": return `${m.value} س`;
    // "3.8 / 5" is Latin-digit maths: isolate it left-to-right so RTL text doesn't flip it to "5 / 3.8"
    case "score": return m.suffix ? `\u2066${m.value} ${m.suffix}\u2069` : String(m.value);
    default: return String(m.value);
  }
}

export function AnalyticsPage() {
  const kernel = useKernel();
  const { areas, areaOf } = useAreas();
  const [range, setRange] = useState<Range>("quarter");
  const today = localDate();

  const data = useLiveQuery(async () => {
    const b = buckets(range, today);
    const prev = previousPeriod(b.from, b.to);
    const days28 = Array.from({ length: 28 }, (_, i) => addDays(today, i - 28));
    // one batched call: every module reads its data once for all ranges
    const ranges = [{ from: b.from, to: b.to }, prev, ...b.buckets, ...days28.map((d) => ({ from: d, to: d }))];
    const reports = await kernel.metricsMany(ranges);
    const [current, previous] = reports as [(typeof reports)[0], (typeof reports)[0]];
    const series = b.buckets.map((bucket, i) => ({ bucket, report: reports[2 + i]! }));
    const last28 = days28.map((date, i) => ({ date, report: reports[2 + b.buckets.length + i]! }));
    return { current, previous, series, last28 };
  }, [kernel, range, today]);

  if (!data) return <div className="mx-auto max-w-6xl"><PageHeader title="التحليلات" subtitle="يحسب…" /></div>;

  const metric = (id: string) => data.current.metrics.find((m) => m.id === id);
  const seriesOf = (id: string): ChartPoint[] =>
    data.series.map(({ bucket, report }) => {
      const m = report.metrics.find((x) => x.id === id);
      return { label: bucket.label, value: m?.value ?? null, display: m ? fmt(m) : undefined };
    });
  const hasAny = data.current.metrics.some((m) => m.value !== null && m.value !== 0);
  const shares = areaShares(data.current.metrics);
  const { up, down } = biggestChanges(data.current.metrics, data.previous.metrics);
  const best = bestWeekday(data.last28.map(({ date, report }) => ({ date, value: report.metrics.find((m) => m.id === "tasks-done")?.value ?? null })));
  const goalsAreas = new Set(Object.keys(metric("goals-progress")?.byArea ?? {}));
  const neglected = areas.filter((a) => goalsAreas.has(a.id) && (shares[a.id] ?? 0) < 8);

  const insights: string[] = [];
  if (best) insights.push(`أكثر أيامك إنجازاً للمهام: ${WEEKDAY_NAMES[best.weekday]} (متوسط ${best.avg.toFixed(1)} مهمة). خطط لأصعب المهام فيه.`);
  if (up) insights.push(`أكبر تحسن: «${up.metric.label}» من ${fmt({ ...up.metric, value: up.previous })} إلى ${fmt(up.metric)} مقارنة بالفترة السابقة.`);
  if (down) insights.push(`يحتاج انتباهاً: «${down.metric.label}» تغيّر من ${fmt({ ...down.metric, value: down.previous })} إلى ${fmt(down.metric)}.`);
  for (const a of neglected) insights.push(`لديك هدف في «${a.name}» لكنه يحظى بأقل من 8% من نشاطك.`);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="التحليلات"
        subtitle="كيف تتقدم فعلاً — بالأرقام، لا بالإحساس."
        action={<Tabs value={range} onChange={setRange} items={[{ value: "week", label: "أسبوع" }, { value: "month", label: "شهر" }, { value: "quarter", label: "3 أشهر" }, { value: "year", label: "سنة" }]} />}
      />
      {!hasAny ? (
        <Card><EmptyState icon="chart" title="لا بيانات كافية بعد" hint="استخدم المهام والعادات واليوميات بضعة أيام، وستظهر هنا الصورة الكاملة." /></Card>
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            {KEY_METRICS.map((id) => metric(id)).filter((m): m is Metric & { moduleId: string } => !!m).map((m) => {
              const p = data.previous.metrics.find((x) => x.id === m.id);
              const d = m.value !== null && p?.value != null ? m.value - p.value : null;
              const good = d !== null && (m.higherIsBetter === false ? d < 0 : d > 0);
              return (
                <Stat key={m.id} icon={m.icon} label={m.label} value={fmt(m)} tone={TONES[m.id] ?? "glass"}
                  delta={d !== null && Math.abs(d) >= (m.format === "score" || m.format === "hours" ? 0.05 : 0.5) ? <span className={TONES[m.id] ? "font-semibold" : good ? "text-accent" : "text-warn"}><Signed value={d} digits={m.format === "score" || m.format === "hours" ? 1 : 0} /> عن الفترة السابقة</span> : "دون تغيير يذكر"} />
              );
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader title="المهام المنجزة" icon="chart" />
              <BarChart data={seriesOf("tasks-done")} ariaLabel="المهام المنجزة لكل فترة" />
            </Card>
            <Card>
              <CardHeader title="نسبة الالتزام بالعادات (%)" icon="trend" />
              <LineChart data={seriesOf("habits-rate")} min={0} max={100} ariaLabel="نسبة الالتزام بالعادات لكل فترة" />
            </Card>
            <Card>
              <CardHeader title="متوسط المزاج (من 5)" icon="heart" />
              <LineChart data={seriesOf("journal-mood")} min={1} max={5} ariaLabel="متوسط المزاج لكل فترة" />
            </Card>
            <Card>
              <CardHeader title="أين ذهب نشاطك؟ (% حسب مجال الحياة)" icon="layers" />
              {Object.keys(shares).length === 0 ? (
                <p className="text-sm text-muted">اربط العادات والأهداف بمجالات الحياة لتظهر هنا.</p>
              ) : (
                <ul className="space-y-3">
                  {Object.entries(shares).sort((a, b) => b[1] - a[1]).map(([id, v]) => {
                    const area = areaOf(id);
                    return (
                      <li key={id} className="flex items-center gap-3 text-sm">
                        <Icon name={area?.icon ?? "layers"} className="size-4 text-muted" />
                        <span className="w-28 truncate">{area?.name ?? id}</span>
                        <div className="h-2.5 flex-1 rounded-full bg-surface-2"><div className="h-full rounded-full bg-accent" style={{ width: `${v}%` }} /></div>
                        <span className="w-10 text-end text-xs font-medium">{v}%</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
            <Card className="border-accent/30 bg-accent/5">
              <CardHeader title="ملاحظات من بياناتك" icon="sparkles" />
              {insights.length === 0 ? <p className="text-sm text-muted">لا أنماط واضحة بعد — استمر في التسجيل.</p> : (
                <ul className="space-y-3 text-sm leading-7">
                  {insights.map((t) => <li key={t} className="flex gap-2"><span className="mt-2.5 size-1.5 shrink-0 rounded-full bg-accent" />{t}</li>)}
                </ul>
              )}
            </Card>
            <Card>
              <CardHeader title="كل الأرقام" icon="layers" />
              <table className="w-full text-sm">
                <thead><tr className="text-xs text-muted"><th className="pb-2 text-start font-normal">المقياس</th><th className="pb-2 text-end font-normal">الفترة</th><th className="pb-2 text-end font-normal">السابقة</th></tr></thead>
                <tbody className="divide-y divide-line/60">
                  {data.current.metrics.map((m) => {
                    const p = data.previous.metrics.find((x) => x.id === m.id);
                    return (
                      <tr key={m.id}>
                        <td className="py-1.5">{m.label}</td>
                        <td className="py-1.5 text-end font-medium tabular-nums">{fmt(m)}</td>
                        <td className="py-1.5 text-end text-muted tabular-nums">{p ? fmt(p) : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
