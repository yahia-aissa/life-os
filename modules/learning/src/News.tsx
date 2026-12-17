import { formatDay, localDate } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery, useModuleContext, useQueryParam, useSharedLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, CheckboxField, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, Select, Tabs, Textarea } from "@life-os/ui";
import { useMemo, useState } from "react";
import { articleDay, createLearningService, filterArticles, readFeed, type Article, type ArticleFilter, type FeedItem } from "./service";
import { ARTICLE_STATUS_LABEL, MODULE_ID, RESOURCE_ENTITY, type Interest, type NewsSource } from "./types";

type Section = "articles" | "sources" | "interests";
const SECTIONS: { value: Section; label: string }[] = [{ value: "articles", label: "المقالات وقائمة القراءة" }, { value: "sources", label: "المصادر" }, { value: "interests", label: "الاهتمامات" }];
const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

function useNews() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createLearningService(ctx), [ctx]);
  const data = useSharedLiveQuery(ctx, "news", async () => {
    const [articles, interests, sources] = await Promise.all([service.listArticles(), service.listInterests(), service.listSources()]);
    return { articles, interests, sources };
  });
  return { service, data };
}
type NData = NonNullable<ReturnType<typeof useNews>["data"]>;
type Service = ReturnType<typeof createLearningService>;
type Draft = { title: string; url: string; sourceId?: string | null; publishedAt?: string | null; interestIds?: string[] };

/** News & general knowledge (ADR-0021): saved articles, sources (RSS when the site allows), interests. */
export function News() {
  const { service, data } = useNews();
  const [sectionParam, setSection] = useQueryParam("section");
  const [articleId, setArticleId] = useQueryParam("article");
  const [adding, setAdding] = useState<Draft | null>(null);
  if (!data) return <div className="h-40 animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  if (articleId) {
    const a = data.articles.find((x) => x.id === articleId);
    return a ? <ArticlePage data={data} service={service} a={a} onBack={() => setArticleId(null)} /> : <Card><p className="mb-3 text-sm">المقال غير موجود أو حُذف.</p><Button size="sm" variant="ghost" onClick={() => setArticleId(null)}>المقالات</Button></Card>;
  }
  const section: Section = SECTIONS.some((s) => s.value === sectionParam) ? (sectionParam as Section) : "articles";
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex-1 overflow-x-auto"><Tabs value={section} onChange={(v) => setSection(v === "articles" ? null : v)} items={SECTIONS} /></div>
        <Button onClick={() => setAdding({ title: "", url: "" })}><Icon name="plus" className="size-4" />مقال</Button>
      </div>
      {section === "articles" && <Articles data={data} service={service} open={setArticleId} />}
      {section === "sources" && <Sources data={data} service={service} onSave={setAdding} />}
      {section === "interests" && <Interests data={data} service={service} />}
      {adding && <ArticleDialog data={data} service={service} draft={adding} onClose={() => setAdding(null)} />}
    </div>
  );
}

/* -------------------------------- articles -------------------------------- */
function Articles({ data, service, open }: { data: NData; service: Service; open: (id: string) => void }) {
  const [f, setF] = useState<ArticleFilter>({ q: "", interestId: "", sourceId: "", status: "want", period: "" });
  const set = (p: Partial<ArticleFilter>) => setF((x) => ({ ...x, ...p }));
  const today = localDate();
  const list = filterArticles(data.articles, f, today);
  const count = (status: ArticleFilter["status"]) => filterArticles(data.articles, { ...f, status }, today).length;
  if (!data.articles.length) {
    return <Card><EmptyState icon="news" title="لا مقالات محفوظة" hint="احفظ رابط مقال قرأته أو تريد قراءته، أو أضف مصادرك المفضلة واقرأ خلاصاتها (RSS) واحفظ منها ما يهمك." /></Card>;
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ChoiceChips value={f.status} onChange={(status) => set({ status })} items={[{ value: "want" as const, label: `${ARTICLE_STATUS_LABEL.want} (${count("want")})` }, { value: "done" as const, label: `${ARTICLE_STATUS_LABEL.done} (${count("done")})` }, { value: "favorite" as const, label: `المفضلة (${count("favorite")})` }, { value: "" as const, label: "الكل" }]} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Input value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="ابحث في العناوين والفوائد…" aria-label="بحث في المقالات" className="min-w-44 flex-1" />
        <Select aria-label="الاهتمام" value={f.interestId} onChange={(e) => set({ interestId: e.target.value })} className="w-36"><option value="">كل الاهتمامات</option>{data.interests.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</Select>
        <Select aria-label="المصدر" value={f.sourceId} onChange={(e) => set({ sourceId: e.target.value })} className="w-36"><option value="">كل المصادر</option>{data.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
        <Select aria-label="التاريخ" value={f.period} onChange={(e) => set({ period: e.target.value as ArticleFilter["period"] })} className="w-36"><option value="">أي وقت</option><option value="7">آخر 7 أيام</option><option value="30">آخر 30 يوماً</option><option value="365">آخر سنة</option></Select>
      </div>
      <Card>
        {list.length ? (
          <ul className="divide-y divide-line/60">{list.map((a) => <ArticleRow key={a.id} a={a} data={data} service={service} open={open} />)}</ul>
        ) : <p className="text-sm text-muted">لا مقالات تطابق التصفية.</p>}
      </Card>
    </div>
  );
}

function ArticleRow({ a, data, service, open }: { a: Article; data: NData; service: Service; open: (id: string) => void }) {
  const source = data.sources.find((s) => s.id === a.sourceId);
  return (
    <li className="flex items-start gap-3 py-2.5">
      <button type="button" aria-label={a.favorite ? `إزالة ${a.title} من المفضلة` : `إضافة ${a.title} إلى المفضلة`} aria-pressed={a.favorite} className={cn("mt-0.5", a.favorite ? "text-accent" : "text-faint hover:text-accent")} onClick={() => service.toggleFavorite(a.id)}><Icon name="star" className="size-4" /></button>
      <button type="button" className="min-w-0 flex-1 text-start" onClick={() => open(a.id)}>
        <span className={cn("block text-sm font-medium hover:text-accent", a.status === "done" && "text-muted")}>{a.title}</span>
        <span className="block truncate text-[11px] text-muted">{[source?.name ?? host(a.url), formatDay(articleDay(a), { year: true }), a.interestIds.map((i) => data.interests.find((x) => x.id === i)?.name).filter(Boolean).join("، "), a.benefits.length ? `${a.benefits.length} فوائد` : ""].filter(Boolean).join(" · ")}</span>
      </button>
      <a href={a.url} target="_blank" rel="noopener noreferrer" aria-label={`فتح ${a.title}`} className="mt-0.5 text-muted hover:text-accent"><Icon name="external" className="size-4" /></a>
      <Button size="sm" variant="ghost" onClick={() => service.setArticleStatus(a.id, a.status === "done" ? "want" : "done")}>{a.status === "done" ? "إعادة للقائمة" : "قرأته"}</Button>
    </li>
  );
}

function ArticlePage({ data, service, a, onBack }: { data: NData; service: Service; a: Article; onBack: () => void }) {
  const kernel = useKernel();
  const [benefit, setBenefit] = useState("");
  const [edit, setEdit] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState("");
  const me = { type: RESOURCE_ENTITY, id: a.id };
  const notes = useLiveQuery(async () => {
    const links = await kernel.links.to(me, "about");
    return kernel.entities.resolveMany("note", links.filter((l) => l.sourceType === "note").map((l) => l.sourceId));
  }, [kernel, a.id]);
  const source = data.sources.find((s) => s.id === a.sourceId);
  const toNote = async (text: string) => {
    const n = await kernel.runTool<{ id: string }>("notes_create", { title: `فائدة: ${a.title}`.slice(0, 120), text: `${text}\n\nالمصدر: ${a.title}\n${a.url}` });
    await kernel.links.link({ type: "note", id: n.id }, me, "about");
    setMsg("حُفظت ملاحظة في «الملاحظات» مرتبطة بالمقال");
  };
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />المقالات</Button>
      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-xl font-semibold">{a.title}</h2>
            <p className="text-sm text-muted">{[source?.name ?? host(a.url), a.publishedAt ? `نُشر ${formatDay(a.publishedAt, { year: true })}` : `حُفظ ${formatDay(articleDay(a), { year: true })}`].join(" · ")}</p>
            <div className="flex flex-wrap gap-1">{a.interestIds.map((i) => data.interests.find((x) => x.id === i)).filter(Boolean).map((i) => <Badge key={i!.id}>{i!.name}</Badge>)}</div>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-[image:var(--grad-accent)] px-3 text-sm font-semibold text-on-grad hover:brightness-110"><Icon name="external" className="size-3.5" />فتح المقال</a>
            <Button size="sm" variant="subtle" onClick={() => service.setArticleStatus(a.id, a.status === "done" ? "want" : "done")}>{a.status === "done" ? "إعادة لـ«للقراءة لاحقاً»" : "قرأته"}</Button>
            <Button size="sm" variant="ghost" aria-pressed={a.favorite} onClick={() => service.toggleFavorite(a.id)}><Icon name="star" className={cn("size-3.5", a.favorite && "text-accent")} />{a.favorite ? "في المفضلة" : "مفضلة"}</Button>
            <Button size="sm" variant="ghost" onClick={() => setEdit(true)}><Icon name="edit" className="size-3.5" />تعديل</Button>
          </div>
        </div>
        <p className="mt-2 text-xs text-muted">الحالة: {a.status === "done" ? ARTICLE_STATUS_LABEL.done : ARTICLE_STATUS_LABEL.want}</p>
      </Card>
      <Card>
        <CardHeader title={`الفوائد والمعارف (${a.benefits.length})`} icon="sparkles" />
        {a.benefits.length ? (
          <ul className="mb-3 space-y-2">{a.benefits.map((b, i) => (
            <li key={i} className="flex items-start gap-2 text-sm">
              <span className="min-w-0 flex-1 whitespace-pre-line">{b}</span>
              <Button size="sm" variant="ghost" onClick={() => toNote(b)}><Icon name="notebook" className="size-3.5" />ملاحظة</Button>
              <Button size="icon" variant="ghost" className="size-7" aria-label="حذف الفائدة" onClick={() => service.removeBenefit(a.id, i)}><Icon name="trash" className="size-3.5" /></Button>
            </li>
          ))}</ul>
        ) : <p className="mb-3 text-xs text-muted">ما الذي استفدته من هذا المقال؟ سجّله هنا، وحوّل ما تريد الاحتفاظ به إلى ملاحظة.</p>}
        <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); try { await service.addBenefit(a.id, benefit); setBenefit(""); } catch (x) { setMsg(err(x)); } }}>
          <Textarea rows={2} value={benefit} onChange={(e) => setBenefit(e.target.value)} placeholder="فائدة أو معلومة" aria-label="فائدة جديدة" className="flex-1" />
          <Button type="submit" size="sm" disabled={!benefit.trim()}>إضافة</Button>
        </form>
        {msg && <p role="status" className="mt-2 text-xs text-muted">{msg}</p>}
      </Card>
      <Card>
        <CardHeader title="ملاحظات مرتبطة" icon="notebook" />
        {notes?.length ? <ul className="space-y-1 text-sm">{notes.map((n) => <li key={n.id}><AppLink to={n.path} className="hover:text-accent">{n.title}</AppLink></li>)}</ul> : <p className="text-xs text-muted">الملاحظات تبقى في «الملاحظات» وترتبط بالمقال.</p>}
      </Card>
      <div className="flex justify-center"><Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirm(true)}><Icon name="trash" className="size-3.5" />حذف المقال</Button></div>
      {edit && <ArticleDialog data={data} service={service} article={a} draft={a} onClose={() => setEdit(false)} />}
      {confirm && (
        <Dialog open onClose={() => setConfirm(false)} title="حذف المقال؟" footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removeBook(a.id); onBack(); }}>حذف</Button></>}>
          <p className="text-sm">يُحذف من قائمتك مع فوائده. الملاحظات المرتبطة تبقى في «الملاحظات».</p>
        </Dialog>
      )}
    </div>
  );
}

/* --------------------------------- sources -------------------------------- */
function Sources({ data, service, onSave }: { data: NData; service: Service; onSave: (d: Draft) => void }) {
  const [edit, setEdit] = useState<NewsSource | "new" | null>(null);
  const [feeds, setFeeds] = useState<Record<string, { loading?: boolean; error?: string; items?: FeedItem[] }>>({});
  const saved = new Set(data.articles.map((a) => a.url));
  const load = async (s: NewsSource) => {
    setFeeds((f) => ({ ...f, [s.id]: { loading: true } }));
    try { const r = await readFeed(s.feedUrl); setFeeds((f) => ({ ...f, [s.id]: { items: r.items } })); } catch (e) { setFeeds((f) => ({ ...f, [s.id]: { error: err(e) } })); }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2"><p className="flex-1 text-sm text-muted">مواقعك المفضلة. إن كان للموقع خلاصة RSS تُقرأ مباشرة من المتصفح حين يسمح الموقع بذلك، دون أي خدمة وسيطة.</p><Button variant="subtle" onClick={() => setEdit("new")}><Icon name="plus" className="size-4" />مصدر</Button></div>
      {!data.sources.length ? <Card><EmptyState icon="rss" title="لا مصادر بعد" hint="أضف المواقع التي تتابعها، ورابط خلاصتها (RSS) إن وُجد." /></Card> : (
        <div className="space-y-3">{data.sources.map((s) => {
          const feed = feeds[s.id];
          return (
            <Card key={s.id}>
              <div className="flex flex-wrap items-center gap-2">
                <Icon name={s.feedUrl ? "rss" : "news"} className="size-5 text-muted" />
                <button type="button" className="min-w-0 flex-1 text-start" onClick={() => setEdit(s)}>
                  <span className="block font-semibold hover:text-accent">{s.name}</span>
                  <span className="block truncate text-[11px] text-muted">{[host(s.url), s.interestIds.map((i) => data.interests.find((x) => x.id === i)?.name).filter(Boolean).join("، "), `${data.articles.filter((a) => a.sourceId === s.id).length} مقالات محفوظة`].filter(Boolean).join(" · ")}</span>
                </button>
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline">زيارة الموقع</a>
                {s.feedUrl && <Button size="sm" variant="subtle" disabled={feed?.loading} onClick={() => load(s)}><Icon name="rss" className="size-3.5" />{feed?.loading ? "يقرأ…" : feed?.items ? "تحديث" : "قراءة الخلاصة"}</Button>}
                <Button size="sm" variant="ghost" onClick={() => onSave({ title: "", url: "", sourceId: s.id, interestIds: s.interestIds })}><Icon name="plus" className="size-3.5" />مقال منه</Button>
              </div>
              {feed?.error && <p role="alert" className="mt-2 text-xs text-warn">{feed.error}</p>}
              {feed?.items && (
                feed.items.length ? (
                  <ul className="mt-3 divide-y divide-line/60 border-t border-line/60">{feed.items.map((it) => (
                    <li key={it.url} className="flex items-start gap-2 py-2 text-sm">
                      <span className="min-w-0 flex-1"><a href={it.url} target="_blank" rel="noopener noreferrer" className="hover:text-accent">{it.title}</a>{it.date && <span className="ms-1 text-[11px] text-muted">{formatDay(it.date)}</span>}</span>
                      {saved.has(it.url) ? <Badge>محفوظ</Badge> : <Button size="sm" variant="ghost" onClick={() => service.saveArticle({ title: it.title, url: it.url, sourceId: s.id, publishedAt: it.date, interestIds: s.interestIds })}>حفظ</Button>}
                    </li>
                  ))}</ul>
                ) : <p className="mt-2 text-xs text-muted">الخلاصة فارغة.</p>
              )}
            </Card>
          );
        })}</div>
      )}
      {edit && <SourceDialog data={data} service={service} source={edit === "new" ? undefined : edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

/* -------------------------------- interests ------------------------------- */
function Interests({ data, service }: { data: NData; service: Service }) {
  const [name, setName] = useState("");
  const [edit, setEdit] = useState<Interest | null>(null);
  const [error, setError] = useState("");
  return (
    <Card>
      <CardHeader title="اهتماماتك المعرفية" icon="tags" action={<Button size="sm" variant="ghost" onClick={() => service.addSuggestedInterests()}>أضف المقترحة الناقصة</Button>} />
      <ul className="mb-3 space-y-1.5">{data.interests.map((i) => (
        <li key={i.id} className="flex items-center gap-2 text-sm">
          {edit?.id === i.id ? (
            <form className="flex flex-1 gap-2" onSubmit={async (e) => { e.preventDefault(); try { await service.saveInterest(edit); setEdit(null); setError(""); } catch (x) { setError(err(x)); } }}>
              <Input autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} aria-label={`اسم ${i.name}`} className="h-8 flex-1" /><Button size="sm" type="submit">حفظ</Button>
            </form>
          ) : <button type="button" className="flex-1 text-start hover:text-accent" onClick={() => setEdit(i)}>{i.name}</button>}
          <span className="text-[11px] text-muted">{data.articles.filter((a) => a.interestIds.includes(i.id)).length} مقالات</span>
          <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف ${i.name}`} onClick={() => service.removeInterest(i.id)}><Icon name="trash" className="size-3.5" /></Button>
        </li>
      ))}</ul>
      <form className="flex gap-2" onSubmit={async (e) => { e.preventDefault(); try { await service.saveInterest({ name }); setName(""); setError(""); } catch (x) { setError(err(x)); } }}>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="التاريخ، الصحة، الفلك…" aria-label="اهتمام جديد" className="h-9 flex-1" />
        <Button size="sm" type="submit" disabled={!name.trim()}>إضافة</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      <p className="mt-2 text-[11px] text-muted">حذف الاهتمام لا يحذف مقالاته ولا مصادره.</p>
    </Card>
  );
}

/* --------------------------------- dialogs -------------------------------- */
function InterestPicker({ data, value, onChange }: { data: NData; value: string[]; onChange: (v: string[]) => void }) {
  if (!data.interests.length) return <p className="text-[11px] text-muted">أضف اهتماماتك من «الاهتمامات».</p>;
  return <div className="flex flex-wrap gap-3">{data.interests.map((i) => <CheckboxField key={i.id} checked={value.includes(i.id)} onChange={(v) => onChange(v ? [...value, i.id] : value.filter((x) => x !== i.id))} label={i.name} />)}</div>;
}

function ArticleDialog({ data, service, draft, article, onClose }: { data: NData; service: Service; draft: Draft; article?: Article; onClose: () => void }) {
  const [d, setD] = useState({ title: draft.title, url: draft.url, sourceId: draft.sourceId ?? "", publishedAt: draft.publishedAt ?? "", interestIds: draft.interestIds ?? [], status: (article?.status === "done" ? "done" : "want") as "want" | "done" });
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title={article ? "تعديل المقال" : "حفظ مقال"} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!d.title.trim() || !d.url.trim()} onClick={async () => {
      try {
        const r = await service.saveArticle({ id: article?.id, title: d.title, url: d.url, sourceId: d.sourceId || null, publishedAt: d.publishedAt || null, interestIds: d.interestIds, status: d.status });
        if (r.existed) { setError(`هذا الرابط محفوظ مسبقاً: «${r.article.title}»`); return; }
        onClose();
      } catch (e) { setError(err(e)); }
    }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="رابط المقال"><Input autoFocus={!article} dir="ltr" value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://" /></Field>
        <Field label="العنوان"><Input value={d.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="المصدر"><Select value={d.sourceId} onChange={(e) => { const s = data.sources.find((x) => x.id === e.target.value); set({ sourceId: e.target.value, interestIds: d.interestIds.length || !s ? d.interestIds : s.interestIds }); }}><option value="">—</option>{data.sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
          <Field label="تاريخ النشر (اختياري)"><Input type="date" value={d.publishedAt} onChange={(e) => set({ publishedAt: e.target.value })} /></Field>
        </div>
        <div><p className="mb-1 text-xs font-semibold">الاهتمامات</p><InterestPicker data={data} value={d.interestIds} onChange={(interestIds) => set({ interestIds })} /></div>
        <ChoiceChips value={d.status} onChange={(status) => set({ status })} items={[{ value: "want" as const, label: ARTICLE_STATUS_LABEL.want }, { value: "done" as const, label: ARTICLE_STATUS_LABEL.done }]} />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function SourceDialog({ data, service, source, onClose }: { data: NData; service: Service; source?: NewsSource; onClose: () => void }) {
  const [d, setD] = useState({ name: source?.name ?? "", url: source?.url ?? "", feedUrl: source?.feedUrl ?? "", interestIds: source?.interestIds ?? [], note: source?.note ?? "" });
  const [error, setError] = useState("");
  const [check, setCheck] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title={source ? "تعديل المصدر" : "مصدر جديد"} footer={<>
      {source && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeSource(source.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button>
      <Button disabled={!d.name.trim() || !d.url.trim()} onClick={async () => { try { await service.saveSource({ id: source?.id, ...d }); onClose(); } catch (e) { setError(err(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="الاسم"><Input autoFocus value={d.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="رابط الموقع"><Input dir="ltr" value={d.url} onChange={(e) => set({ url: e.target.value })} placeholder="https://" /></Field>
        <Field label="رابط الخلاصة RSS (اختياري)" hint="غالباً /feed أو /rss — يظهر في الموقع بأيقونة RSS">
          <div className="flex gap-2">
            <Input dir="ltr" value={d.feedUrl} onChange={(e) => { set({ feedUrl: e.target.value }); setCheck(""); }} placeholder="https://…/feed" className="flex-1" />
            <Button size="sm" variant="ghost" disabled={!d.feedUrl.trim()} onClick={async () => { setCheck("يتحقق…"); try { const r = await readFeed(d.feedUrl.trim()); setCheck(`تعمل: ${r.items.length} عنصراً${r.title ? ` من «${r.title}»` : ""}`); } catch (e) { setCheck(err(e)); } }}>تحقق</Button>
          </div>
        </Field>
        {check && <p role="status" className="text-xs text-muted">{check}</p>}
        <div><p className="mb-1 text-xs font-semibold">الاهتمامات</p><InterestPicker data={data} value={d.interestIds} onChange={(interestIds) => set({ interestIds })} /></div>
        <Field label="ملاحظة (اختياري)"><Input value={d.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
