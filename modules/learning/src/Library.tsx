import { formatDay, localDate } from "@life-os/kernel";
import { AppLink, AreaOptions, useKernel, useLiveQuery, useModuleContext, usePin, useQueryParam } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, ChoiceChips, cn, Dialog, EmptyState, EntityPicker, Field, Icon, Input, PinToggle, Progress, Select, Stat, SwitchField, Textarea, type PickableItem } from "@life-os/ui";
import { useMemo, useState } from "react";
import { coverHue, createLearningService, distinct, filterBooks, isoDay, libraryStats, type Book, type LibraryFilter } from "./service";
import { MODULE_ID, RESOURCE_ENTITY, STATUS_LABEL, type ReadingStatus } from "./types";

const STATUSES = Object.keys(STATUS_LABEL) as ReadingStatus[];
const LANGS = ["العربية", "الإنجليزية", "الفرنسية"];

function useLibrary() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const data = useLiveQuery(async () => {
    const [books, sessions, highlights, settings] = await Promise.all([service.listBooks(), service.sessions.list(), service.highlights.list(), service.getSettings()]);
    return { books, sessions, highlights, settings };
  }, [service]);
  return { service, data };
}
type LibraryData = NonNullable<ReturnType<typeof useLibrary>["data"]>;
const pct = (b: Book) => Math.round((b.progress / b.total) * 100);

/** A book cover: the person's image, or a calm generated one from the title. */
export function BookCover({ book, className }: { book: Pick<Book, "title" | "cover" | "author">; className?: string }) {
  if (book.cover) return <img src={book.cover} alt={`غلاف ${book.title}`} className={cn("shrink-0 rounded-lg object-cover shadow-md", className)} />;
  const h = coverHue(book.title);
  return (
    <div aria-hidden className={cn("flex shrink-0 flex-col justify-between overflow-hidden rounded-lg p-2 text-[11px] font-bold leading-tight text-white shadow-md", className)} style={{ background: `linear-gradient(160deg, oklch(0.55 0.09 ${h}), oklch(0.33 0.07 ${h}))` }}>
      <Icon name="book" className="size-3.5 opacity-70" />
      <span className="line-clamp-3">{book.title}</span>
    </div>
  );
}

/** The reading library (ADR-0016): overview, shelves, search and filters, and each book's page (?book=). */
export function Library() {
  const { data } = useLibrary();
  const [bookId, setBookId] = useQueryParam("book");
  const [f, setF] = useState<LibraryFilter>({ q: "", status: "", category: "", language: "" });
  const [dialog, setDialog] = useState<{ type: "book"; book?: Book } | { type: "read"; book: Book } | { type: "settings" } | null>(null);
  if (!data) return <div className="h-40 animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  if (bookId) return <BookDetail data={data} id={bookId} onBack={() => setBookId(null)} />;
  const today = localDate();
  const st = libraryStats(data.books, data.sessions, data.settings.yearlyBooks, today);
  const filtering = !!(f.q || f.status || f.category || f.language);
  const list = filterBooks(data.books, f);
  const shelf = (s: ReadingStatus) => data.books.filter((b) => b.status === s);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="ابحث بالعنوان أو المؤلف…" aria-label="بحث في المكتبة" className="min-w-44 flex-1" />
        <Select aria-label="حالة القراءة" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as ReadingStatus | "" })} className="w-40"><option value="">كل الحالات</option>{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select>
        <Select aria-label="التصنيف" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} className="w-36"><option value="">كل التصنيفات</option>{distinct(data.books, "category").map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Select aria-label="اللغة" value={f.language} onChange={(e) => setF({ ...f, language: e.target.value })} className="w-32"><option value="">كل اللغات</option>{distinct(data.books, "language").map((c) => <option key={c} value={c}>{c}</option>)}</Select>
        <Button variant="ghost" onClick={() => setDialog({ type: "settings" })}><Icon name="settings" className="size-4" />الإعدادات</Button>
        <Button onClick={() => setDialog({ type: "book" })}><Icon name="plus" className="size-4" />كتاب</Button>
      </div>

      {filtering ? (
        <Card>
          <CardHeader title={`النتائج (${list.length})`} icon="search" />
          {list.length ? <BookGrid books={list} onOpen={setBookId} /> : <p className="text-sm text-muted">لا كتب تطابق البحث.</p>}
        </Card>
      ) : !data.books.length ? (
        <Card>
          <EmptyState icon="book" title="مكتبتك فارغة" hint="أضف الكتب التي تقرؤها أو تريد قراءتها، مع غلافها وتصنيفها ولغتها، وتابع تقدمك صفحة بصفحة." />
          <div className="flex justify-center"><Button onClick={() => setDialog({ type: "book" })}><Icon name="plus" className="size-4" />أضف أول كتاب</Button></div>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat tone="sky" icon="book" label="أقرأ حالياً" value={st.reading} delta={`${st.want} في قائمة الانتظار`} />
            <Stat icon="check" label={`المكتمل هذا العام`} value={`${st.finishedThisYear} / ${st.target}`} delta={st.pace ? `تحتاج ${st.pace.perWeek} كتاب أسبوعياً` : "حققت هدفك السنوي"} />
            <Stat icon="list" label="صفحات هذا الشهر" value={st.pagesMonth} delta={`${st.done} كتاباً مكتملاً في المكتبة`} />
            <Stat icon="clock" label="القراءة هذا الأسبوع" value={`${st.minutesWeek} د`} delta={`${st.sessionsWeek} جلسات`} />
          </div>
          <Card>
            <CardHeader title="أقرأ حالياً" icon="book" />
            {shelf("active").length ? (
              <div className="grid gap-3 sm:grid-cols-2">
                {shelf("active").map((b) => (
                  <div key={b.id} className="flex gap-4 rounded-2xl bg-surface-2 p-3">
                    <button type="button" onClick={() => setBookId(b.id)} aria-label={`فتح ${b.title}`}><BookCover book={b} className="h-28 w-20" /></button>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <button type="button" onClick={() => setBookId(b.id)} className="truncate text-start font-semibold hover:text-accent">{b.title}</button>
                      <p className="truncate text-xs text-muted">{b.author || "—"}</p>
                      <div className="mt-auto">
                        <div className="mb-1 flex justify-between text-[11px] text-muted"><span>صفحة {b.progress} من {b.total}</span><span>{pct(b)}%</span></div>
                        <Progress value={pct(b)} />
                        <Button size="sm" variant="subtle" className="mt-2 w-full" onClick={() => setDialog({ type: "read", book: b })}><Icon name="clock" className="size-3.5" />سجّل قراءة</Button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : <p className="text-xs text-muted">لا كتاب قيد القراءة. ابدأ كتاباً من «القادمة».</p>}
          </Card>
          <div className="grid gap-4 md:grid-cols-2">
            <Card><CardHeader title={`القادمة (${st.want})`} icon="inbox" />{shelf("want").length ? <BookGrid books={shelf("want")} onOpen={setBookId} small /> : <p className="text-xs text-muted">لا كتب في قائمة «أرغب في قراءته».</p>}</Card>
            <Card><CardHeader title={`المكتملة (${st.done})`} icon="check" />{shelf("done").length ? <BookGrid books={[...shelf("done")].sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""))} onOpen={setBookId} small /> : <p className="text-xs text-muted">لم تكمل كتاباً بعد.</p>}</Card>
          </div>
          {shelf("dropped").length > 0 && <Card><CardHeader title={`متوقفة (${shelf("dropped").length})`} icon="pause" /><BookGrid books={shelf("dropped")} onOpen={setBookId} small /></Card>}
        </>
      )}

      {dialog?.type === "book" && <BookDialog book={dialog.book} books={data.books} onClose={() => setDialog(null)} onSaved={(id) => { setDialog(null); if (!dialog.book) setBookId(id); }} />}
      {dialog?.type === "read" && <ReadingDialog book={dialog.book} onClose={() => setDialog(null)} />}
      {dialog?.type === "settings" && <SettingsDialog data={data} onClose={() => setDialog(null)} />}
      <p className="text-center text-[11px] text-muted">مصادر التعلم الأخرى (الدورات) والمهارات في تبويبات «التعلم».</p>
    </div>
  );
}

function BookGrid({ books, onOpen, small }: { books: Book[]; onOpen: (id: string) => void; small?: boolean }) {
  return (
    <ul className={cn("grid gap-3", small ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-3 sm:grid-cols-5 lg:grid-cols-6")}>
      {books.map((b) => (
        <li key={b.id}>
          <button type="button" onClick={() => onOpen(b.id)} className="group w-full text-start">
            <BookCover book={b} className="aspect-[2/3] w-full" />
            <span className="mt-1 block truncate text-xs font-medium group-hover:text-accent">{b.title}</span>
            <span className="block truncate text-[11px] text-muted">{b.status === "active" ? `${pct(b)}%` : b.status === "done" && b.finishedAt ? formatDay(isoDay(b.finishedAt)!) : b.author}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------- book page ------------------------------- */
function BookDetail({ data, id, onBack }: { data: LibraryData; id: string; onBack: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const kernel = useKernel();
  const pin = usePin({ type: RESOURCE_ENTITY, id });
  const [dialog, setDialog] = useState<"edit" | "read" | "quote" | "link-goal" | "link-note" | "delete" | null>(null);
  const [msg, setMsg] = useState("");
  const links = useLiveQuery(async () => {
    const me = { type: RESOURCE_ENTITY, id };
    const [out, back] = await Promise.all([kernel.links.from(me), kernel.links.to(me)]);
    const rows = [...out.map((l) => ({ id: l.id, ref: { type: l.targetType, id: l.targetId } })), ...back.map((l) => ({ id: l.id, ref: { type: l.sourceType, id: l.sourceId } }))];
    return (await Promise.all(rows.map(async (r) => ({ ...r, info: await kernel.entities.resolve(r.ref) })))).filter((r) => r.info);
  }, [kernel, id]);
  const b = data.books.find((x) => x.id === id);
  if (!b) return <Card><p className="mb-3 text-sm">الكتاب غير موجود أو حُذف.</p><Button size="sm" variant="ghost" onClick={onBack}>المكتبة</Button></Card>;
  const sessions = data.sessions.filter((s) => s.resourceId === b.id).sort((a, x) => x.date.localeCompare(a.date) || x.createdAt.localeCompare(a.createdAt));
  const quotes = data.highlights.filter((h) => h.resourceId === b.id).sort((a, x) => (a.page ?? 0) - (x.page ?? 0));
  const minutes = sessions.reduce((t, s) => t + s.minutes, 0);
  const goals = links?.filter((l) => l.ref.type === "goal") ?? [];
  const notes = links?.filter((l) => l.ref.type === "note") ?? [];
  const act = async (fn: () => Promise<unknown>, done?: string) => { setMsg(""); try { await fn(); if (done) setMsg(done); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } };

  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />المكتبة</Button>
      <Card>
        <div className="flex flex-wrap gap-5">
          <BookCover book={b} className="h-48 w-32" />
          <div className="min-w-0 flex-1 space-y-2">
            <h2 className="text-xl font-semibold">{b.title}</h2>
            <p className="text-sm text-muted">{[b.author, b.category, b.language, `${b.total} صفحة`].filter(Boolean).join(" · ")}</p>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={b.status === "active" ? "accent" : b.status === "dropped" ? "warn" : "neutral"}>{STATUS_LABEL[b.status]}</Badge>
              <span className="flex gap-0.5" aria-label={b.rating ? `تقييمي ${b.rating} من 5` : "بلا تقييم"}>
                {[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`تقييم ${n} من 5`} onClick={() => act(() => service.saveBook({ ...b, startedOn: undefined, finishedOn: undefined, rating: b.rating === n ? null : n }))}><Icon name="star" className={cn("size-4", b.rating && n <= b.rating ? "text-accent" : "text-faint")} /></button>)}
              </span>
            </div>
            <div className="flex items-center gap-3"><Progress value={pct(b)} className="flex-1" /><span className="text-sm tabular-nums">{pct(b)}%</span></div>
            <p className="text-xs text-muted">الصفحة الحالية {b.progress} من {b.total}{b.startedAt ? ` · بدأت ${formatDay(isoDay(b.startedAt)!, { year: true })}` : ""}{b.finishedAt ? ` · أنهيت ${formatDay(isoDay(b.finishedAt)!, { year: true })}` : ""}{minutes ? ` · ${minutes} دقيقة قراءة` : ""}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              {b.status !== "done" && <Button size="sm" onClick={() => setDialog("read")}><Icon name="clock" className="size-3.5" />سجّل قراءة</Button>}
              {b.status !== "done" && <Button size="sm" variant="subtle" onClick={() => act(() => kernel.runTool("calendar_start_timer", { title: b.title, refType: RESOURCE_ENTITY, refId: b.id, category: "learning" }), "بدأ مؤقت القراءة في «تتبع الوقت»؛ عند إيقافه تظهر الجلسة هنا")}><Icon name="play" className="size-3.5" />مؤقت القراءة</Button>}
              <Button size="sm" variant="ghost" onClick={() => setDialog("edit")}><Icon name="edit" className="size-3.5" />تعديل</Button>
              <Select aria-label="حالة القراءة" value={b.status} onChange={(e) => act(() => service.saveBook({ ...b, status: e.target.value as ReadingStatus, startedOn: undefined, finishedOn: undefined }))} className="h-9 w-36">{STATUSES.map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select>
              <PinToggle pinned={pin.pinned} toggle={pin.toggle} label={b.title} />
            </div>
            {msg && <p role="status" className="text-xs text-muted">{msg}</p>}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="الملخص" icon="notebook" action={<Button size="sm" variant="ghost" onClick={() => setDialog("edit")}>تعديل</Button>} />
          {b.summary ? <p className="whitespace-pre-wrap text-sm leading-7">{b.summary}</p> : <p className="text-xs text-muted">لم تكتب ملخصاً بعد.</p>}
        </Card>
        <Card>
          <CardHeader title="الفوائد" icon="idea" action={<Button size="sm" variant="ghost" onClick={() => setDialog("edit")}>تعديل</Button>} />
          {b.benefits.length ? <ul className="list-disc space-y-1 ps-5 text-sm">{b.benefits.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-xs text-muted">ما الذي استفدته من الكتاب؟</p>}
        </Card>
        <Card>
          <CardHeader title={`الاقتباسات (${quotes.length})`} icon="quote" action={<Button size="sm" variant="ghost" onClick={() => setDialog("quote")}><Icon name="plus" className="size-3.5" />اقتباس</Button>} />
          {quotes.length ? (
            <div className="space-y-2">{quotes.map((q) => (
              <figure key={q.id} className="flex gap-2 rounded-xl bg-surface-2 p-3">
                <div className="flex-1"><blockquote className="text-sm leading-7">«{q.text}»</blockquote>{q.page ? <figcaption className="text-[11px] text-muted">ص {q.page}</figcaption> : null}</div>
                <Button size="icon" variant="ghost" className="size-7" aria-label="حذف الاقتباس" onClick={() => service.removeHighlight(q.id)}><Icon name="trash" className="size-3.5" /></Button>
              </figure>
            ))}</div>
          ) : <p className="text-xs text-muted">احفظ الجمل التي تستوقفك مع رقم الصفحة.</p>}
        </Card>
        <Card>
          <CardHeader title="الارتباطات" icon="link" />
          <p className="mb-1 text-xs font-semibold text-muted">يخدم هدفاً</p>
          <LinkChips rows={goals} onUnlink={(lid) => kernel.links.unlink(lid)} empty="اربطه بهدف (مثل «قراءة 24 كتاباً»). الربط إشارة ولا يغيّر نسبة الهدف." />
          <p className="mb-1 mt-3 text-xs font-semibold text-muted">ملاحظات</p>
          <LinkChips rows={notes} onUnlink={(lid) => kernel.links.unlink(lid)} empty="ملاحظاتك عن الكتاب تبقى في «الملاحظات» وترتبط به هنا." />
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="subtle" onClick={() => setDialog("link-goal")}><Icon name="goals" className="size-3.5" />ربط بهدف</Button>
            <Button size="sm" variant="ghost" onClick={() => act(async () => { const n = await kernel.runTool<{ id: string }>("notes_create", { title: `ملاحظات: ${b.title}`, text: "" }); await kernel.links.link({ type: "note", id: n.id }, { type: RESOURCE_ENTITY, id: b.id }, "about"); }, "أُنشئت ملاحظة مرتبطة بالكتاب في «الملاحظات»")}><Icon name="plus" className="size-3.5" />ملاحظة جديدة</Button>
            <Button size="sm" variant="ghost" onClick={() => setDialog("link-note")}><Icon name="notebook" className="size-3.5" />ربط ملاحظة</Button>
          </div>
        </Card>
      </div>

      <Card>
        <CardHeader title={`جلسات القراءة (${sessions.length})`} icon="history" />
        {sessions.length ? (
          <ul className="divide-y divide-line/60">{sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
              <span className="w-28 text-xs text-muted">{formatDay(s.date, { weekday: true })}</span>
              <span className="flex-1">{s.units ? `${s.units} صفحة` : "بلا صفحات"}{s.toUnit != null ? ` · حتى ص ${s.toUnit}` : ""}{s.minutes ? ` · ${s.minutes} د` : ""}{s.entryId ? " · في تتبع الوقت" : ""}{s.note ? <span className="block text-xs text-muted">{s.note}</span> : null}</span>
              <Button size="icon" variant="ghost" className="size-7" aria-label="حذف الجلسة" onClick={() => service.removeSession(s.id)}><Icon name="trash" className="size-3.5" /></Button>
            </li>
          ))}</ul>
        ) : <p className="text-xs text-muted">لا جلسات بعد. سجّل قراءتك أو شغّل مؤقت القراءة.</p>}
        <p className="mt-2 text-[11px] text-muted">حذف جلسة لا يغيّر الصفحة الحالية؛ عدّلها من «سجّل قراءة» أو «تعديل».</p>
      </Card>
      <div className="flex justify-center"><Button size="sm" variant="ghost" className="text-danger" onClick={() => setDialog("delete")}><Icon name="trash" className="size-3.5" />حذف الكتاب</Button></div>

      {dialog === "edit" && <BookDialog book={b} books={data.books} onClose={() => setDialog(null)} onSaved={() => setDialog(null)} />}
      {dialog === "read" && <ReadingDialog book={b} onClose={() => setDialog(null)} />}
      {dialog === "quote" && <QuoteDialog book={b} onClose={() => setDialog(null)} />}
      {(dialog === "link-goal" || dialog === "link-note") && (
        <EntityPicker title={dialog === "link-goal" ? "اختر هدفاً" : "اختر ملاحظة"} onClose={() => setDialog(null)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === (dialog === "link-goal" ? "goal" : "note"))}
          onPick={(item) => (dialog === "link-goal" ? kernel.links.link({ type: RESOURCE_ENTITY, id: b.id }, { type: "goal", id: item.id }, "serves") : kernel.links.link({ type: "note", id: item.id }, { type: RESOURCE_ENTITY, id: b.id }, "about"))} />
      )}
      {dialog === "delete" && (
        <Dialog open onClose={() => setDialog(null)} title={`حذف «${b.title}»؟`} footer={<><Button variant="ghost" onClick={() => setDialog(null)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removeBook(b.id); onBack(); }}>حذف</Button></>}>
          <p className="text-sm">يُحذف الكتاب من مكتبتك (يمكن استعادته من النسخة الاحتياطية). جلساته واقتباساته تبقى محفوظة، والملاحظات المرتبطة لا تتأثر.</p>
        </Dialog>
      )}
    </div>
  );
}

function LinkChips({ rows, onUnlink, empty }: { rows: { id: string; info?: { title: string; icon: string; path: string } }[]; onUnlink: (id: string) => void; empty: string }) {
  if (!rows.length) return <p className="text-xs text-muted">{empty}</p>;
  return (
    <ul className="flex flex-wrap gap-1.5">{rows.map((l) => (
      <li key={l.id} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs">
        <Icon name={l.info!.icon} className="size-3.5 text-muted" /><AppLink to={l.info!.path} className="hover:text-accent">{l.info!.title}</AppLink>
        <button type="button" aria-label={`إزالة ربط ${l.info!.title}`} className="text-faint hover:text-danger" onClick={() => onUnlink(l.id)}><Icon name="close" className="size-3" /></button>
      </li>
    ))}</ul>
  );
}

/* -------------------------------- dialogs -------------------------------- */
/** Shrinks a picked image to a small JPEG cover on the device (nothing is uploaded). */
async function toCover(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("اختر صورة");
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("تعذّر فتح الصورة")); i.src = url; });
    const scale = Math.min(1, 360 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.8);
  } finally { URL.revokeObjectURL(url); }
}

function BookDialog({ book, books, onClose, onSaved }: { book?: Book; books: Book[]; onClose: () => void; onSaved: (id: string) => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [d, setD] = useState({
    title: book?.title ?? "", author: book?.author ?? "", total: book?.total ?? 200, status: (book?.status ?? "want") as ReadingStatus,
    cover: book?.cover ?? null, category: book?.category ?? "", language: book?.language ?? "العربية",
    summary: book?.summary ?? "", benefits: (book?.benefits ?? []).join("\n"), rating: book?.rating ?? null,
    startedOn: isoDay(book?.startedAt) ?? "", finishedOn: isoDay(book?.finishedAt) ?? "",
  });
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const save = async () => {
    setError("");
    try {
      const saved = await service.saveBook({ id: book?.id, ...d, benefits: d.benefits.split("\n"), startedOn: d.startedOn || null, finishedOn: d.status === "done" ? d.finishedOn || localDate() : d.finishedOn || null });
      onSaved(saved.id);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Dialog open wide onClose={onClose} title={book ? "تعديل الكتاب" : "كتاب جديد"} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save} disabled={!d.title.trim()}>حفظ</Button></>}>
      <div className="grid gap-4 sm:grid-cols-[120px_1fr]">
        <div className="space-y-2">
          <BookCover book={{ title: d.title || "كتاب", cover: d.cover, author: d.author }} className="aspect-[2/3] w-full" />
          <label className="block cursor-pointer text-center text-xs text-accent">
            {d.cover ? "تغيير الغلاف" : "إضافة غلاف"}
            <input type="file" accept="image/*" className="sr-only" aria-label="صورة الغلاف" onChange={async (e) => { const file = e.target.files?.[0]; if (file) try { set({ cover: await toCover(file) }); } catch (x) { setError(x instanceof Error ? x.message : String(x)); } }} />
          </label>
          {d.cover && <button type="button" className="block w-full text-center text-[11px] text-muted" onClick={() => set({ cover: null })}>إزالة الغلاف</button>}
        </div>
        <div className="space-y-3">
          <Field label="العنوان"><Input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="المؤلف"><Input value={d.author} onChange={(e) => set({ author: e.target.value })} /></Field>
            <Field label="عدد الصفحات"><Input type="number" min={1} value={d.total} onChange={(e) => set({ total: Math.max(1, Number(e.target.value) || 1) })} /></Field>
            <Field label="التصنيف"><Input list="book-categories" value={d.category} onChange={(e) => set({ category: e.target.value })} placeholder="فكر، تاريخ، تطوير ذات…" /></Field>
            <Field label="اللغة"><Input list="book-languages" value={d.language} onChange={(e) => set({ language: e.target.value })} /></Field>
          </div>
          <datalist id="book-categories">{distinct(books, "category").map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="book-languages">{[...new Set([...LANGS, ...distinct(books, "language")])].map((c) => <option key={c} value={c} />)}</datalist>
          <ChoiceChips value={d.status} onChange={(status) => set({ status })} items={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="تاريخ البداية"><Input type="date" value={d.startedOn} onChange={(e) => set({ startedOn: e.target.value })} /></Field>
            <Field label="تاريخ الإنهاء"><Input type="date" value={d.finishedOn} onChange={(e) => set({ finishedOn: e.target.value })} /></Field>
          </div>
          <Field label="الملخص"><Textarea rows={3} value={d.summary} onChange={(e) => set({ summary: e.target.value })} /></Field>
          <Field label="الفوائد (فائدة في كل سطر)"><Textarea rows={3} value={d.benefits} onChange={(e) => set({ benefits: e.target.value })} /></Field>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
      </div>
    </Dialog>
  );
}

function ReadingDialog({ book, onClose }: { book: Book; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [page, setPage] = useState(Math.min(book.total, book.progress + 20));
  const [minutes, setMinutes] = useState(20);
  const [date, setDate] = useState(localDate());
  const [note, setNote] = useState("");
  const [track, setTrack] = useState(false);
  const now = new Date(Date.now() - 20 * 60000);
  const [start, setStart] = useState(`${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`);
  const [error, setError] = useState("");
  const save = async () => {
    setError("");
    try {
      const r = await service.logReading(book.id, { toPage: page, date, minutes, note, time: track ? { start } : undefined });
      if (r.habitError) setError(`سُجّلت القراءة؛ تعذّر تسجيل العادة المرتبطة: ${r.habitError}`); else onClose();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Dialog open onClose={onClose} title={`قراءة: ${book.title}`} footer={<><Button variant="ghost" onClick={onClose}>إغلاق</Button><Button onClick={save}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="وصلت إلى الصفحة" hint={`كنت عند ${book.progress} من ${book.total}`}><Input type="number" min={0} max={book.total} value={page} onChange={(e) => setPage(Number(e.target.value))} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="المدة بالدقائق (اختياري)"><Input type="number" min={0} value={minutes} onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0))} /></Field>
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        {minutes > 0 && <SwitchField checked={track} onChange={setTrack} label="أضف المدة إلى «تتبع الوقت»" hint="سجل وقت واحد في التقويم تشير إليه الجلسة" />}
        {track && <Field label="بدأت في"><Input type="time" value={start} onChange={(e) => setStart(e.target.value || start)} /></Field>}
        <Field label="ملاحظة (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {page >= book.total && <p className="rounded-xl bg-accent/10 p-3 text-sm text-accent">سيُسجّل الكتاب مكتملاً</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function QuoteDialog({ book, onClose }: { book: Book; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const [text, setText] = useState("");
  const [page, setPage] = useState<number | "">(book.progress || "");
  return (
    <Dialog open onClose={onClose} title="اقتباس" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!text.trim()} onClick={async () => { await service.addHighlight(book.id, text, page === "" ? null : page); onClose(); }}>حفظ</Button></>}>
      <Field label="الاقتباس"><Textarea autoFocus rows={3} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <Field label="الصفحة"><Input type="number" value={page} onChange={(e) => setPage(e.target.value ? Number(e.target.value) : "")} className="w-28" /></Field>
    </Dialog>
  );
}

function SettingsDialog({ data, onClose }: { data: LibraryData; onClose: () => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const kernel = useKernel();
  const habits = useLiveQuery(async () => (await kernel.entities.search("", 200)).filter((x) => x.type === "habit"), [kernel]);
  const [areaId, setAreaId] = useState(data.settings.areaId ?? "");
  const [habitId, setHabitId] = useState(data.settings.habitId ?? "");
  const [target, setTarget] = useState(data.settings.yearlyBooks);
  return (
    <Dialog open onClose={onClose} title="إعدادات المكتبة" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.saveSettings({ areaId: areaId || null, habitId: habitId || null, yearlyBooks: Math.max(1, target) }); onClose(); }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="عدد الكتب المستهدف هذا العام"><Input type="number" min={1} value={target} onChange={(e) => setTarget(Number(e.target.value) || 1)} /></Field>
        <Field label="مجال الحياة" hint="تظهر المكتبة وكتبك الحالية في صفحة هذا المجال"><Select value={areaId} onChange={(e) => setAreaId(e.target.value)}><option value="">بدون</option><AreaOptions value={areaId || null} /></Select></Field>
        <Field label="عادة القراءة (اختياري)" hint="كل جلسة قراءة تُسجَّل في سجل هذه العادة لذلك اليوم: تمّ، أو عدد الصفحات، أو الدقائق — حسب نوع العادة. سجل واحد لا يتكرر.">
          <Select value={habitId} onChange={(e) => setHabitId(e.target.value)}><option value="">بدون</option>{habits?.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}</Select>
        </Field>
      </div>
    </Dialog>
  );
}

