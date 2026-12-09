import { Badge, Button, Card, CardHeader, cn, Icon, PageHeader, Tabs } from "@life-os/ui";
import { Frame, Progress, Ring } from "../kit";

const READING = [
  { t: "العادات الذرية", a: "جيمس كلير", p: 142, of: 320, hue: 170 },
  { t: "فن اللامبالاة", a: "مارك مانسون", p: 61, of: 270, hue: 30 },
];

export function LearningScreen() {
  return (
    <Frame active="learning">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          title="التعلم والقراءة"
          subtitle="ما تقرؤه وتتعلمه، مربوط بأهدافك وملاحظاتك."
          action={<div className="flex gap-2"><Tabs value="all" onChange={() => {}} items={[{ value: "all", label: "الكل" }, { value: "books", label: "الكتب" }, { value: "courses", label: "الدورات" }, { value: "skills", label: "المهارات" }]} /><Button><Icon name="plus" className="size-4" />إضافة</Button></div>}
        />

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="أقرأ الآن" icon="book" />
            <div className="grid gap-4 sm:grid-cols-2">
              {READING.map((b) => (
                <div key={b.t} className="flex gap-4 rounded-2xl bg-surface-2 p-4">
                  <div className="flex h-28 w-20 shrink-0 items-end rounded-lg p-2 text-[11px] font-bold leading-tight text-white shadow-md" style={{ background: `linear-gradient(160deg, oklch(0.55 0.1 ${b.hue}), oklch(0.35 0.08 ${b.hue}))` }}>
                    {b.t}
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="font-semibold">{b.t}</p>
                    <p className="text-xs text-muted">{b.a}</p>
                    <div className="mt-auto">
                      <div className="mb-1 flex justify-between text-[11px] text-muted"><span>ص {b.p} من {b.of}</span><span>{Math.round((b.p / b.of) * 100)}%</span></div>
                      <Progress value={(b.p / b.of) * 100} className="bg-line" />
                      <Button size="sm" variant="subtle" className="mt-3 w-full bg-surface"><Icon name="clock" className="size-3.5" />سجّل جلسة قراءة</Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Card>

          <Card>
            <CardHeader title="هدف القراءة 2026" icon="goals" />
            <div className="flex items-center gap-4">
              <Ring value={37.5} size={84} stroke={8}><span className="text-lg">9</span></Ring>
              <div className="text-sm leading-7 text-muted">
                <p><b className="text-ink">9</b> من 24 كتاباً</p>
                <p>تحتاج <b className="text-warn">15</b> كتاباً في 3 أسابيع</p>
                <p className="text-xs">← اقتراح: تعديل الهدف إلى 12</p>
              </div>
            </div>
          </Card>

          <Card className="lg:col-span-2">
            <CardHeader title="المهارات" icon="growth" />
            <ul className="divide-y divide-line/60">
              {[
                { s: "اللغة الإنجليزية", lvl: 3, from: "B1", to: "B2", h: 42, next: "درس الخميس 18:30" },
                { s: "التصميم بـ Figma", lvl: 4, from: "متقدم", to: "خبير", h: 120, next: "دورة: أنظمة التصميم" },
                { s: "البرمجة بمساعدة الذكاء الاصطناعي", lvl: 2, from: "مبتدئ", to: "متوسط", h: 14, next: "بناء Life OS 🙂" },
                { s: "التسويق عبر الإعلانات", lvl: 3, from: "متوسط", to: "متقدم", h: 35, next: "تحليل حملة نوفمبر" },
              ].map((x) => (
                <li key={x.s} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="min-w-40 flex-1 text-sm font-medium">{x.s}</span>
                  <div className="flex gap-1" aria-label={`المستوى ${x.lvl} من 5`}>
                    {[1, 2, 3, 4, 5].map((n) => <span key={n} className={cn("h-2 w-5 rounded-full", n <= x.lvl ? "bg-accent" : "bg-surface-2")} />)}
                  </div>
                  <span className="w-24 text-xs text-muted">{x.from} ← {x.to}</span>
                  <span className="w-16 text-xs text-muted">{x.h} ساعة</span>
                  <Badge>{x.next}</Badge>
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="اقتباسات محفوظة" icon="quote" />
            <figure className="rounded-xl bg-surface-2 p-3">
              <blockquote className="text-sm leading-7">«لست بحاجة إلى المزيد من قوة الإرادة، بل إلى بيئة أفضل.»</blockquote>
              <figcaption className="mt-2 flex items-center justify-between text-[11px] text-muted"><span>العادات الذرية · ص 98</span><span className="text-accent">↗ ملاحظة</span></figcaption>
            </figure>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              {[["على الرف", "14"], ["منجزة", "9"], ["دورات", "2"]].map(([k, v]) => (
                <div key={k} className="rounded-xl border border-line py-2"><p className="text-lg font-bold">{v}</p><p className="text-[11px] text-muted">{k}</p></div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </Frame>
  );
}
