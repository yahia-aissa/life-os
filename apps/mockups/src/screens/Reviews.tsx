import { Badge, Button, Card, cn, Icon } from "@life-os/ui";
import { Frame, Stat } from "../kit";

const STEPS = ["نظرة عامة", "الإنجازات", "التأمل", "الأسبوع القادم"];

export function ReviewsScreen() {
  return (
    <Frame active="reviews">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <Badge tone="accent">المراجعة الأسبوعية</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">أسبوع 5 – 11 ديسمبر</h1>
          </div>
          <div className="flex gap-2">
            <Button variant="subtle">حفظ كمسودة</Button>
            <Button>التالي: الأسبوع القادم<Icon name="chevron-end" className="size-4" /></Button>
          </div>
        </div>

        {/* Stepper */}
        <ol className="mb-6 flex items-center gap-2">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 items-center gap-2">
              <span className={cn("grid size-7 shrink-0 place-items-center rounded-full text-xs font-semibold", i < 2 ? "bg-accent text-on-accent" : i === 2 ? "border-2 border-accent text-accent" : "bg-surface-2 text-muted")}>
                {i < 2 ? <Icon name="check" className="size-4" /> : i + 1}
              </span>
              <span className={cn("text-sm", i === 2 ? "font-semibold" : "text-muted")}>{s}</span>
              {i < STEPS.length - 1 && <span className={cn("h-px flex-1", i < 2 ? "bg-accent" : "bg-line")} />}
            </li>
          ))}
        </ol>

        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat icon="tasks" label="مهام منجزة" value="23" delta="+5 عن الأسبوع الماضي" />
          <Stat icon="habits" label="التزام العادات" value="81%" delta="+7 نقاط" />
          <Stat icon="edit" label="أيام اليوميات" value="5 / 7" delta="متوسط المزاج 3.9" />
          <Stat icon="learning" label="ساعات التعلم" value="6.5" delta="كتاب واحد أُنهي" />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            {[
              { from: "التخطيط", q: "ما المهام التي تأجلت أكثر من مرة، ولماذا؟", a: "«ربط الدفع» تأجلت 3 مرات — لأني لم أقرر بعد أي مزود أختار. أحتاج 30 دقيقة للمقارنة أولاً." },
              { from: "العادات", q: "أي عادة كانت الأصعب هذا الأسبوع؟", a: "التمارين الصباحية. أنام متأخراً يومي الأحد والثلاثاء." },
              { from: "الأهداف", q: "هل ما زالت أهدافك الحالية مهمة لك؟ ماذا تغيّر؟", a: "" },
            ].map((x) => (
              <Card key={x.q}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold">{x.q}</p>
                  <Badge>{x.from}</Badge>
                </div>
                <div className={cn("min-h-16 rounded-xl border border-line bg-surface-2/50 p-3 text-sm leading-7", !x.a && "text-faint")}>
                  {x.a || "اكتب إجابتك…"}
                </div>
              </Card>
            ))}
          </div>

          <div className="space-y-4">
            <Card className="border-accent/30 bg-accent/5">
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="sparkles" className="size-4" />قراءة المساعد لأسبوعك</p>
              <div className="space-y-2 text-sm leading-7">
                <p>أسبوع قوي في العمل: أنجزت مشروع التصوير بالكامل وتقدّم المتجر 9 نقاط.</p>
                <p>نقطة الضعف المتكررة: <b>المهام التي تحتاج قراراً</b> تتأجل. اقتراحي: حوّل كل قرار إلى مهمة «مقارنة» مدتها 30 دقيقة.</p>
                <p>العادات الصباحية تنهار بعد ليالٍ متأخرة — عادة «بدون هاتف بعد 11» هي المفتاح.</p>
              </div>
              <Button size="sm" variant="subtle" className="mt-3">أضف الاقتراحات كمهام</Button>
            </Card>
            <Card>
              <p className="mb-3 text-sm font-semibold">المراجعات السابقة</p>
              <ul className="space-y-2 text-sm">
                {[["28 نوف – 4 ديس", "أسبوعية"], ["نوفمبر 2026", "شهرية"], ["21 – 27 نوفمبر", "أسبوعية"]].map(([d, k]) => (
                  <li key={d} className="flex items-center justify-between"><span>{d}</span><Badge>{k}</Badge></li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </div>
    </Frame>
  );
}
