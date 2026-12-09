import { Button, Card, cn, Icon, Tabs } from "@life-os/ui";
import { Frame, WEEK } from "../kit";

const START = 7, END = 22, HOUR = 44;
const top = (t: number) => (t - START) * HOUR;

type Ev = { day: number; from: number; to: number; t: string; kind: "event" | "block" | "routine" };
const EVENTS: Ev[] = [
  { day: 1, from: 9, to: 10.5, t: "مكالمة مع المورّد", kind: "event" },
  { day: 1, from: 14, to: 16, t: "وقت عميق: صفحات المتجر", kind: "block" },
  { day: 2, from: 10, to: 11, t: "اجتماع الفريق الأسبوعي", kind: "event" },
  { day: 3, from: 8.5, to: 9, t: "روتين الصباح", kind: "routine" },
  { day: 3, from: 15, to: 17.5, t: "وقت عميق: العرض التقديمي", kind: "block" },
  { day: 4, from: 8.5, to: 9, t: "روتين الصباح", kind: "routine" },
  { day: 4, from: 10, to: 11, t: "اجتماع فريق التصميم", kind: "event" },
  { day: 4, from: 14, to: 16, t: "وقت عميق: إنهاء العرض", kind: "block" },
  { day: 4, from: 18.5, to: 19.5, t: "درس الإنجليزية", kind: "event" },
  { day: 5, from: 11, to: 12, t: "موعد الطبيب", kind: "event" },
  { day: 6, from: 16, to: 19, t: "زيارة العائلة", kind: "event" },
];

const PRAYERS = [
  { n: "الظهر", t: 12.5 },
  { n: "العصر", t: 14.9 },
  { n: "المغرب", t: 17.0 },
  { n: "العشاء", t: 18.4 },
];

export function CalendarScreen() {
  return (
    <Frame active="calendar">
      <div className="mx-auto max-w-7xl">
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold tracking-tight">ديسمبر 2026</h1>
          <span className="text-sm text-muted">5 – 11 ديسمبر</span>
          <div className="flex gap-1">
            <Button variant="ghost" size="icon"><Icon name="chevron-start" /></Button>
            <Button variant="subtle" size="sm">اليوم</Button>
            <Button variant="ghost" size="icon"><Icon name="chevron-end" /></Button>
          </div>
          <div className="ms-auto flex items-center gap-2">
            <Tabs value="week" onChange={() => {}} items={[{ value: "day", label: "يوم" }, { value: "week", label: "أسبوع" }, { value: "month", label: "شهر" }]} />
            <Button><Icon name="plus" className="size-4" />حدث</Button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[1fr_240px]">
          <Card className="overflow-hidden p-0">
            {/* Day headers */}
            <div className="grid grid-cols-[52px_repeat(7,1fr)] border-b border-line">
              <span />
              {WEEK.map((d) => (
                <div key={d.n} className={cn("py-2 text-center", d.today && "text-accent")}>
                  <p className="text-[11px] text-muted">{d.d}</p>
                  <p className={cn("mx-auto mt-0.5 grid size-7 place-items-center rounded-full text-sm font-semibold", d.today && "bg-accent text-on-accent")}>{d.n}</p>
                </div>
              ))}
            </div>
            {/* All-day tasks row */}
            <div className="grid grid-cols-[52px_repeat(7,1fr)] border-b border-line bg-surface-2/50 text-[11px]">
              <span className="py-1.5 text-center text-faint">مهام</span>
              {[[], ["تقرير المشروع"], [], [], ["تجديد النادي", "ميزانية ديسمبر"], ["اتصل بأحمد"], []].map((tasks, i) => (
                <div key={i} className="space-y-1 border-s border-line p-1">
                  {tasks.map((t) => (
                    <div key={t} className="flex items-center gap-1 truncate rounded-md bg-surface px-1.5 py-0.5"><span className="size-2.5 shrink-0 rounded-[3px] border border-faint" />{t}</div>
                  ))}
                </div>
              ))}
            </div>
            {/* Grid */}
            <div className="relative grid grid-cols-[52px_repeat(7,1fr)]" style={{ height: (END - START) * HOUR }}>
              <div className="relative">
                {Array.from({ length: END - START }, (_, i) => (
                  <span key={i} className="absolute end-2 -translate-y-1/2 text-[10px] text-faint" style={{ top: i * HOUR }}>{i ? `${START + i}:00` : ""}</span>
                ))}
              </div>
              {WEEK.map((d, di) => (
                <div key={d.n} className={cn("relative border-s border-line", d.today && "bg-accent/[0.03]")}>
                  {Array.from({ length: END - START }, (_, i) => (
                    <span key={i} className="absolute inset-x-0 border-t border-line/60" style={{ top: i * HOUR }} />
                  ))}
                  {PRAYERS.map((p) => (
                    <span key={p.n} className="absolute inset-x-0 border-t border-dashed border-warn/50" style={{ top: top(p.t) }}>
                      {di === 6 && <span className="absolute -top-2 start-1 rounded bg-surface px-1 text-[9px] text-warn">{p.n}</span>}
                    </span>
                  ))}
                  {EVENTS.filter((e) => e.day === di).map((e) => (
                    <div
                      key={e.t + e.from}
                      className={cn(
                        "absolute inset-x-1 overflow-hidden rounded-lg px-2 py-1 text-[11px] leading-tight",
                        e.kind === "event" && "bg-accent text-on-accent",
                        e.kind === "block" && "border border-accent/40 bg-accent/10 text-accent",
                        e.kind === "routine" && "bg-surface-2 text-muted",
                      )}
                      style={{ top: top(e.from) + 1, height: (e.to - e.from) * HOUR - 2 }}
                    >
                      <p className="font-medium">{e.t}</p>
                      {e.to - e.from >= 1 && <p className="opacity-80">{Math.floor(e.from)}:{e.from % 1 ? "30" : "00"}</p>}
                    </div>
                  ))}
                  {d.today && (
                    <span className="absolute inset-x-0 z-10 border-t-2 border-danger" style={{ top: top(11.4) }}>
                      <span className="absolute -start-1 -top-[5px] size-2 rounded-full bg-danger" />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <div className="space-y-4">
            <Card>
              <p className="mb-3 text-sm font-semibold">غير مجدولة</p>
              <p className="mb-3 text-xs text-muted">اسحب مهمة إلى التقويم لحجز وقت لها.</p>
              <ul className="space-y-2 text-sm">
                {["اختيار مزود الدفع", "كتابة وصف 10 منتجات", "ترتيب ملفات الضرائب"].map((t) => (
                  <li key={t} className="flex cursor-grab items-center gap-2 rounded-xl border border-line px-3 py-2">
                    <Icon name="more" className="size-4 text-faint" />{t}
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <p className="mb-3 text-sm font-semibold">المفتاح</p>
              <ul className="space-y-2 text-xs text-muted">
                <li className="flex items-center gap-2"><span className="size-3 rounded bg-accent" />موعد / حدث</li>
                <li className="flex items-center gap-2"><span className="size-3 rounded border border-accent/40 bg-accent/10" />وقت محجوز لمهمة</li>
                <li className="flex items-center gap-2"><span className="size-3 rounded bg-surface-2" />روتين</li>
                <li className="flex items-center gap-2"><span className="h-0 w-3 border-t border-dashed border-warn" />أوقات الصلاة (اختياري)</li>
              </ul>
            </Card>
            <Card className="bg-accent/5">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="sparkles" className="size-4" />المساعد</p>
              <p className="text-xs leading-relaxed text-muted">لديك 3 ساعات فارغة الخميس صباحاً. أحجزها لـ «ربط الدفع والشحن»؟</p>
            </Card>
          </div>
        </div>
      </div>
    </Frame>
  );
}
