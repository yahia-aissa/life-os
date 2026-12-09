import { Card, CardHeader, cn, Icon, PageHeader, Tabs } from "@life-os/ui";
import { Frame, Stat } from "../kit";

// oldest → newest (12 weeks)
const TASKS_WEEKLY = [11, 14, 9, 16, 18, 13, 17, 20, 15, 19, 18, 23];
const HABIT_RATE = [62, 65, 58, 70, 72, 69, 75, 74, 71, 78, 74, 81];
const AREAS = [
  { n: "العمل", v: 38, icon: "work" },
  { n: "التعلم", v: 18, icon: "learning" },
  { n: "الإيمان والروح", v: 16, icon: "heart" },
  { n: "الصحة", v: 12, icon: "zap" },
  { n: "الأسرة", v: 10, icon: "users" },
  { n: "المال", v: 6, icon: "wallet" },
];

export function AnalyticsScreen() {
  const max = Math.max(...TASKS_WEEKLY);
  const w = 520, h = 150, pad = 8;
  const pts = HABIT_RATE.map((v, i) => [w - pad - (i / (HABIT_RATE.length - 1)) * (w - pad * 2), h - ((v - 50) / 50) * (h - 20) - 10] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  return (
    <Frame active="analytics">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          title="التحليلات"
          subtitle="كيف تتقدم فعلاً — بالأرقام، لا بالإحساس."
          action={<Tabs value="q" onChange={() => {}} items={[{ value: "w", label: "أسبوع" }, { value: "m", label: "شهر" }, { value: "q", label: "3 أشهر" }, { value: "y", label: "سنة" }]} />}
        />

        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat icon="tasks" label="مهام منجزة" value="193" delta="متوسط 16 أسبوعياً" />
          <Stat icon="flame" label="التزام العادات" value="71%" delta="+19 نقطة منذ سبتمبر" />
          <Stat icon="goals" label="تقدم الأهداف" value="58%" delta="3 على المسار · 1 متأخر" />
          <Stat icon="edit" label="متوسط المزاج" value="3.8 / 5" delta="أعلى في أيام الرياضة" />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="المهام المنجزة أسبوعياً — آخر 12 أسبوعاً" icon="chart" />
            <div className="flex h-40 items-end gap-2 border-b border-line">
              {TASKS_WEEKLY.map((v, i) => (
                <div key={i} className="group relative flex h-full flex-1 flex-col items-center justify-end">
                  {i === TASKS_WEEKLY.length - 1 && <span className="mb-1 text-[11px] font-semibold">{v}</span>}
                  <div className={cn("w-full rounded-t-[4px]", i === TASKS_WEEKLY.length - 1 ? "bg-accent" : "bg-accent/45")} style={{ height: `${(v / max) * 85}%` }} />
                </div>
              ))}
            </div>
            <div className="mt-2 flex justify-between text-[10px] text-faint"><span>سبتمبر</span><span>هذا الأسبوع</span></div>
          </Card>

          <Card>
            <CardHeader title="نسبة الالتزام بالعادات (%) — آخر 12 أسبوعاً" icon="trend" />
            <svg viewBox={`0 0 ${w} ${h}`} className="h-40 w-full overflow-visible">
              {[50, 75, 100].map((v) => {
                const y = h - ((v - 50) / 50) * (h - 20) - 10;
                return (
                  <g key={v}>
                    <line x1={0} x2={w} y1={y} y2={y} stroke="var(--line)" />
                    <text x={w} y={y - 4} textAnchor="end" fontSize={10} fill="var(--faint)">{v}</text>
                  </g>
                );
              })}
              <path d={line} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" />
              <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={4.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
              <text x={pts.at(-1)![0] + 8} y={pts.at(-1)![1] - 8} fontSize={11} fontWeight={600} fill="var(--ink)">81%</text>
            </svg>
            <div className="mt-2 flex justify-between text-[10px] text-faint"><span>سبتمبر</span><span>هذا الأسبوع</span></div>
          </Card>

          <Card>
            <CardHeader title="أين ذهب وقتك وانتباهك؟ (% من النشاط)" icon="layers" />
            <ul className="space-y-3">
              {AREAS.map((a) => (
                <li key={a.n} className="flex items-center gap-3 text-sm">
                  <Icon name={a.icon} className="size-4 text-muted" />
                  <span className="w-28">{a.n}</span>
                  <div className="h-2.5 flex-1 rounded-full bg-surface-2">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(a.v / 38) * 100}%` }} />
                  </div>
                  <span className="w-9 text-end text-xs font-medium">{a.v}%</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="border-accent/30 bg-accent/5">
            <CardHeader title="اكتشافات المساعد" icon="sparkles" />
            <ul className="space-y-3 text-sm leading-7">
              <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />أكثر أيامك إنتاجية: <b>الثلاثاء</b> (متوسط 5 مهام). أقلها: الخميس.</li>
              <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />الأيام التي تبدأ بروتين الصباح كاملاً تُنجز فيها <b>ضعف</b> المهام تقريباً.</li>
              <li className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" />«المال» أقل مجال يحظى بانتباهك (6%) رغم أن لديك هدفاً مالياً مؤجلاً.</li>
            </ul>
          </Card>
        </div>
      </div>
    </Frame>
  );
}
