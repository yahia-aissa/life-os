import { localDate } from "@life-os/kernel";
import { useAreas, useLiveQuery } from "@life-os/kernel/react";
import { BarChart, Card, LineChart, Stat } from "@life-os/ui";
import { signals } from "./engine";
import { useGoalsService, type GoalsData } from "./hooks";
import { monthName } from "./periods";
import { average, completionsByMonth, progressByMonth, report } from "./query";
import { STATUSES } from "./types";
import { SectionTitle } from "./ui";

const monthLabel = (key: string) => monthName(Number(key.slice(5, 7)));

/** Real numbers only: completion rate and average active progress stay separate; no overall "life score". */
export function ReportsView({ data, onOpen }: { data: GoalsData; onOpen: (id: string) => void }) {
  const service = useGoalsService();
  const { areaOf } = useAreas();
  const { goals, engine } = data;
  const r = report(goals, engine);
  const log = useLiveQuery(() => service.progressLog.list(), [service, goals]);
  const reviews = useLiveQuery(() => service.listReviews(), [service, goals]);
  const year = localDate().slice(0, 4);
  const live = goals.filter((g) => !g.deletedAt && !g.archivedAt);
  const doneThisYear = live.filter((g) => g.status === "done" && (g.completion?.at ?? g.updatedAt).startsWith(year));
  const attention = live.filter((g) => { const s = signals(g); return s.overdue || s.blocked || s.needsReview || s.stale; });

  const areaIds = [...new Set(live.filter((g) => g.status !== "cancelled").map((g) => g.areaId ?? ""))];
  const byArea = areaIds.map((id) => {
    const list = live.filter((g) => (g.areaId ?? "") === id && g.status !== "cancelled");
    return { id, name: areaOf(id || null)?.name ?? "بلا مجال", total: list.length, done: list.filter((g) => g.status === "done").length, avg: average(list.filter((g) => g.status === "active").map((g) => engine.progress(g).value)) };
  }).sort((a, b) => b.total - a.total);

  const comparison = (reviews ?? []).slice(0, 8).map((rv) => {
    const counted = rv.snapshot.filter((s) => s.status !== "cancelled" && s.status !== "idea");
    return { id: rv.id, label: rv.periodLabel, planned: counted.length, done: counted.filter((s) => s.status === "done").length, avg: average(counted.map((s) => s.progress)) };
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="check" label="نسبة الإكمال" value={r.completionRate === null ? "—" : `${r.completionRate}%`} delta="المكتملة ÷ المخطط لها (بلا الأفكار والملغاة)" tone="sky" />
        <Stat icon="gauge" label="متوسط تقدم النشطة" value={r.activeAvg === null ? "—" : `${r.activeAvg}%`} delta={`من ${r.measurableActive} أهداف قابلة للقياس`} />
        <Stat icon="flag" label={`إنجازات ${year}`} value={doneThisYear.length} />
        <Stat icon="archive" label="مؤرشفة" value={r.archived} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <SectionTitle title="الأهداف حسب الحالة" />
          <BarChart ariaLabel="عدد الأهداف حسب الحالة" data={STATUSES.map((s) => ({ label: s.label, value: r.byStatus[s.value] }))} />
        </Card>
        <Card>
          <SectionTitle title="الإنجازات الشهرية" hint="أهداف اكتملت في كل شهر" />
          <BarChart ariaLabel="الأهداف المكتملة شهرياً" data={completionsByMonth(goals).map((m) => ({ label: monthLabel(m.key), value: m.count }))} />
        </Card>
        <Card>
          <SectionTitle title="التقدم عبر الزمن" hint="متوسط آخر قيمة مسجلة لكل هدف في الشهر" />
          {log ? <LineChart ariaLabel="متوسط التقدم الشهري" min={0} max={100} data={progressByMonth(log).map((m) => ({ label: monthLabel(m.key), value: m.value, display: m.value === null ? undefined : `${m.value}%` }))} /> : null}
        </Card>
        <Card>
          <SectionTitle title="حسب المجالات" />
          {byArea.length === 0 ? <p className="text-xs text-muted">لا بيانات.</p> : (
            <table className="w-full text-sm">
              <thead><tr className="text-[11px] text-muted"><th className="pb-2 text-start font-normal">المجال</th><th className="pb-2 font-normal">الأهداف</th><th className="pb-2 font-normal">مكتملة</th><th className="pb-2 font-normal">تقدم النشطة</th></tr></thead>
              <tbody>
                {byArea.map((a) => (
                  <tr key={a.id || "none"} className="border-t border-line/60"><td className="py-1.5">{a.name}</td><td className="text-center tabular-nums">{a.total}</td><td className="text-center tabular-nums">{a.done}</td><td className="text-center tabular-nums">{a.avg === null ? "—" : `${a.avg}%`}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card>
          <SectionTitle title="مقارنة الفترات" hint="من المراجعات المحفوظة" />
          {comparison.length === 0 ? <p className="text-xs text-muted">راجع فتراتك لتظهر المقارنة هنا.</p> : (
            <table className="w-full text-sm">
              <thead><tr className="text-[11px] text-muted"><th className="pb-2 text-start font-normal">الفترة</th><th className="pb-2 font-normal">مخطط</th><th className="pb-2 font-normal">مكتمل</th><th className="pb-2 font-normal">متوسط التقدم</th></tr></thead>
              <tbody>
                {comparison.map((c) => (
                  <tr key={c.id} className="border-t border-line/60"><td className="py-1.5">{c.label}</td><td className="text-center tabular-nums">{c.planned}</td><td className="text-center tabular-nums">{c.done}</td><td className="text-center tabular-nums">{c.avg === null ? "—" : `${c.avg}%`}</td></tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
        <Card>
          <SectionTitle title="تحتاج إلى انتباه" />
          {attention.length === 0 ? <p className="text-xs text-muted">لا شيء.</p> : (
            <ul className="space-y-1.5 text-sm">{attention.slice(0, 10).map((g) => <li key={g.id}><button type="button" className="hover:text-accent" onClick={() => onOpen(g.id)}>{g.title}</button></li>)}</ul>
          )}
          {doneThisYear.length > 0 && (
            <>
              <p className="mb-1.5 mt-4 text-xs font-semibold text-muted">إنجازات {year}</p>
              <ul className="space-y-1 text-sm">{doneThisYear.slice(0, 10).map((g) => <li key={g.id}><button type="button" className="hover:text-accent" onClick={() => onOpen(g.id)}>✓ {g.title}</button></li>)}</ul>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
