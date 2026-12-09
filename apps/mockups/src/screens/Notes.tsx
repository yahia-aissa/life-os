import { Badge, Button, Card, cn, Icon, Tabs } from "@life-os/ui";
import { Frame } from "../kit";

const NOTES = [
  { t: "ملخص: العادات الذرية — الفصل 4", s: "القاعدة الثانية: اجعلها جذابة. ربط العادة بشيء تحبه…", d: "اليوم", tags: ["كتب"], active: true },
  { t: "أفكار لتحسين صفحة المنتج", s: "صور أكبر، مراجعات العملاء في الأعلى، زر واضح…", d: "أمس", tags: ["عمل", "أفكار"] },
  { t: "خطة رمضان 1448", s: "الأهداف: ختمة، صدقة يومية، صلة الرحم…", d: "3 ديسمبر", tags: ["روح"] },
  { t: "ملاحظات اجتماع فريق التصميم", s: "القرارات: الهوية الجديدة قبل نهاية الشهر…", d: "1 ديسمبر", tags: ["عمل"] },
  { t: "وصفة شوربة الفريك", s: "فريك، لحم، طماطم، كزبرة…", d: "28 نوفمبر", tags: ["منزل"] },
];

export function NotesScreen() {
  return (
    <Frame active="notes">
      <div className="mx-auto flex max-w-7xl flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold tracking-tight">الملاحظات</h1>
          <div className="flex items-center gap-2">
            <Tabs value="all" onChange={() => {}} items={[{ value: "all", label: "الكل", count: 128 }, { value: "pinned", label: "المثبتة" }, { value: "inbox", label: "الوارد", count: 6 }]} />
            <Button><Icon name="plus" className="size-4" />ملاحظة</Button>
          </div>
        </div>

        <div className="grid gap-4 lg:grid-cols-[300px_1fr_260px]">
          {/* List */}
          <Card className="p-2">
            <div className="m-1 mb-2 flex h-10 items-center gap-2 rounded-xl bg-surface-2 px-3 text-sm text-faint">
              <Icon name="search" className="size-4" />
              ابحث في ملاحظاتك…
            </div>
            <div className="mb-2 flex flex-wrap gap-1.5 px-2">
              {["الكل", "#كتب", "#عمل", "#أفكار", "#روح"].map((t, i) => (
                <span key={t} className={cn("rounded-full px-2.5 py-1 text-[11px]", i === 0 ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>{t}</span>
              ))}
            </div>
            <ul>
              {NOTES.map((n) => (
                <li key={n.t} className={cn("rounded-xl px-3 py-2.5", n.active && "bg-accent/10")}>
                  <div className="flex items-baseline justify-between gap-2">
                    <p className={cn("truncate text-sm font-medium", n.active && "text-accent")}>{n.t}</p>
                    <span className="shrink-0 text-[10px] text-faint">{n.d}</span>
                  </div>
                  <p className="mt-0.5 line-clamp-1 text-xs text-muted">{n.s}</p>
                </li>
              ))}
            </ul>
          </Card>

          {/* Editor */}
          <Card className="px-8 py-7">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
              <Badge>#كتب</Badge>
              <Badge tone="accent"><Icon name="goals" className="size-3" />هدف: قراءة 24 كتاباً</Badge>
              <span className="ms-auto">آخر تعديل منذ دقيقتين · محفوظ على الجهاز</span>
            </div>
            <h2 className="mb-5 text-2xl font-bold leading-snug">ملخص: العادات الذرية — الفصل 4</h2>
            <div className="space-y-4 text-[15px] leading-8">
              <p>
                الفكرة الأساسية في هذا الفصل أن العادة تصبح أسهل كلما كانت <b>جذابة</b>. يقترح الكاتب ربط العادة التي نحتاجها بعادة نحبها،
                ويسمي ذلك <span className="rounded bg-accent/10 px-1 text-accent">«تجميع الإغراءات»</span>.
              </p>
              <h3 className="text-lg font-semibold">كيف أطبقها؟</h3>
              <ul className="list-disc space-y-1 ps-6 marker:text-accent">
                <li>أسمع البودكاست المفضل فقط أثناء المشي ← مرتبطة بعادة <span className="rounded-md border border-accent/30 bg-accent/5 px-1.5 py-0.5 text-sm text-accent">↗ مشي 30 دقيقة</span></li>
                <li>قهوة الصباح بعد إنهاء أذكار الصباح مباشرة.</li>
                <li>أضيف هذه الفكرة إلى <span className="rounded-md border border-accent/30 bg-accent/5 px-1.5 py-0.5 text-sm text-accent">[[خطة رمضان 1448]]</span>.</li>
              </ul>
              <blockquote className="border-s-4 border-accent/50 bg-surface-2 px-4 py-3 text-muted">
                «لست بحاجة إلى المزيد من قوة الإرادة، بل إلى بيئة أفضل.»
              </blockquote>
              <p className="text-faint">اكتب / لإدراج عنوان، قائمة، مهمة، أو رابط…</p>
            </div>
          </Card>

          {/* Connections */}
          <div className="space-y-4">
            <Card>
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Icon name="link" className="size-4 text-accent" />مرتبطة بـ</p>
              <ul className="space-y-2 text-sm">
                <li className="flex items-center gap-2"><Icon name="book" className="size-4 text-muted" />كتاب: العادات الذرية</li>
                <li className="flex items-center gap-2"><Icon name="habits" className="size-4 text-muted" />عادة: مشي 30 دقيقة</li>
                <li className="flex items-center gap-2"><Icon name="goals" className="size-4 text-muted" />هدف: قراءة 24 كتاباً</li>
              </ul>
            </Card>
            <Card>
              <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Icon name="arrow-out" className="size-4 text-accent" />روابط راجعة (2)</p>
              <ul className="space-y-3 text-sm">
                <li><p className="font-medium">خطة رمضان 1448</p><p className="text-xs text-muted">…كما في <span className="text-accent">ملخص العادات الذرية</span>، أربط الورد…</p></li>
                <li><p className="font-medium">يوميات 7 ديسمبر</p><p className="text-xs text-muted">…جربت فكرة تجميع الإغراءات اليوم…</p></li>
              </ul>
            </Card>
            <Card className="bg-accent/5">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="sparkles" className="size-4" />ملاحظات مشابهة</p>
              <p className="text-xs leading-relaxed text-muted">«قوة العادات — ملخص» و«أفكار لروتين المساء» تتحدثان عن نفس الفكرة. اربطها؟</p>
            </Card>
          </div>
        </div>
      </div>
    </Frame>
  );
}
