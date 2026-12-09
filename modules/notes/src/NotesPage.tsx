import { formatDay, localDate, matchesSearch, type EntityInfo } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery, useModuleContext } from "@life-os/kernel/react";
import { Badge, Button, Card, cn, EmptyState, EntityPicker, Icon, Input, Tabs } from "@life-os/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { NoteEditor } from "./Editor";
import { backlinks, createNotesService, preview, similarNotes } from "./service";
import { MODULE_ID, NOTE_ENTITY, type Note } from "./types";

type View = "all" | "pinned" | "inbox";

function useNotes() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createNotesService(ctx), [ctx]);
  const notes = useLiveQuery(() => service.notes.list(), [service]);
  return { service, notes };
}

function relativeDay(iso: string) {
  const d = localDate(new Date(iso));
  const today = localDate();
  return d === today ? "اليوم" : formatDay(d);
}

export function NotesPage() {
  const { service, notes } = useNotes();
  const [selectedId, setSelectedId] = useState<string | null>(() => new URLSearchParams(window.location.search).get("id"));
  const [view, setView] = useState<View>("all");
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);

  // keep the URL in sync so notes are linkable
  useEffect(() => {
    const url = new URL(window.location.href);
    if (selectedId) url.searchParams.set("id", selectedId);
    else url.searchParams.delete("id");
    window.history.replaceState(window.history.state, "", url);
  }, [selectedId]);

  // react to in-app navigation to /notes?id=…
  useEffect(() => {
    const onPop = () => setSelectedId(new URLSearchParams(window.location.search).get("id"));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  if (!notes) return null;
  const sorted = [...notes].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  const allTags = [...new Set(notes.flatMap((n) => n.tags))].slice(0, 12);
  const visible = sorted.filter(
    (n) => (view === "all" || (view === "pinned" ? n.pinned : n.inbox)) && (!tag || n.tags.includes(tag)) && matchesSearch(`${n.title} ${n.text}`, query),
  );
  const selected = notes.find((n) => n.id === selectedId) ?? null;

  const createNote = async () => {
    const n = await service.create({ inbox: view === "inbox" });
    setSelectedId(n.id);
  };

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-4">
      <div className={cn("flex flex-wrap items-center justify-between gap-3", selected && "max-lg:hidden")}>
        <h1 className="text-2xl font-bold tracking-tight">الملاحظات</h1>
        <div className="flex items-center gap-2">
          <Tabs value={view} onChange={setView} items={[{ value: "all", label: "الكل", count: notes.length }, { value: "pinned", label: "المثبتة" }, { value: "inbox", label: "الوارد", count: notes.filter((n) => n.inbox).length }]} />
          <Button onClick={createNote}><Icon name="plus" className="size-4" />ملاحظة</Button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[300px_1fr_260px]">
        <Card className={cn("h-fit p-2 lg:sticky lg:top-6", selected && "max-lg:hidden")}>
          <div className="relative m-1 mb-2">
            <Icon name="search" className="pointer-events-none absolute start-3 top-3 size-4 text-faint" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="ابحث في ملاحظاتك…" className="h-10 border-0 bg-surface-2 ps-9" aria-label="بحث في الملاحظات" />
          </div>
          {allTags.length > 0 && (
            <div className="mb-2 flex flex-wrap gap-1.5 px-2">
              <button type="button" onClick={() => setTag(null)} className={cn("rounded-full px-2.5 py-1 text-[11px]", !tag ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>الكل</button>
              {allTags.map((t) => (
                <button key={t} type="button" onClick={() => setTag(tag === t ? null : t)} className={cn("rounded-full px-2.5 py-1 text-[11px]", tag === t ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>#{t}</button>
              ))}
            </div>
          )}
          {visible.length === 0 ? (
            <EmptyState icon="notebook" title={notes.length ? "لا نتائج" : "لا ملاحظات بعد"} hint={notes.length ? undefined : "ابدأ بأول ملاحظة: فكرة، ملخص كتاب، أو محضر اجتماع."} />
          ) : (
            <ul className="max-h-[70vh] overflow-y-auto">
              {visible.map((n) => (
                <li key={n.id}>
                  <button type="button" onClick={() => setSelectedId(n.id)} className={cn("w-full rounded-xl px-3 py-2.5 text-start transition-colors", n.id === selectedId ? "bg-accent/10" : "hover:bg-surface-2")}>
                    <div className="flex items-baseline justify-between gap-2">
                      <p className={cn("flex items-center gap-1 truncate text-sm font-medium", n.id === selectedId && "text-accent")}>
                        {n.pinned && <Icon name="star" className="size-3 shrink-0 text-warn" />}
                        {n.title || "بدون عنوان"}
                      </p>
                      <span className="shrink-0 text-[10px] text-faint">{relativeDay(n.updatedAt)}</span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-muted">{preview(n) || "…"}</p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {selected ? (
          <>
            <NoteView key={selected.id} note={selected} onBack={() => setSelectedId(null)} onOpen={setSelectedId} />
            <Connections note={selected} all={notes} onOpen={setSelectedId} />
          </>
        ) : (
          <Card className="grid place-items-center lg:col-span-2 max-lg:hidden">
            <EmptyState icon="notebook" title="اختر ملاحظة أو أنشئ واحدة" hint="الملاحظات تُحفظ تلقائياً أثناء الكتابة." />
          </Card>
        )}
      </div>
    </div>
  );
}

function NoteView({ note, onBack, onOpen }: { note: Note; onBack: () => void; onOpen: (id: string) => void }) {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createNotesService(ctx), [ctx]);
  const [title, setTitle] = useState(note.title);
  const [saved, setSaved] = useState(true);
  const pending = useRef<{ json: unknown; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const titleRef = useRef(title);
  titleRef.current = title;

  const flush = () => {
    clearTimeout(timer.current);
    const p = pending.current ?? { json: note.content, text: note.text };
    pending.current = null;
    void service.saveContent(note.id, titleRef.current, p.json, p.text).then(() => setSaved(true));
  };
  const schedule = () => {
    setSaved(false);
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, 600);
  };
  // save on unmount / switching notes
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); flush(); } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const openLink = async (t: string) => {
    if (timer.current) flush();
    const target = await service.openByTitle(t);
    onOpen(target.id);
  };

  return (
    <Card className="min-w-0 px-5 py-5 sm:px-8 sm:py-7">
      <div className="mb-4 flex flex-wrap items-center gap-2 text-xs text-muted">
        <Button variant="ghost" size="sm" className="lg:hidden" onClick={onBack}><Icon name="chevron-start" className="size-4" />الملاحظات</Button>
        {note.tags.map((t) => <Badge key={t}>#{t}</Badge>)}
        {note.inbox && <Badge tone="warn">في الوارد</Badge>}
        <span className="ms-auto">{saved ? `محفوظ · ${relativeDay(note.updatedAt)}` : "يحفظ…"}</span>
        <Button variant="ghost" size="icon" className="size-8" aria-label={note.pinned ? "إلغاء التثبيت" : "تثبيت"} onClick={() => service.setPinned(note.id, !note.pinned)}>
          <Icon name="star" className={cn("size-4", note.pinned && "fill-warn text-warn")} />
        </Button>
        {note.inbox && <Button variant="ghost" size="sm" onClick={() => service.setInbox(note.id, false)}><Icon name="check" className="size-4" />تمت المعالجة</Button>}
        <Button variant="ghost" size="icon" className="size-8 text-danger" aria-label="حذف الملاحظة" onClick={async () => { await service.remove(note.id); onBack(); }}>
          <Icon name="trash" className="size-4" />
        </Button>
      </div>
      <input
        value={title}
        onChange={(e) => { setTitle(e.target.value); schedule(); }}
        placeholder="عنوان الملاحظة"
        aria-label="عنوان الملاحظة"
        className="mb-4 w-full bg-transparent text-2xl font-bold leading-snug placeholder:text-faint focus:outline-none"
        autoFocus={!note.title}
      />
      <NoteEditor
        content={note.content}
        onChange={(json, text) => { pending.current = { json, text }; schedule(); }}
        onOpenLink={openLink}
      />
    </Card>
  );
}

function Connections({ note, all, onOpen }: { note: Note; all: Note[]; onOpen: (id: string) => void }) {
  const kernel = useKernel();
  const [linking, setLinking] = useState(false);
  const ref = { type: NOTE_ENTITY, id: note.id };
  const linked = useLiveQuery(async () => {
    const [from, to] = await Promise.all([kernel.links.from(ref), kernel.links.to(ref)]);
    const items = await Promise.all(
      [...from.map((l) => ({ l, r: { type: l.targetType, id: l.targetId } })), ...to.map((l) => ({ l, r: { type: l.sourceType, id: l.sourceId } }))].map(async ({ l, r }) => ({ link: l, info: await kernel.entities.resolve(r) })),
    );
    return items.filter((x): x is { link: typeof x.link; info: EntityInfo } => !!x.info);
  }, [kernel, note.id]);
  const back = backlinks(all, note);
  const similar = similarNotes(all, note);

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-3 flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold"><Icon name="link" className="size-4 text-accent" />مرتبطة بـ</p>
          <Button variant="ghost" size="sm" onClick={() => setLinking(true)}><Icon name="plus" className="size-3.5" />ربط</Button>
        </div>
        {linked?.length ? (
          <ul className="space-y-1.5 text-sm">
            {linked.map(({ link, info }) => (
              <li key={link.id} className="group flex items-center gap-2">
                <Icon name={info.icon} className="size-4 shrink-0 text-muted" />
                {info.type === NOTE_ENTITY ? (
                  <button type="button" className="flex-1 truncate text-start hover:text-accent" onClick={() => onOpen(info.id)}>{info.title}</button>
                ) : (
                  <AppLink to={info.path} className="flex-1 truncate hover:text-accent">{info.title}</AppLink>
                )}
                <button type="button" aria-label="إزالة الربط" onClick={() => kernel.links.unlink(link.id)} className="text-faint opacity-0 hover:text-danger group-hover:opacity-100"><Icon name="close" className="size-3.5" /></button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted">اربط هذه الملاحظة بمهمة أو عادة أو هدف أو كتاب.</p>
        )}
      </Card>

      <Card>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Icon name="arrow-out" className="size-4 text-accent" />روابط راجعة ({back.length})</p>
        {back.length ? (
          <ul className="space-y-3 text-sm">
            {back.map((n) => (
              <li key={n.id}>
                <button type="button" className="text-start" onClick={() => onOpen(n.id)}>
                  <p className="font-medium hover:text-accent">{n.title || "بدون عنوان"}</p>
                  <p className="line-clamp-2 text-xs text-muted">{preview(n, 80)}</p>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted">لا توجد ملاحظات تشير إلى هذه الملاحظة بعد. اكتب [[{note.title || "العنوان"}]] في ملاحظة أخرى.</p>
        )}
      </Card>

      {similar.length > 0 && (
        <Card className="bg-accent/5">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="sparkles" className="size-4" />ملاحظات مشابهة</p>
          <ul className="space-y-1 text-xs">
            {similar.map((n) => (
              <li key={n.id} className="flex items-center justify-between gap-2">
                <button type="button" className="truncate text-start text-muted hover:text-accent" onClick={() => onOpen(n.id)}>{n.title || "بدون عنوان"}</button>
                <button type="button" className="shrink-0 text-accent" onClick={() => kernel.links.link(ref, { type: NOTE_ENTITY, id: n.id }, "related")}>ربط</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {linking && <EntityPicker onClose={() => setLinking(false)} search={(q) => kernel.entities.search(q, 30)} onPick={(info) => kernel.links.link(ref, { type: info.type, id: info.id }, "about")} exclude={note.id} />}
    </div>
  );
}
