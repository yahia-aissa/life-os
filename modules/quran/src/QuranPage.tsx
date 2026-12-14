import { formatDay } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery, useQueryParam } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, ChoiceChips, cn, Dialog, EmptyState, EntityPicker, Field, Icon, Input, PageHeader, Progress, Select, Stat, Tabs, type PickableItem } from "@life-os/ui";
import { useState } from "react";
import { RIWAYA } from "./data/warsh";
import { ayahCount, formatRange, formatRef, hizbOf, juzOf, khatmaProgress, memorizedBySurah, memorizedInJuz, surahName, TOTAL, versesIn, wirdEnd, wirdSize } from "./engine";
import { useQuranData, useQuranService, type QuranData } from "./hooks";
import { KIND_ICON, KIND_LABEL, MASTERY_LABEL, WIRD_UNIT_LABEL, type ActivityKind, type Mastery, type Ref, type Segment } from "./types";
import { FieldGroup, LogDialog, MASTERY_ITEMS, RefInput, SettingsDialog, SurahSelect } from "./ui";

export type QuranTab = "overview" | "memorize" | "review" | "recite" | "log";
export const QURAN_TABS: { value: QuranTab; label: string }[] = [
  { value: "overview", label: "النظرة العامة" },
  { value: "memorize", label: "الحفظ" },
  { value: "review", label: "المراجعة" },
  { value: "recite", label: "التلاوة والختمة" },
  { value: "log", label: "سجل الأنشطة" },
];

type Open = { type: "log"; kind: ActivityKind; from?: Ref; to?: Ref } | { type: "settings" } | { type: "prior" } | { type: "position" } | null;

export function QuranPage() {
  const { data } = useQuranData();
  const [tabParam, setTab] = useQueryParam("tab");
  const [open, setOpen] = useState<Open>(null);
  const tab: QuranTab = QURAN_TABS.some((t) => t.value === tabParam) ? (tabParam as QuranTab) : "overview";
  if (!data) return <div className="mx-auto h-40 max-w-5xl animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="القرآن الكريم"
        subtitle={`${RIWAYA.name} · ${RIWAYA.counting} (${RIWAYA.total} آية)`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setOpen({ type: "settings" })}><Icon name="settings" className="size-4" />الإعدادات</Button>
            <Button onClick={() => setOpen({ type: "log", kind: tab === "memorize" ? "memorize" : tab === "review" ? "review" : "recite" })}><Icon name="plus" className="size-4" />تسجيل جلسة</Button>
          </div>
        }
      />
      <div className="mb-4 overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => setTab(v === "overview" ? null : v)} items={QURAN_TABS} /></div>
      {tab === "overview" && <Overview data={data} setOpen={setOpen} setTab={setTab} />}
      {tab === "memorize" && <MemorizeView data={data} setOpen={setOpen} />}
      {tab === "review" && <ReviewView data={data} setOpen={setOpen} />}
      {tab === "recite" && <ReciteView data={data} setOpen={setOpen} />}
      {tab === "log" && <LogView data={data} />}

      {open?.type === "log" && <LogDialog key={`${open.kind}-${open.from?.s}`} data={data} kind={open.kind} from={open.from} to={open.to} onClose={() => setOpen(null)} />}
      {open?.type === "settings" && <SettingsDialog data={data} onClose={() => setOpen(null)} />}
      {open?.type === "prior" && <PriorDialog onClose={() => setOpen(null)} />}
      {open?.type === "position" && data.summary.active && <PositionDialog data={data} onClose={() => setOpen(null)} />}
    </div>
  );
}

const ayahs = (n: number) => `${n} ${n === 1 ? "آية" : n === 2 ? "آيتان" : n <= 10 ? "آيات" : "آية"}`;

/* -------------------------------- overview ------------------------------- */
function Overview({ data, setOpen, setTab }: { data: QuranData; setOpen: (o: Open) => void; setTab: (t: string | null) => void }) {
  const { summary: sum, settings } = data;
  const empty = !data.segments.length && !data.sessions.length && !data.khatmas.length;
  return (
    <div className="space-y-4">
      {empty && (
        <Card>
          <EmptyState icon="book" title="ابدأ صلتك اليومية بالقرآن" hint="سجّل ما تحفظه سابقاً، وحدد وردك، وابدأ ختمة. كل الأرقام تُحسب مما تسجله أنت فقط." />
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => setOpen({ type: "prior" })}><Icon name="brain" className="size-4" />سجّل محفوظك السابق</Button>
            <Button variant="subtle" onClick={() => setOpen({ type: "settings" })}>حدد الورد والمجال</Button>
            <Button variant="subtle" onClick={() => setTab("recite")}>ابدأ ختمة</Button>
          </div>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat tone="violet" icon="brain" label="المحفوظ" value={ayahs(sum.memorized)} delta={`${sum.memorizedPercent}% من القرآن`} />
        <Stat icon="book" label="الختمة الحالية" value={sum.activeProgress ? `${sum.activeProgress.percent}%` : "—"} delta={sum.active ? `التوقف عند ${formatRef(sum.active.position ?? { s: 1, a: 1 })}` : "لا ختمة جارية"} />
        <Stat icon="sun" label="تلاوة هذا الأسبوع" value={ayahs(sum.week.recited)} delta={`اليوم: ${ayahs(sum.todayRecited)}`} />
        <Stat icon="history" label="مراجعات هذا الأسبوع" value={sum.week.reviews} delta={`${sum.reviewList.length} مقطعاً في قائمة المراجعة`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <WirdCard data={data} setOpen={setOpen} />
        <Card>
          <CardHeader title="للمراجعة" icon="history" action={<button type="button" className="text-xs text-accent" onClick={() => setTab("review")}>الكل</button>} />
          {sum.reviewList.length ? (
            <ul className="space-y-1.5">{sum.reviewList.slice(0, 4).map((s) => <SegmentLine key={s.id} seg={s} onReview={() => setOpen({ type: "log", kind: "review", from: { s: s.surah, a: s.from }, to: { s: s.surah, a: s.to } })} />)}</ul>
          ) : <p className="text-xs text-muted">لا مقاطع في قائمة المراجعة. أضفها من تبويب «الحفظ».</p>}
        </Card>
        <Card>
          <CardHeader title="آخر الأنشطة" icon="list" action={<button type="button" className="text-xs text-accent" onClick={() => setTab("log")}>السجل</button>} />
          {sum.lastSessions.length ? <ul className="space-y-1.5">{sum.lastSessions.map((s) => <li key={s.id} className="flex items-center gap-2 text-sm"><Icon name={KIND_ICON[s.kind]} className="size-4 text-muted" /><span className="flex-1">{KIND_LABEL[s.kind]} · {formatRange(s.from, s.to)}</span><span className="text-xs text-muted">{formatDay(s.date)}</span></li>)}</ul> : <p className="text-xs text-muted">لم تسجل أي جلسة بعد.</p>}
        </Card>
        <LinksCard />
      </div>
      {!settings.areaId && !empty && <p className="text-center text-xs text-muted">اربط الوحدة بمجال حياتك المناسب من <button type="button" className="text-accent" onClick={() => setOpen({ type: "settings" })}>الإعدادات</button> لتظهر في صفحته، وثبّتها في «الوصول السريع» لتصل إليها بنقرة.</p>}
    </div>
  );
}

function WirdCard({ data, setOpen }: { data: QuranData; setOpen: (o: Open) => void }) {
  const service = useQuranService();
  const [msg, setMsg] = useState("");
  const { active } = data.summary;
  const wird = data.settings.wird;
  const start = active?.position ?? { s: 1, a: 1 };
  return (
    <Card>
      <CardHeader title="ورد اليوم" icon="sun" />
      {!wird ? (
        <p className="text-xs text-muted">لم تحدد وردك اليومي. <button type="button" className="text-accent" onClick={() => setOpen({ type: "settings" })}>حدده</button></p>
      ) : (
        <div className="space-y-2 text-sm">
          <p>{wird.amount} {WIRD_UNIT_LABEL[wird.unit]} يومياً{active ? ` · من ${formatRef(start)} إلى ${formatRef(wirdEnd(start, wird))} (${ayahs(wirdSize(start, wird))})` : ""}</p>
          <p className="text-xs text-muted">قرأت اليوم {ayahs(data.summary.todayRecited)}</p>
          {active ? (
            <Button size="sm" onClick={async () => { try { const r = await service.logWird(active.id); setMsg(r.habitError ? `سُجّل الورد؛ تعذّر تسجيل العادة: ${r.habitError}` : "سُجّل ورد اليوم وتحدّث موضع التوقف"); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } }}><Icon name="check" className="size-4" />قرأت ورد اليوم</Button>
          ) : <p className="text-xs text-muted">ابدأ ختمة من تبويب «التلاوة والختمة» ليُحسب الورد من موضع توقفك.</p>}
          {msg && <p role="status" className="text-xs text-muted">{msg}</p>}
        </div>
      )}
    </Card>
  );
}

/** Goals the Quran serves and notes about it — links to the originals, never copies. */
function LinksCard() {
  const kernel = useKernel();
  const [pick, setPick] = useState<"goal" | "note" | null>(null);
  const page = { type: "page", id: "quran" };
  const links = useLiveQuery(async () => {
    const [out, back] = await Promise.all([kernel.links.from(page), kernel.links.to(page)]);
    const rows = [...out.map((l) => ({ id: l.id, ref: { type: l.targetType, id: l.targetId } })), ...back.map((l) => ({ id: l.id, ref: { type: l.sourceType, id: l.sourceId } }))];
    return (await Promise.all(rows.map(async (r) => ({ ...r, info: await kernel.entities.resolve(r.ref) })))).filter((r) => r.info && ["goal", "note", "habit", "routine"].includes(r.ref.type));
  }, [kernel]);
  return (
    <Card>
      <CardHeader title="الارتباطات" icon="link" />
      {links?.length ? (
        <ul className="mb-2 flex flex-wrap gap-1.5">{links.map((l) => <li key={l.id} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs"><Icon name={l.info!.icon} className="size-3.5 text-muted" /><AppLink to={l.info!.path} className="hover:text-accent">{l.info!.title}</AppLink><button type="button" aria-label={`إزالة ربط ${l.info!.title}`} className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(l.id)}><Icon name="close" className="size-3" /></button></li>)}</ul>
      ) : <p className="mb-2 text-xs text-muted">اربط القرآن بهدف تخدمه (مثل «حفظ جزء عمّ»)، أو بملاحظات التدبر. الربط إشارة فقط ولا يغيّر نسبة الهدف.</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="subtle" onClick={() => setPick("goal")}><Icon name="goals" className="size-3.5" />ربط بهدف</Button>
        <Button size="sm" variant="ghost" onClick={() => setPick("note")}><Icon name="notebook" className="size-3.5" />ربط ملاحظة</Button>
      </div>
      {pick && <EntityPicker title={pick === "goal" ? "اختر هدفاً" : "اختر ملاحظة"} onClose={() => setPick(null)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === pick)} onPick={(item) => (pick === "goal" ? kernel.links.link(page, { type: "goal", id: item.id }, "serves") : kernel.links.link({ type: "note", id: item.id }, page, "about"))} />}
    </Card>
  );
}

/* ------------------------------- memorize -------------------------------- */
function SegmentLine({ seg, onReview, extra }: { seg: Segment; onReview?: () => void; extra?: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-2 text-sm">
      <span className="min-w-0 flex-1">{formatRange({ s: seg.surah, a: seg.from }, { s: seg.surah, a: seg.to })}<span className="ms-1 text-[11px] text-muted">{ayahs(seg.to - seg.from + 1)}{seg.lastReviewedAt ? ` · آخر مراجعة ${formatDay(seg.lastReviewedAt)}` : ""}</span></span>
      {seg.mastery && <Badge tone={seg.mastery === "weak" ? "warn" : seg.mastery === "strong" ? "accent" : "neutral"}>{MASTERY_LABEL[seg.mastery]}</Badge>}
      {extra}
      {onReview && <Button size="sm" variant="ghost" onClick={onReview}>سجّل مراجعة</Button>}
    </li>
  );
}

function MemorizeView({ data, setOpen }: { data: QuranData; setOpen: (o: Open) => void }) {
  const service = useQuranService();
  const { summary: sum } = data;
  const bySurah = memorizedBySurah(sum.iv);
  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-sm text-muted">المحفوظ</p>
            <p className="text-2xl font-semibold tabular-nums">{ayahs(sum.memorized)} <span className="text-sm text-muted">من {TOTAL} · {sum.memorizedPercent}%</span></p>
          </div>
          <div className="flex gap-2">
            <Button variant="subtle" onClick={() => setOpen({ type: "prior" })}><Icon name="plus" className="size-4" />محفوظ سابق</Button>
            <Button onClick={() => setOpen({ type: "log", kind: "memorize" })}><Icon name="brain" className="size-4" />تسجيل حفظ جديد</Button>
          </div>
        </div>
        <Progress value={(sum.memorized / TOTAL) * 100} />
        <p className="mb-2 mt-4 text-xs font-semibold text-muted">حسب الأجزاء</p>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-10" role="list" aria-label="المحفوظ في كل جزء">
          {Array.from({ length: 30 }, (_, i) => {
            const j = memorizedInJuz(sum.iv, i + 1);
            const p = Math.round((j.done / j.of) * 100);
            return (
              <div key={i} role="listitem" title={`الجزء ${i + 1}: ${j.done} من ${j.of} آية`} aria-label={`الجزء ${i + 1}: ${p}%`} className={cn("rounded-lg py-1.5 text-center text-[11px] tabular-nums", p === 100 ? "bg-accent text-on-accent" : p > 0 ? "bg-accent/25" : "bg-surface-2 text-muted")}>
                {i + 1}
              </div>
            );
          })}
        </div>
      </Card>
      <Card>
        <CardHeader title="المقاطع المحفوظة" icon="list" />
        {data.segments.length === 0 ? <p className="text-xs text-muted">لم تسجل محفوظاً بعد.</p> : (
          <ul className="divide-y divide-line/60">
            {[...bySurah.keys()].map((s) => (
              <li key={s} className="py-2">
                <p className="mb-1 text-xs font-semibold">{surahName(s)} <span className="font-normal text-muted">· {bySurah.get(s)} من {ayahCount(s)}</span></p>
                <ul className="space-y-1">
                  {data.segments.filter((x) => x.surah === s).map((seg) => (
                    <SegmentLine key={seg.id} seg={seg} extra={<>
                      <Badge tone="neutral">{seg.origin === "prior" ? "سابق" : seg.memorizedAt ? `جديد · ${formatDay(seg.memorizedAt)}` : "جديد"}</Badge>
                      <Button size="sm" variant={seg.review ? "subtle" : "ghost"} aria-pressed={seg.review} onClick={() => service.updateSegment(seg.id, { review: !seg.review })}>{seg.review ? "في المراجعة" : "أضف للمراجعة"}</Button>
                      <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف ${formatRange({ s: seg.surah, a: seg.from }, { s: seg.surah, a: seg.to })}`} onClick={() => service.removeSegment(seg.id)}><Icon name="trash" className="size-3.5" /></Button>
                    </>} />
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[11px] text-muted">المقاطع المتداخلة تُحسب مرة واحدة.</p>
      </Card>
    </div>
  );
}

function PriorDialog({ onClose }: { onClose: () => void }) {
  const service = useQuranService();
  const [mode, setMode] = useState<"surahs" | "range">("surahs");
  const [from, setFrom] = useState(114);
  const [to, setTo] = useState(114);
  const [range, setRange] = useState<{ s: number; a: number; b: number }>({ s: 1, a: 1, b: 7 });
  const [mastery, setMastery] = useState<Mastery | "">("");
  const [error, setError] = useState("");
  const save = async () => {
    try {
      if (mode === "surahs") {
        const [lo, hi] = from <= to ? [from, to] : [to, from];
        for (let s = lo; s <= hi; s++) await service.addMemorized({ surah: s, origin: "prior", mastery: mastery || null });
      } else await service.addMemorized({ surah: range.s, from: range.a, to: range.b, origin: "prior", mastery: mastery || null });
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Dialog open onClose={onClose} title="تسجيل محفوظ سابق" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={mode} onChange={setMode} items={[{ value: "surahs", label: "سور كاملة" }, { value: "range", label: "آيات من سورة" }]} />
        {mode === "surahs" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="من سورة"><SurahSelect label="من سورة" value={from} onChange={setFrom} /></Field>
            <Field label="إلى سورة"><SurahSelect label="إلى سورة" value={to} onChange={setTo} /></Field>
          </div>
        ) : (
          <div className="grid grid-cols-[1fr_80px_80px] gap-2">
            <Field label="السورة"><SurahSelect label="السورة" value={range.s} onChange={(s) => setRange({ s, a: 1, b: ayahCount(s) })} /></Field>
            <Field label="من آية"><Input type="number" min={1} max={ayahCount(range.s)} value={range.a} onChange={(e) => setRange({ ...range, a: Math.max(1, Math.min(ayahCount(range.s), Number(e.target.value) || 1)) })} /></Field>
            <Field label="إلى آية"><Input type="number" min={range.a} max={ayahCount(range.s)} value={range.b} onChange={(e) => setRange({ ...range, b: Math.max(range.a, Math.min(ayahCount(range.s), Number(e.target.value) || range.a)) })} /></Field>
          </div>
        )}
        <FieldGroup label="مستوى الإتقان الحالي (اختياري)"><ChoiceChips value={mastery} onChange={setMastery} items={[{ value: "", label: "بلا تقييم" }, ...MASTERY_ITEMS]} /></FieldGroup>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

/* -------------------------------- review --------------------------------- */
function ReviewView({ data, setOpen }: { data: QuranData; setOpen: (o: Open) => void }) {
  const service = useQuranService();
  const reviews = data.sessions.filter((s) => s.kind === "review").slice(0, 10);
  const notListed = data.segments.filter((s) => !s.review);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="md:col-span-2">
        <CardHeader title="قائمة المراجعة" icon="history" />
        {data.summary.reviewList.length ? (
          <ul className="space-y-2">{data.summary.reviewList.map((s) => <SegmentLine key={s.id} seg={s} onReview={() => setOpen({ type: "log", kind: "review", from: { s: s.surah, a: s.from }, to: { s: s.surah, a: s.to } })} extra={<Button size="sm" variant="ghost" onClick={() => service.updateSegment(s.id, { review: false })}>إزالة</Button>} />)}</ul>
        ) : <p className="text-xs text-muted">القائمة فارغة. أضف مقاطع من محفوظك أدناه أو من تبويب «الحفظ». الأقدم مراجعةً والأضعف إتقاناً يظهران أولاً.</p>}
        {notListed.length > 0 && (
          <details className="mt-3">
            <summary className="cursor-pointer text-xs text-accent">إضافة من المحفوظ ({notListed.length})</summary>
            <ul className="mt-2 space-y-1">{notListed.map((s) => <SegmentLine key={s.id} seg={s} extra={<Button size="sm" variant="subtle" onClick={() => service.updateSegment(s.id, { review: true })}>أضف</Button>} />)}</ul>
          </details>
        )}
      </Card>
      <Card className="md:col-span-2">
        <CardHeader title="آخر المراجعات" icon="list" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "log", kind: "review" })}><Icon name="plus" className="size-3.5" />مراجعة أخرى</Button>} />
        {reviews.length ? <ul className="space-y-1.5">{reviews.map((s) => <li key={s.id} className="flex flex-wrap items-center gap-2 text-sm"><span className="flex-1">{formatRange(s.from, s.to)}</span>{s.mastery && <Badge tone={s.mastery === "weak" ? "warn" : s.mastery === "strong" ? "accent" : "neutral"}>{MASTERY_LABEL[s.mastery]}</Badge>}<span className="text-xs text-muted">{formatDay(s.date)}</span></li>)}</ul> : <p className="text-xs text-muted">لم تسجل مراجعة بعد.</p>}
      </Card>
    </div>
  );
}

/* --------------------------- recitation & khatma ------------------------- */
function ReciteView({ data, setOpen }: { data: QuranData; setOpen: (o: Open) => void }) {
  const service = useQuranService();
  const { active, activeProgress } = data.summary;
  const done = data.khatmas.filter((k) => k.completedAt);
  const pos = active?.position ?? { s: 1, a: 1 };
  return (
    <div className="space-y-4">
      {active ? (
        <Card>
          <CardHeader title={active.name} icon="book" action={<span className="text-xs text-muted">بدأت {formatDay(active.startedAt)}</span>} />
          <p className="text-sm">موضع التوقف: <span className="font-semibold">{formatRef(pos)}</span> <span className="text-xs text-muted">· الجزء {juzOf(pos)} · الحزب {hizbOf(pos)}</span></p>
          <div className="my-3 flex items-center gap-3"><Progress value={activeProgress!.percent} className="flex-1" /><span className="text-sm tabular-nums">{activeProgress!.percent}%</span></div>
          <p className="mb-3 text-xs text-muted">قرأت {activeProgress!.read} من {TOTAL} آية</p>
          <div className="flex flex-wrap gap-2">
            <WirdCardButton data={data} />
            <Button size="sm" variant="subtle" onClick={() => setOpen({ type: "log", kind: "recite" })}><Icon name="plus" className="size-3.5" />سجّل قراءة</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen({ type: "position" })}><Icon name="edit" className="size-3.5" />تعديل موضع التوقف</Button>
            <Button size="sm" variant="ghost" onClick={() => service.completeKhatma(active.id)}>إتمام الختمة</Button>
          </div>
        </Card>
      ) : (
        <Card>
          <EmptyState icon="book" title="لا ختمة جارية" hint="ابدأ ختمة جديدة، وسيُحفظ موضع توقفك مع كل قراءة تسجلها." />
          <div className="flex justify-center"><Button onClick={() => service.startKhatma()}><Icon name="plus" className="size-4" />بدء ختمة جديدة</Button></div>
        </Card>
      )}
      <Card>
        <CardHeader title="الورد" icon="sun" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "settings" })}>تعديل</Button>} />
        <p className="text-sm">{data.settings.wird ? `${data.settings.wird.amount} ${WIRD_UNIT_LABEL[data.settings.wird.unit]} يومياً` : "لم يُحدد ورد يومي"}</p>
        <p className="text-xs text-muted">اليوم: {ayahs(data.summary.todayRecited)} · هذا الأسبوع: {ayahs(data.summary.week.recited)}</p>
      </Card>
      {done.length > 0 && (
        <Card>
          <CardHeader title={`الختمات المكتملة (${done.length})`} icon="check" />
          <ul className="space-y-1 text-sm">{done.map((k) => <li key={k.id} className="flex justify-between"><span>{k.name}</span><span className="text-xs text-muted">{formatDay(k.startedAt)} ← {formatDay(k.completedAt!)}</span></li>)}</ul>
          {active ? null : <p className="mt-2 text-xs text-muted">ابدأ ختمة جديدة من الأعلى.</p>}
        </Card>
      )}
    </div>
  );
}

function WirdCardButton({ data }: { data: QuranData }) {
  const service = useQuranService();
  const [msg, setMsg] = useState("");
  const { active } = data.summary;
  if (!active || !data.settings.wird) return null;
  return (
    <>
      <Button size="sm" onClick={async () => { try { const r = await service.logWird(active.id); setMsg(r.habitError ? `سُجّل؛ تعذّر تسجيل العادة: ${r.habitError}` : "سُجّل ورد اليوم"); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } }}><Icon name="check" className="size-3.5" />قرأت ورد اليوم</Button>
      {msg && <span role="status" className="self-center text-xs text-muted">{msg}</span>}
    </>
  );
}

function PositionDialog({ data, onClose }: { data: QuranData; onClose: () => void }) {
  const service = useQuranService();
  const k = data.summary.active!;
  const [pos, setPos] = useState<Ref>(k.position ?? { s: 1, a: 1 });
  return (
    <Dialog open onClose={onClose} title="موضع التوقف" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.setPosition(k.id, pos); onClose(); }}>حفظ</Button></>}>
      <FieldGroup label="الآية التالية التي ستقرؤها"><RefInput label="الموضع" value={pos} onChange={setPos} /></FieldGroup>
      <p className="mt-2 text-xs text-muted">الجزء {juzOf(pos)} · الحزب {hizbOf(pos)} · التقدم {khatmaProgress(pos, false).percent}%</p>
    </Dialog>
  );
}

/* ---------------------------------- log ---------------------------------- */
function LogView({ data }: { data: QuranData }) {
  const service = useQuranService();
  const [kind, setKind] = useState<ActivityKind | "">("");
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string; note: string } | null>(null);
  const list = data.sessions.filter((s) => !kind || s.kind === kind);
  if (!data.sessions.length) return <Card><EmptyState icon="list" title="السجل فارغ" hint="كل جلسة حفظ أو مراجعة أو تلاوة تسجلها تظهر هنا بتاريخها ومقدارها وملاحظاتك." /></Card>;
  return (
    <div className="space-y-3">
      <Select aria-label="نوع النشاط" value={kind} onChange={(e) => setKind(e.target.value as ActivityKind | "")} className="w-44">
        <option value="">كل الأنشطة</option>
        {(Object.keys(KIND_LABEL) as ActivityKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
      </Select>
      <Card>
        <ul className="divide-y divide-line/60">
          {list.slice(0, 300).map((s) => (
            <li key={s.id} className="flex flex-wrap items-start gap-3 py-2.5 text-sm">
              <span className="w-24 shrink-0 text-xs text-muted">{formatDay(s.date, { weekday: true })}</span>
              <Icon name={KIND_ICON[s.kind]} className="mt-0.5 size-4 shrink-0 text-muted" />
              <span className="min-w-0 flex-1">
                {KIND_LABEL[s.kind]} · {formatRange(s.from, s.to)} <span className="text-xs text-muted">({ayahs(versesIn(s.from, s.to))}{s.minutes ? ` · ${s.minutes} د` : ""})</span>
                {s.mastery && <span className="ms-1 text-xs text-accent">{MASTERY_LABEL[s.mastery]}</span>}
                {s.note && <span className="block text-xs text-muted">{s.note}</span>}
              </span>
              <Button size="icon" variant="ghost" className="size-7" aria-label="تعديل الملاحظة" onClick={() => setEditing({ id: s.id, note: s.note })}><Icon name="edit" className="size-3.5" /></Button>
              <Button size="icon" variant="ghost" className="size-7" aria-label="حذف الجلسة" onClick={() => setConfirm(s.id)}><Icon name="trash" className="size-3.5" /></Button>
            </li>
          ))}
        </ul>
      </Card>
      {confirm && (
        <Dialog open onClose={() => setConfirm(null)} title="حذف الجلسة من السجل؟" footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removeSession(confirm); setConfirm(null); }}>حذف</Button></>}>
          <p className="text-sm">تُحذف من السجل فقط. المحفوظ المسجّل بها وموضع الختمة لا يتغيران تلقائياً — عدّلهما من تبويبيهما إن لزم.</p>
        </Dialog>
      )}
      {editing && (
        <Dialog open onClose={() => setEditing(null)} title="ملاحظة الجلسة" footer={<><Button variant="ghost" onClick={() => setEditing(null)}>إلغاء</Button><Button onClick={async () => { await service.updateSessionNote(editing.id, editing.note); setEditing(null); }}>حفظ</Button></>}>
          <Field label="الملاحظة"><Input value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></Field>
        </Dialog>
      )}
    </div>
  );
}

