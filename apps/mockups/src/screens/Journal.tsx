import { Card, CardHeader, cn, Icon, PageHeader } from "@life-os/ui";
import { Frame } from "../kit";

const MOODS = ["😞", "😕", "😐", "🙂", "😄"];
const LAST14 = [3, 4, 3, 2, 4, 5, 4, 3, 4, 4, 2, 3, 4, 4]; // oldest → newest

export function JournalScreen() {
  // time flows right→left in RTL: newest point on the left
  const w = 260, h = 80;
  const pts = LAST14.map((v, i) => [w - (i / (LAST14.length - 1)) * w, h - ((v - 1) / 4) * (h - 12) - 6] as const);
  const path = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  return (
    <Frame active="journal">
      <div className="mx-auto max-w-6xl">
        <PageHeader title="اليوميات" subtitle="الأربعاء، 9 ديسمبر 2026 · مساءً" />
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Card>
              <div className="grid gap-6 sm:grid-cols-2">
                <div>
                  <p className="mb-3 text-sm font-semibold">المزاج</p>
                  <div className="flex justify-between gap-1">
                    {MOODS.map((m, i) => (
                      <span key={m} className={cn("grid size-11 place-items-center rounded-xl text-2xl", i === 3 ? "bg-accent/15 ring-2 ring-accent" : "bg-surface-2 opacity-50")}>{m}</span>
                    ))}
                  </div>
                </div>
                <div>
                  <p className="mb-3 text-sm font-semibold">الطاقة</p>
                  <div className="flex h-11 items-end gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <span key={n} className={cn("flex-1 rounded-md", n <= 3 ? "bg-accent" : "bg-surface-2")} style={{ height: `${30 + n * 14}%` }} />
                    ))}
                  </div>
                </div>
              </div>
              <div className="mt-5 flex flex-wrap gap-1.5">
                {["نوم جيد", "رياضة", "عمل مكثف", "وقت مع العائلة", "+ وسم"].map((t, i) => (
                  <span key={t} className={cn("rounded-full px-3 py-1 text-xs", i < 2 || i === 3 ? "bg-accent/10 text-accent" : "border border-dashed border-line text-muted")}>{t}</span>
                ))}
              </div>
            </Card>

            {[
              { q: "ما الذي أنت ممتن له اليوم؟", a: "لمكالمة طويلة مع الوالدة، ولأن العرض التقديمي أُرسل في وقته رغم ضغط الصباح." },
              { q: "ما أهم ما تعلمته؟", a: "أن تقسيم المهمة الكبيرة إلى ثلاث كتل زمنية جعلها أخف بكثير مما توقعت." },
              { q: "ماذا ستفعل بشكل مختلف غداً؟", a: "" },
            ].map((p) => (
              <Card key={p.q}>
                <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Icon name="quote" className="size-4 text-accent" />{p.q}</p>
                {p.a ? <p className="text-[15px] leading-8">{p.a}</p> : <p className="text-[15px] leading-8 text-faint">اكتب هنا…</p>}
              </Card>
            ))}

            <Card>
              <p className="mb-2 text-sm font-semibold">كتابة حرة</p>
              <p className="text-[15px] leading-8 text-muted">
                اليوم كان مزدحماً لكنه مرضٍ. لاحظت أني أكثر تركيزاً بعد المشي…
              </p>
            </Card>
          </div>

          <div className="space-y-4">
            <Card>
              <CardHeader title="ديسمبر 2026" icon="calendar" />
              <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-faint">
                {["س", "ح", "ن", "ث", "ر", "خ", "ج"].map((d) => <span key={d}>{d}</span>)}
              </div>
              <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs">
                {Array.from({ length: 35 }, (_, i) => {
                  const day = i - 2; // 1 Dec 2026 is a Tuesday; week starts Saturday
                  const written = day >= 1 && day <= 9 && ![4, 6].includes(day);
                  return (
                    <span key={i} className={cn("grid aspect-square place-items-center rounded-lg", day < 1 || day > 31 ? "opacity-0" : "", day === 9 && "bg-accent font-semibold text-on-accent", written && day !== 9 && "bg-accent/15 text-accent")}>
                      {day}
                    </span>
                  );
                })}
              </div>
              <p className="mt-3 text-xs text-muted">7 أيام كتابة هذا الشهر · سلسلة 3 أيام</p>
            </Card>

            <Card>
              <CardHeader title="المزاج — آخر 14 يوماً" icon="trend" />
              <svg viewBox={`0 0 ${w} ${h}`} className="w-full overflow-visible">
                {[1, 3, 5].map((v) => {
                  const y = h - ((v - 1) / 4) * (h - 12) - 6;
                  return <line key={v} x1={0} x2={w} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} />;
                })}
                <path d={path} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
                <circle cx={pts.at(-1)![0]} cy={pts.at(-1)![1]} r={4} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
              </svg>
              <div className="mt-2 flex justify-between text-[10px] text-faint"><span>26 نوفمبر</span><span>اليوم</span></div>
            </Card>

            <Card className="bg-accent/5">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="sparkles" className="size-4" />نمط لاحظه المساعد</p>
              <p className="text-xs leading-relaxed text-muted">في الأيام التي سجلت فيها «رياضة»، كان مزاجك أعلى بنقطة تقريباً.</p>
            </Card>
          </div>
        </div>
      </div>
    </Frame>
  );
}
