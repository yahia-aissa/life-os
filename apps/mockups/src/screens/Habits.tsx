import { Badge, Button, Card, CardHeader, Checkbox, cn, Icon, PageHeader } from "@life-os/ui";
import { Frame, IconBubble, Ring, seeded, WEEK } from "../kit";

const GROUPS = [
  {
    name: "الصباح",
    icon: "sun",
    items: [
      { n: "صلاة الفجر في وقتها", meta: "يومياً", streak: 34, done: true, icon: "sun", last: [1, 1, 1, 1, 1, 1, 1] },
      { n: "أذكار الصباح", meta: "يومياً", streak: 12, done: true, icon: "heart", last: [1, 1, 0, 1, 1, 1, 1] },
      { n: "تمارين 15 دقيقة", meta: "4 مرات أسبوعياً · 2/4", streak: 3, done: false, icon: "zap", last: [1, 0, 1, 0, 0, 1, 0] },
    ],
  },
  {
    name: "طوال اليوم",
    icon: "clock",
    items: [
      { n: "شرب الماء", meta: "8 أكواب يومياً", streak: 6, count: [5, 8], icon: "zap", last: [1, 1, 1, 1, 0, 1, 1] },
      { n: "قراءة 20 صفحة", meta: "يومياً · مرتبطة بهدف «24 كتاباً»", streak: 21, done: true, icon: "book", last: [1, 1, 1, 1, 1, 1, 1] },
      { n: "بدون هاتف بعد 11 ليلاً", meta: "عادة للتخلي · يومياً", streak: 2, done: false, icon: "moon", last: [0, 1, 0, 0, 1, 1, 0] },
    ],
  },
];

export function HabitsScreen() {
  return (
    <Frame active="habits">
      <div className="mx-auto max-w-6xl">
        <PageHeader
          title="العادات والروتين"
          subtitle="ما تكرره كل يوم يصنع من تكون."
          action={<Button><Icon name="plus" className="size-4" />عادة جديدة</Button>}
        />

        {/* Week strip */}
        <div className="mb-5 grid grid-cols-7 gap-2">
          {WEEK.map((d) => (
            <div key={d.n} className={cn("flex flex-col items-center gap-2 rounded-2xl border py-3", d.today ? "border-accent bg-accent/5" : "border-line bg-surface")}>
              <span className={cn("text-[11px]", d.today ? "font-semibold text-accent" : "text-muted")}>{d.d}</span>
              <Ring value={d.pct} size={36}>{d.n}</Ring>
            </div>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {GROUPS.map((g) => (
              <Card key={g.name} className="p-3">
                <div className="mb-1 flex items-center gap-2 px-2 pt-1 text-xs font-semibold text-muted">
                  <Icon name={g.icon} className="size-4" />
                  {g.name}
                </div>
                <ul>
                  {g.items.map((h) => (
                    <li key={h.n} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-surface-2">
                      <IconBubble icon={h.icon} className={h.done || h.count ? "" : "bg-surface-2 text-muted"} />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium">{h.n}</p>
                        <p className="text-[11px] text-muted">{h.meta}</p>
                      </div>
                      <div className="hidden items-center gap-1 sm:flex" aria-label="آخر 7 أيام">
                        {h.last.map((v, i) => (
                          <span key={i} className={cn("size-2 rounded-full", v ? "bg-accent" : "bg-line")} />
                        ))}
                      </div>
                      <span className="flex w-12 items-center justify-end gap-0.5 text-xs font-semibold text-warn">
                        <Icon name="flame" className="size-3.5" />
                        {h.streak}
                      </span>
                      {h.count ? (
                        <div className="flex items-center gap-1">
                          <button className="grid size-7 place-items-center rounded-lg bg-surface-2 text-sm">−</button>
                          <span className="w-9 text-center text-xs font-semibold text-accent">{h.count[0]}/{h.count[1]}</span>
                          <button className="grid size-7 place-items-center rounded-lg bg-accent text-sm text-on-accent">+</button>
                        </div>
                      ) : (
                        <Checkbox checked={!!h.done} onChange={() => {}} label={h.n} />
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            ))}

            <Card>
              <CardHeader
                title="سجل «قراءة 20 صفحة» — آخر 6 أشهر"
                icon="book"
                action={<div className="flex gap-4 text-xs text-muted"><span>أطول سلسلة <b className="text-ink">34</b></span><span>الالتزام <b className="text-ink">86%</b></span></div>}
              />
              <div className="grid grid-flow-col grid-rows-7 gap-[3px]">
                {Array.from({ length: 26 * 7 }, (_, i) => {
                  const r = seeded(i);
                  const level = i > 26 * 7 - 4 ? 0 : r < 0.12 ? 0 : r < 0.3 ? 1 : r < 0.6 ? 2 : 3;
                  return (
                    <span
                      key={i}
                      className="aspect-square rounded-[3px]"
                      style={{ background: level === 0 ? "var(--surface-2)" : `color-mix(in oklab, var(--accent) ${[0, 35, 65, 100][level]}%, var(--surface))` }}
                    />
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-between text-[11px] text-muted">
                <span>يونيو</span>
                <div className="flex items-center gap-1">
                  أقل
                  {[0, 35, 65, 100].map((p) => (
                    <span key={p} className="size-2.5 rounded-[3px]" style={{ background: p ? `color-mix(in oklab, var(--accent) ${p}%, var(--surface))` : "var(--surface-2)" }} />
                  ))}
                  أكثر
                </div>
                <span>ديسمبر</span>
              </div>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader title="روتين الصباح" icon="sun" action={<Badge>25 دقيقة</Badge>} />
              <ol className="space-y-2">
                {[
                  ["صلاة الفجر", "10 د", true],
                  ["أذكار الصباح", "5 د", true],
                  ["كوب ماء + تمارين خفيفة", "15 د", false],
                  ["مراجعة أولويات اليوم", "5 د", false],
                ].map(([t, m, d], i) => (
                  <li key={String(t)} className="flex items-center gap-3 text-sm">
                    <span className={cn("grid size-6 place-items-center rounded-full text-[11px] font-semibold", d ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>
                      {d ? <Icon name="check" className="size-3.5" /> : i + 1}
                    </span>
                    <span className={cn("flex-1", d && "text-faint line-through")}>{t}</span>
                    <span className="text-xs text-muted">{m}</span>
                  </li>
                ))}
              </ol>
              <Button className="mt-4 w-full"><Icon name="arrow-out" className="size-4" />متابعة الروتين</Button>
            </Card>

            <Card>
              <CardHeader title="هذا الأسبوع" icon="trend" />
              <div className="flex items-center gap-4">
                <Ring value={81} size={72} stroke={7}><span className="text-base">81%</span></Ring>
                <div className="text-sm leading-relaxed text-muted">
                  <p><b className="text-ink">29</b> من 36 تسجيلاً</p>
                  <p>أفضل من الأسبوع الماضي بـ <b className="text-accent">+7%</b></p>
                </div>
              </div>
              <p className="mt-4 rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">
                <Icon name="sparkles" className="mb-1 size-4 text-accent" />
                «التمارين» تتعثر يومي الإثنين والأربعاء — جرّب نقلها إلى المساء في هذين اليومين.
              </p>
            </Card>
          </div>
        </div>
      </div>
    </Frame>
  );
}
