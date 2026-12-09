import { Badge, Button, Card, CardHeader, Checkbox, Icon, Input } from "@life-os/ui";
import { Frame, IconBubble, Progress, Ring } from "../kit";

const TASKS = [
  { t: "إرسال تقرير المشروع للعميل", p: "danger", tag: "عمل", done: true },
  { t: "تجديد اشتراك النادي", p: "warn", tag: "صحة", done: false },
  { t: "مراجعة ميزانية ديسمبر", p: "", tag: "مال", done: false },
  { t: "الاتصال بالوالدة", p: "", tag: "أسرة", done: false },
];

const HABITS = [
  { n: "صلاة الفجر في وقتها", done: true, icon: "sun" },
  { n: "قراءة 20 صفحة", done: true, icon: "book" },
  { n: "ورد القرآن", done: false, icon: "heart" },
  { n: "8 أكواب ماء", done: false, icon: "zap", count: "5/8" },
  { n: "مشي 30 دقيقة", done: false, icon: "growth" },
];

const AGENDA = [
  { time: "10:00", end: "11:00", t: "اجتماع مع فريق التصميم", kind: "event" },
  { time: "14:00", end: "16:00", t: "وقت عميق: إنهاء العرض التقديمي", kind: "block" },
  { time: "18:30", end: "19:30", t: "درس اللغة الإنجليزية", kind: "event" },
];

export function TodayScreen() {
  return (
    <Frame active="today">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">الأربعاء، 9 ديسمبر 2026 · 29 جمادى الآخرة 1448</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight">صباح الخير 👋</h1>
            <p className="mt-1 text-sm text-muted">3 مهام مهمة، اجتماعان، و5 عادات — يوم متوازن.</p>
          </div>
          <Button variant="subtle">
            <Icon name="sparkles" className="size-4" />
            خطّط يومي مع المساعد
          </Button>
        </header>

        {/* Capture bar */}
        <Card className="mb-4 p-3">
          <div className="flex items-center gap-2">
            <Input placeholder="التقط أي شيء: مهمة، فكرة، ملاحظة… «اتصل بأحمد غداً !1» أو «فكرة: تطبيق للوصفات»" className="border-0 bg-surface-2" />
            <Button size="icon" className="size-11"><Icon name="plus" /></Button>
          </div>
        </Card>

        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader title="أولويات اليوم" icon="tasks" action={<span className="text-xs text-muted">1 / 4 منجزة</span>} />
            <Progress value={25} className="mb-3" />
            <ul>
              {TASKS.map((t) => (
                <li key={t.t} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-2">
                  <Checkbox checked={t.done} onChange={() => {}} label={t.t} />
                  <span className={t.done ? "flex-1 text-sm text-faint line-through" : "flex-1 text-sm"}>{t.t}</span>
                  <Badge>#{t.tag}</Badge>
                  {t.p && <span className={t.p === "danger" ? "size-2 rounded-full bg-danger" : "size-2 rounded-full bg-warn"} />}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="جدول اليوم" icon="calendar" action={<span className="text-xs text-accent">التقويم</span>} />
            <ol className="relative space-y-3 border-s border-line ps-4">
              {AGENDA.map((a) => (
                <li key={a.t} className="relative">
                  <span className={a.kind === "event" ? "absolute -start-[21px] top-1.5 size-2.5 rounded-full bg-accent ring-4 ring-surface" : "absolute -start-[21px] top-1.5 size-2.5 rounded-full border-2 border-accent bg-surface ring-4 ring-surface"} />
                  <p className="text-xs text-muted">{a.time} – {a.end}</p>
                  <p className="text-sm font-medium">{a.t}</p>
                </li>
              ))}
            </ol>
          </Card>

          <Card>
            <CardHeader title="عادات اليوم" icon="habits" action={<Ring value={40} size={34}>2/5</Ring>} />
            <ul className="space-y-1">
              {HABITS.map((h) => (
                <li key={h.n} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                  <IconBubble icon={h.icon} className={h.done ? "" : "bg-surface-2 text-muted"} />
                  <span className="flex-1 text-sm">{h.n}</span>
                  {h.count ? (
                    <span className="text-xs font-medium text-accent">{h.count}</span>
                  ) : (
                    <Checkbox checked={h.done} onChange={() => {}} label={h.n} />
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card>
            <CardHeader title="أهداف في التركيز" icon="goals" />
            {[
              { t: "قراءة 24 كتاباً في 2026", v: 9, of: 24 },
              { t: "إطلاق المتجر الإلكتروني", v: 62, of: 100, pct: true },
              { t: "خسارة 6 كغ بشكل صحي", v: 4, of: 6 },
            ].map((g) => (
              <div key={g.t} className="mb-4 last:mb-0">
                <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                  <span>{g.t}</span>
                  <span className="text-xs text-muted">{g.pct ? `${g.v}%` : `${g.v} / ${g.of}`}</span>
                </div>
                <Progress value={(g.v / g.of) * 100} />
              </div>
            ))}
          </Card>

          <Card>
            <CardHeader title="يومياتك" icon="edit" />
            <p className="mb-3 text-sm leading-relaxed text-muted">كيف تشعر الآن؟</p>
            <div className="mb-4 flex justify-between">
              {["😞", "😕", "😐", "🙂", "😄"].map((e, i) => (
                <span key={e} className={i === 3 ? "grid size-10 place-items-center rounded-xl bg-accent/15 text-xl ring-2 ring-accent" : "grid size-10 place-items-center rounded-xl bg-surface-2 text-xl opacity-60"}>{e}</span>
              ))}
            </div>
            <div className="rounded-xl bg-surface-2 p-3 text-sm text-muted">
              <Icon name="quote" className="mb-1 size-4 text-accent" />
              ما الشيء الذي أنت ممتن له اليوم؟
            </div>
          </Card>
        </div>
      </div>
    </Frame>
  );
}
