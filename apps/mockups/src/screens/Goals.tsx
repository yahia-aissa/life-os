import { Badge, Button, Card, cn, Icon, PageHeader } from "@life-os/ui";
import { Frame, IconBubble, Progress } from "../kit";

const AREAS = [
  { n: "الكل", icon: "layers", c: 7 },
  { n: "الإيمان والروح", icon: "heart", c: 2 },
  { n: "الصحة", icon: "zap", c: 1 },
  { n: "العمل", icon: "work", c: 2 },
  { n: "الأسرة", icon: "users", c: 1 },
  { n: "المال", icon: "wallet", c: 0 },
  { n: "التعلم", icon: "learning", c: 1 },
];

const GOALS = [
  {
    area: "التعلم", icon: "learning", t: "قراءة 24 كتاباً في 2026", due: "31 ديسمبر", pct: 38, status: "متأخر قليلاً", tone: "warn",
    krs: [["كتب منجزة", "9 / 24"], ["صفحات هذا الشهر", "180 / 400"]], links: "عادة واحدة · 3 ملاحظات",
  },
  {
    area: "الصحة", icon: "zap", t: "خسارة 6 كغ بشكل صحي", due: "مارس 2027", pct: 67, status: "على المسار", tone: "accent",
    krs: [["الوزن المفقود", "4 / 6 كغ"], ["أيام التمرين / أسبوع", "3 / 4"]], links: "عادتان · 6 مهام",
  },
  {
    area: "الإيمان والروح", icon: "heart", t: "ختم القرآن مرتين هذا العام", due: "31 ديسمبر", pct: 85, status: "على المسار", tone: "accent",
    krs: [["الأجزاء المقروءة", "51 / 60"]], links: "عادة واحدة",
  },
];

export function GoalsScreen() {
  return (
    <Frame active="goals">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          title="الأهداف والمشاريع"
          subtitle="من الرؤية إلى المهمة القادمة — كل شيء مترابط."
          action={<Button><Icon name="plus" className="size-4" />هدف جديد</Button>}
        />

        <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
          {AREAS.map((a, i) => (
            <span key={a.n} className={cn("flex shrink-0 items-center gap-2 rounded-xl border px-3 py-2 text-sm", i === 0 ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted")}>
              <Icon name={a.icon} className="size-4" />
              {a.n}
              <span className={cn("text-[11px]", i === 0 ? "opacity-80" : "text-faint")}>{a.c}</span>
            </span>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          {/* Featured goal with projects */}
          <Card className="lg:col-span-2">
            <div className="mb-4 flex items-start gap-3">
              <IconBubble icon="work" />
              <div className="flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold">إطلاق المتجر الإلكتروني</h2>
                  <Badge tone="accent">على المسار</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">العمل · الموعد: 31 يناير 2027 · «لماذا؟» دخل إضافي مستقر وحرية في الوقت</p>
              </div>
              <span className="text-2xl font-bold text-accent">62%</span>
            </div>
            <Progress value={62} className="mb-5 h-2" />

            <p className="mb-2 text-xs font-semibold text-muted">النتائج الرئيسية</p>
            <div className="mb-5 grid gap-2 sm:grid-cols-3">
              {[["منتجات مرفوعة", "38 / 50", 76], ["صفحات جاهزة", "5 / 8", 62], ["طلبات تجريبية", "2 / 10", 20]].map(([k, v, p]) => (
                <div key={String(k)} className="rounded-xl bg-surface-2 p-3">
                  <p className="text-[11px] text-muted">{k}</p>
                  <p className="mt-1 text-sm font-semibold">{v}</p>
                  <Progress value={Number(p)} className="mt-2 h-1 bg-line" />
                </div>
              ))}
            </div>

            <p className="mb-2 text-xs font-semibold text-muted">المشاريع</p>
            <ul className="divide-y divide-line/60">
              {[
                { t: "تصوير المنتجات", tasks: "12 / 12", pct: 100, s: "منجز" },
                { t: "تصميم الهوية والصفحات", tasks: "9 / 14", pct: 64, s: "قيد العمل" },
                { t: "ربط الدفع والشحن", tasks: "1 / 7", pct: 14, s: "التالي" },
              ].map((p) => (
                <li key={p.t} className="flex items-center gap-3 py-3">
                  <span className={cn("size-2.5 rounded-full", p.pct === 100 ? "bg-accent" : p.pct > 20 ? "bg-warn" : "bg-line")} />
                  <span className="flex-1 text-sm font-medium">{p.t}</span>
                  <span className="text-xs text-muted">{p.tasks} مهمة</span>
                  <Progress value={p.pct} className="w-24" />
                  <Badge>{p.s}</Badge>
                </li>
              ))}
            </ul>
            <div className="mt-3 rounded-xl border border-dashed border-line p-3 text-sm">
              <span className="text-muted">الخطوة التالية: </span>
              <b>اختيار مزود الدفع الإلكتروني</b>
              <span className="text-muted"> · مهمة · غداً</span>
            </div>
          </Card>

          <div className="space-y-4">
            {GOALS.map((g) => (
              <Card key={g.t}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <Badge><Icon name={g.icon} className="size-3" />{g.area}</Badge>
                  <Badge tone={g.tone as "warn" | "accent"}>{g.status}</Badge>
                </div>
                <p className="font-semibold">{g.t}</p>
                <div className="my-3 flex items-center gap-3">
                  <Progress value={g.pct} className="flex-1" tone={g.tone === "warn" ? "warn" : "accent"} />
                  <span className="text-xs font-semibold">{g.pct}%</span>
                </div>
                <ul className="space-y-1 text-xs">
                  {g.krs.map(([k, v]) => (
                    <li key={k} className="flex justify-between"><span className="text-muted">{k}</span><span className="font-medium">{v}</span></li>
                  ))}
                </ul>
                <p className="mt-3 border-t border-line pt-2 text-[11px] text-faint">{g.links} · حتى {g.due}</p>
              </Card>
            ))}
          </div>
        </div>
      </div>
    </Frame>
  );
}
