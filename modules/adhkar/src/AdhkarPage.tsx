import { AreaOptions, useKernel, useLiveQuery, useQueryParam } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, cn, Dialog, EmptyState, Field, GeometricPattern, Icon, Input, PageHeader, Select, Tabs, Textarea } from "@life-os/ui";
import { useState } from "react";
import { personalEntry, resolve, search, setById, suggestedSet, type Entry } from "./catalog";
import { BOOK, COLLECTIONS, TOPICS } from "./data/hisn";
import { useAdhkarData, type AdhkarData } from "./hooks";
import { Reader } from "./Reader";
import type { PersonalDua } from "./types";

type Tab = "overview" | "adhkar" | "duas" | "favorites";
const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "النظرة العامة" },
  { value: "adhkar", label: "الأذكار" },
  { value: "duas", label: "الأدعية" },
  { value: "favorites", label: "المفضلة" },
];

export function AdhkarPage() {
  const { data } = useAdhkarData();
  const [tabParam, setTab] = useQueryParam("tab");
  const [read, setRead] = useQueryParam("read");
  const [q, setQ] = useState("");
  const [dialog, setDialog] = useState<{ type: "settings" } | { type: "dua"; dua?: PersonalDua } | null>(null);
  if (!data) return <div className="mx-auto h-40 max-w-5xl animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  if (read) return <div className="pt-2"><Reader key={read} read={read} onExit={() => setRead(null)} /></div>;
  const tab: Tab = TABS.some((t) => t.value === tabParam) ? (tabParam as Tab) : "overview";
  const results = search(q, data.duas);
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="الأذكار والأدعية"
        subtitle="أذكار اليوم والليلة والأدعية المأثورة من «حصن المسلم»، وأدعيتك الخاصة"
        action={<div className="flex gap-2"><Button variant="ghost" onClick={() => setDialog({ type: "settings" })}><Icon name="settings" className="size-4" />الإعدادات</Button><Button onClick={() => setDialog({ type: "dua" })}><Icon name="plus" className="size-4" />دعاء شخصي</Button></div>}
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => setTab(v === "overview" ? null : v)} items={TABS} /></div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث في الأذكار والأدعية…" aria-label="بحث في الأذكار والأدعية" className="min-w-48 flex-1" />
      </div>

      {q.trim() ? (
        <Card>
          <CardHeader title={`نتائج البحث (${results.length})`} icon="search" />
          {results.length ? <ul className="divide-y divide-line/60">{results.slice(0, 60).map((r) => <EntryRow key={r.entry.id} entry={r.entry} where={r.where} data={data} onOpen={() => setRead(r.read)} />)}</ul> : <p className="text-sm text-muted">لا نتائج.</p>}
        </Card>
      ) : (
        <>
          {tab === "overview" && <Overview data={data} onRead={setRead} onSettings={() => setDialog({ type: "settings" })} />}
          {tab === "adhkar" && <AdhkarView onRead={setRead} data={data} />}
          {tab === "duas" && <DuasView data={data} onRead={setRead} onEdit={(dua) => setDialog({ type: "dua", dua })} />}
          {tab === "favorites" && <FavoritesView data={data} onRead={setRead} />}
        </>
      )}
      <p className="mt-6 text-center text-[11px] text-muted">النصوص المأثورة من: {BOOK}، كما نُشرت على موقع الكتاب، بعد مطابقتها بنسخة رقمية ثانية مستقلة. آيات القرآن تُقرأ من المصحف.</p>

      {dialog?.type === "settings" && <SettingsDialog data={data} onClose={() => setDialog(null)} />}
      {dialog?.type === "dua" && <DuaDialog dua={dialog.dua} onClose={() => setDialog(null)} />}
    </div>
  );
}

function EntryRow({ entry, where, data, onOpen }: { entry: Entry; where?: string; data: AdhkarData; onOpen: () => void }) {
  const { service } = useAdhkarData();
  const fav = data.favorites.includes(entry.id);
  return (
    <li className="flex items-start gap-3 py-2.5">
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-start">
        <span className="line-clamp-2 text-sm leading-relaxed">{entry.personal ? entry.title : entry.quran ? `قراءة: ${entry.quran}` : entry.text}</span>
        <span className="mt-0.5 flex flex-wrap gap-1.5 text-[11px] text-muted">
          {entry.personal ? <Badge tone="neutral">دعاء شخصي</Badge> : <Badge tone="accent">مأثور</Badge>}
          {where && <span>{where}</span>}
          {entry.count > 1 && <span>· {entry.count} مرات</span>}
        </span>
      </button>
      <Button size="icon" variant="ghost" className="size-8" aria-pressed={fav} aria-label={fav ? "إزالة من المفضلة" : "إضافة إلى المفضلة"} onClick={() => service.toggleFavorite(entry.id)}><Icon name="star" className={cn("size-4", fav && "text-accent")} /></Button>
    </li>
  );
}

/* ------------------------------- overview -------------------------------- */
function Overview({ data, onRead, onSettings }: { data: AdhkarData; onRead: (r: string) => void; onSettings: () => void }) {
  const kernel = useKernel();
  const today = useLiveQuery(async () => (await kernel.runTool<{ habits: { id: string; done: boolean }[] }>("habits_today", {}).catch(() => ({ habits: [] }))).habits, [kernel]);
  const suggested = setById(suggestedSet())!;
  const favs = data.favorites.map((f) => resolve(f, data.duas)).filter((x): x is Entry => !!x);
  return (
    <div className="space-y-4">
      <Card className="relative overflow-hidden">
        <GeometricPattern className="text-accent" />
        <div className="relative flex flex-wrap items-center gap-4">
          <div className="grid size-12 place-items-center rounded-2xl bg-accent/15 text-accent"><Icon name={suggested.icon} className="size-6" /></div>
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted">الآن</p>
            <p className="text-lg font-semibold">{suggested.name}</p>
            <p className="text-xs text-muted">{suggested.items.length} ذكراً</p>
          </div>
          <Button onClick={() => onRead(suggested.id)}><Icon name="book" className="size-4" />ابدأ القراءة</Button>
        </div>
      </Card>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {COLLECTIONS.map((c) => {
          const habitId = data.settings.habits[c.id];
          const done = habitId ? today?.find((h) => h.id === habitId)?.done : undefined;
          return (
            <button key={c.id} type="button" onClick={() => onRead(c.id)} className="relative overflow-hidden rounded-3xl border border-line bg-surface p-4 text-start transition-colors hover:border-accent/50">
              <GeometricPattern className="text-accent" opacity={0.04} />
              <span className="relative flex items-center gap-2"><Icon name={c.icon} className="size-4 text-accent" /><span className="font-semibold">{c.name}</span></span>
              <span className="relative mt-1 block text-xs text-muted">{c.items.length} ذكراً{habitId ? done ? " · تمّت اليوم" : " · مرتبطة بعادة" : ""}</span>
            </button>
          );
        })}
      </div>
      <Card>
        <CardHeader title="المفضلة" icon="star" />
        {favs.length ? <ul className="divide-y divide-line/60">{favs.slice(0, 6).map((e) => <EntryRow key={e.id} entry={e} data={data} onOpen={() => onRead("favorites")} />)}</ul> : <p className="text-xs text-muted">اضغط النجمة بجانب أي ذكر أو دعاء ليظهر هنا.</p>}
      </Card>
      {!Object.keys(data.settings.habits).length && <p className="text-center text-xs text-muted">اربط أذكار الصباح والمساء بعاداتك من <button type="button" className="text-accent" onClick={onSettings}>الإعدادات</button>: إتمام القراءة يسجّل ممارسة العادة مرة واحدة في اليوم.</p>}
    </div>
  );
}

/* --------------------------------- lists --------------------------------- */
function AdhkarView({ onRead, data }: { onRead: (r: string) => void; data: AdhkarData }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      {COLLECTIONS.map((c) => (
        <Card key={c.id}>
          <div className="flex flex-wrap items-center gap-2">
            <Icon name={c.icon} className="size-4 text-accent" />
            <p className="flex-1 font-semibold">{c.name} <span className="text-xs font-normal text-muted">· {c.items.length}</span></p>
            <Button size="sm" variant="ghost" aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>{open === c.id ? "إخفاء" : "عرض النصوص"}</Button>
            <Button size="sm" onClick={() => onRead(c.id)}><Icon name="book" className="size-3.5" />قراءة</Button>
          </div>
          {open === c.id && <ul className="mt-2 divide-y divide-line/60">{c.items.map((id) => <EntryRow key={id} entry={resolve(id, [])!} data={data} onOpen={() => onRead(c.id)} />)}</ul>}
        </Card>
      ))}
    </div>
  );
}

function DuasView({ data, onRead, onEdit }: { data: AdhkarData; onRead: (r: string) => void; onEdit: (d: PersonalDua) => void }) {
  const [topic, setTopic] = useState(TOPICS[0]!.id);
  const t = TOPICS.find((x) => x.id === topic)!;
  return (
    <div className="grid gap-4 md:grid-cols-[220px_1fr]">
      <nav aria-label="مواضيع الأدعية" className="flex gap-1 overflow-x-auto md:flex-col">
        {TOPICS.map((x) => <button key={x.id} type="button" aria-pressed={x.id === topic} onClick={() => setTopic(x.id)} className={cn("shrink-0 rounded-xl px-3 py-2 text-start text-sm", x.id === topic ? "bg-accent/15 text-accent" : "text-muted hover:bg-surface-2")}>{x.name}</button>)}
        <button type="button" aria-pressed={topic === "personal"} onClick={() => setTopic("personal")} className={cn("shrink-0 rounded-xl px-3 py-2 text-start text-sm", topic === "personal" ? "bg-accent/15 text-accent" : "text-muted hover:bg-surface-2")}>أدعيتي ({data.duas.length})</button>
      </nav>
      <div className="space-y-3">
        {topic === "personal" ? (
          <Card>
            <CardHeader title="أدعيتي" icon="edit" action={data.duas.length ? <Button size="sm" onClick={() => onRead("personal")}><Icon name="book" className="size-3.5" />قراءة</Button> : undefined} />
            {data.duas.length ? (
              <ul className="divide-y divide-line/60">{data.duas.map((d) => <li key={d.id} className="flex items-start gap-2"><div className="flex-1"><EntryRowStatic entry={personalEntry(d)} /></div><Button size="icon" variant="ghost" className="mt-2 size-8" aria-label={`تعديل ${d.title}`} onClick={() => onEdit(d)}><Icon name="edit" className="size-3.5" /></Button></li>)}</ul>
            ) : <EmptyState icon="edit" title="لا أدعية شخصية بعد" hint="أضف أدعيتك بكلماتك؛ تظهر مميزة عن الأدعية المأثورة." />}
          </Card>
        ) : t.chapters.map((ch, i) => (
          <Card key={ch.name}>
            <div className="mb-1 flex items-center gap-2"><p className="flex-1 text-sm font-semibold">{ch.name}</p><Button size="sm" variant="subtle" onClick={() => onRead(`chapter:${t.id}:${i}`)}><Icon name="book" className="size-3.5" />قراءة</Button></div>
            <ul className="divide-y divide-line/60">{ch.items.map((id) => <EntryRow key={id} entry={resolve(id, [])!} data={data} onOpen={() => onRead(`chapter:${t.id}:${i}`)} />)}</ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

function EntryRowStatic({ entry }: { entry: Entry }) {
  return (
    <div className="py-2.5">
      <p className="text-sm font-semibold">{entry.personal ? entry.title : ""}</p>
      <p className="line-clamp-3 text-sm leading-relaxed">{entry.text}</p>
      {entry.personal && entry.topic && <p className="text-[11px] text-muted">{entry.topic}</p>}
    </div>
  );
}

function FavoritesView({ data, onRead }: { data: AdhkarData; onRead: (r: string) => void }) {
  const favs = data.favorites.map((f) => resolve(f, data.duas)).filter((x): x is Entry => !!x);
  if (!favs.length) return <Card><EmptyState icon="star" title="لا مفضلة بعد" hint="اضغط النجمة بجانب أي ذكر أو دعاء، أو أثناء القراءة." /></Card>;
  return (
    <Card>
      <CardHeader title={`المفضلة (${favs.length})`} icon="star" action={<Button size="sm" onClick={() => onRead("favorites")}><Icon name="book" className="size-3.5" />قراءة الكل</Button>} />
      <ul className="divide-y divide-line/60">{favs.map((e) => <EntryRow key={e.id} entry={e} data={data} onOpen={() => onRead("favorites")} />)}</ul>
    </Card>
  );
}

/* -------------------------------- dialogs -------------------------------- */
function SettingsDialog({ data, onClose }: { data: AdhkarData; onClose: () => void }) {
  const { service } = useAdhkarData();
  const kernel = useKernel();
  const habits = useLiveQuery(async () => (await kernel.entities.search("", 200)).filter((x) => x.type === "habit"), [kernel]);
  const [areaId, setAreaId] = useState(data.settings.areaId ?? "");
  const [links, setLinks] = useState<Record<string, string>>(data.settings.habits);
  const [msg, setMsg] = useState("");
  const create = async (setId: string) => {
    try {
      const set = setById(setId)!;
      const h = await kernel.runTool<{ id: string }>("habits_create", { name: set.name, measure: "binary", timeOfDay: setId === "morning" || setId === "waking" ? "morning" : setId === "evening" || setId === "sleep" ? "evening" : "anytime" });
      setLinks((l) => ({ ...l, [setId]: h.id }));
      setMsg(`أُنشئت عادة «${set.name}» في صفحة العادات`);
    } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Dialog open onClose={onClose} title="إعدادات الأذكار" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { const clean = Object.fromEntries(Object.entries(links).filter(([, v]) => v)); await service.saveSettings({ areaId: areaId || null, habits: clean }); onClose(); }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="مجال الحياة" hint="تظهر الوحدة في صفحة هذا المجال"><Select value={areaId} onChange={(e) => setAreaId(e.target.value)}><option value="">بدون</option><AreaOptions value={areaId || null} /></Select></Field>
        <div className="space-y-2">
          <p className="text-xs font-semibold">ربط المجموعات بالعادات</p>
          <p className="text-[11px] text-muted">إتمام قراءة المجموعة يسجّل ممارسة العادة لذلك اليوم في صفحة العادات — سجل واحد لا يتكرر. للروتين والبرنامج الأسبوعي: أضف المجموعة خطوةً في الروتين أو وقتاً في التقويم («عنصر مرتبط»).</p>
          {COLLECTIONS.map((c) => (
            <div key={c.id} className="grid grid-cols-[1fr_1.4fr_auto] items-center gap-2">
              <span className="text-sm">{c.name}</span>
              <Select aria-label={`عادة ${c.name}`} value={links[c.id] ?? ""} onChange={(e) => setLinks((l) => ({ ...l, [c.id]: e.target.value }))}>
                <option value="">بلا عادة</option>
                {habits?.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}
              </Select>
              {!links[c.id] ? <Button size="sm" variant="ghost" onClick={() => create(c.id)}>إنشاء عادة</Button> : <span />}
            </div>
          ))}
          {msg && <p role="status" className="text-xs text-muted">{msg}</p>}
        </div>
      </div>
    </Dialog>
  );
}

function DuaDialog({ dua, onClose }: { dua?: PersonalDua; onClose: () => void }) {
  const { service } = useAdhkarData();
  const [d, setD] = useState({ title: dua?.title ?? "", text: dua?.text ?? "", topic: dua?.topic ?? "", note: dua?.note ?? "" });
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title={dua ? "تعديل الدعاء" : "دعاء شخصي"} footer={<>{dua && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeDua(dua.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!d.text.trim()} onClick={async () => { try { await service.saveDua({ id: dua?.id, ...d }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="العنوان (اختياري)"><Input value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder="دعاء للوالدين، للأبناء…" /></Field>
        <Field label="نص الدعاء"><Textarea rows={5} value={d.text} onChange={(e) => setD({ ...d, text: e.target.value })} /></Field>
        <Field label="الموضوع أو المناسبة (اختياري)"><Input value={d.topic} onChange={(e) => setD({ ...d, topic: e.target.value })} /></Field>
        <Field label="ملاحظة (اختياري)"><Input value={d.note} onChange={(e) => setD({ ...d, note: e.target.value })} /></Field>
        <p className="text-[11px] text-muted">الأدعية الشخصية تُعرض بعلامة «دعاء شخصي»، منفصلة عن الأدعية المأثورة.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
