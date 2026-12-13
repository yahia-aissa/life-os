import { AreaOptions, useAreas } from "@life-os/kernel/react";
import { Button, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, Select, Textarea, useSortable } from "@life-os/ui";
import { useRef, useState, type CSSProperties, type ReactNode } from "react";
import type { VisionData } from "./hooks";
import { useBoardImages, useVisionService } from "./hooks";
import { readImage } from "./image";
import { horizonLabel } from "./service";
import { BOARD_KINDS, BOARD_SIZES, type BoardItem, type BoardKind, type BoardSize, type Vision } from "./types";
import { ColorPicker, SectionHead, toneMix, toneStyle, Group } from "./ui";

const SPAN: Record<BoardSize, string> = { s: "", w: "col-span-2", t: "row-span-2", l: "col-span-2 row-span-2" };
const NEXT_SIZE: Record<BoardSize, BoardSize> = { s: "w", w: "t", t: "l", l: "s" };

export function BoardView({ data }: { data: VisionData }) {
  const service = useVisionService();
  const images = useBoardImages();
  const [editing, setEditing] = useState<BoardItem | "new" | null>(null);
  const [filter, setFilter] = useState<string>("");
  const byId = new Map(data.board.map((b) => [b.id, b]));
  const shown = data.board.filter((b) => !filter || b.visionId === filter || b.areaId === filter);
  const sortable = useSortable(shown.map((b) => b.id), (ids) => {
    // reorder within the filtered view, keeping hidden cards where they were
    const rest = data.board.map((b) => b.id);
    const slots = rest.map((id, i) => (ids.includes(id) ? i : -1)).filter((i) => i >= 0);
    slots.forEach((slot, k) => { rest[slot] = ids[k]!; });
    void service.reorderBoard(rest);
  }, "board");
  const visions = data.visions.filter((v) => !v.archivedAt);
  const linkedAreas = [...new Set(data.board.map((b) => b.areaId).filter((x): x is string => !!x))];
  const linkedVisions = visions.filter((v) => data.board.some((b) => b.visionId === v.id));

  return (
    <div className="space-y-4">
      <SectionHead eyebrow="ما أراه كل يوم" title="لوحة الرؤية" action={<Button size="sm" onClick={() => setEditing("new")}><Icon name="plus" className="size-4" />بطاقة</Button>} />
      <p className="-mt-2 max-w-2xl text-sm leading-7 text-muted">اجمع ما يلهمك: صوراً، وعبارات، وطموحات، واقتباسات. اسحب البطاقات لترتيبها، وغيّر حجمها من زر الحجم.</p>

      {(linkedVisions.length > 0 || linkedAreas.length > 0) && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <FilterChip on={!filter} onClick={() => setFilter("")}>الكل</FilterChip>
          {linkedVisions.map((v) => <FilterChip key={v.id} on={filter === v.id} onClick={() => setFilter(v.id)}>{v.title}</FilterChip>)}
          {linkedAreas.map((id) => <AreaFilter key={id} id={id} on={filter === id} onClick={() => setFilter(id)} />)}
        </div>
      )}

      {data.board.length === 0 ? (
        <EmptyState icon="image" title="اللوحة فارغة" hint="أضف أول بطاقة: صورة تمثّل حلمك، أو عبارة تريد أن تراها كل صباح." />
      ) : (
        <ul className="grid auto-rows-[140px] grid-flow-dense grid-cols-2 gap-3 md:auto-rows-[160px] md:grid-cols-4">
          {sortable.order.map((bid) => {
            const item = byId.get(bid);
            if (!item) return null;
            return (
              <li key={bid} {...sortable.item(bid)} className={cn(SPAN[item.size], "min-h-0", sortable.draggingId === bid && "z-10 scale-[1.02] opacity-90")}>
                <BoardCard item={item} image={item.imageId ? images?.get(item.imageId) : undefined} vision={visions.find((v) => v.id === item.visionId)}
                  handle={sortable.handle(bid, "اسحب لإعادة ترتيب البطاقة")}
                  onEdit={() => setEditing(item)} onResize={() => void service.updateBoardItem(item.id, { size: NEXT_SIZE[item.size] })} />
              </li>
            );
          })}
        </ul>
      )}

      {editing && <BoardDialog key={editing === "new" ? "new" : editing.id} item={editing === "new" ? undefined : editing} visions={visions} onClose={() => setEditing(null)} />}
    </div>
  );
}

function FilterChip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cn("max-w-48 truncate rounded-full border px-3 py-1", on ? "border-accent bg-accent/15 text-ink" : "border-line text-muted hover:text-ink")}>{children}</button>;
}
function AreaFilter({ id, on, onClick }: { id: string; on: boolean; onClick: () => void }) {
  const { areaOf } = useAreas({ includeArchived: true });
  const area = areaOf(id);
  if (!area) return null;
  return <FilterChip on={on} onClick={onClick}><span className="inline-flex items-center gap-1"><Icon name={area.icon} className="size-3.5" />{area.name}</span></FilterChip>;
}

/** One card on the board; also used, without controls, in the dashboard preview. */
export function BoardCard({ item, image, vision, handle, onEdit, onResize }: { item: BoardItem; image?: string; vision?: Vision; handle?: object; onEdit?: () => void; onResize?: () => void }) {
  const kind = BOARD_KINDS.find((k) => k.value === item.kind)!;
  const style = { ...toneStyle(item.color), background: item.kind === "image" ? undefined : `linear-gradient(150deg, ${toneMix(22)}, ${toneMix(6)})` } as CSSProperties;
  return (
    <div className="group relative h-full overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--card-shadow)]" style={style}>
      {item.kind === "image" ? (
        image ? <img src={image} alt={item.caption || item.text || "صورة ملهمة"} className="absolute inset-0 size-full object-cover transition-transform duration-500 group-hover:scale-[1.03] motion-reduce:group-hover:scale-100" draggable={false} />
          : <div className="grid size-full place-items-center text-faint"><Icon name="image" className="size-8" /></div>
      ) : (
        <div className={cn("flex h-full flex-col p-4", item.kind === "phrase" || item.kind === "quote" ? "justify-center" : "justify-start")}>
          <span className="mb-2 flex items-center gap-1.5 text-[10px] font-medium text-[color:var(--tone)]"><Icon name={kind.icon} className="size-3.5" />{kind.label}</span>
          <p className={cn("min-h-0 overflow-hidden whitespace-pre-line",
            item.kind === "phrase" ? "font-display text-lg font-bold leading-snug md:text-xl"
              : item.kind === "quote" ? "font-display text-base leading-8"
              : item.kind === "note" ? "text-xs leading-6 text-muted" : "text-sm font-semibold leading-7")}>
            {item.kind === "quote" ? `«${item.text}»` : item.text}
          </p>
          {item.caption && <p className="mt-2 truncate text-[11px] text-muted">{item.kind === "quote" ? `— ${item.caption}` : item.caption}</p>}
        </div>
      )}
      {item.kind === "image" && (item.text || item.caption) && (
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent p-3 pt-8 text-white">
          {item.text && <p className="line-clamp-2 text-sm font-semibold">{item.text}</p>}
          {item.caption && <p className="truncate text-[11px] opacity-80">{item.caption}</p>}
        </div>
      )}
      {vision && <span className="absolute start-2 top-2 max-w-[70%] truncate rounded-full bg-black/45 px-2 py-0.5 text-[10px] text-white backdrop-blur">{vision.title}</span>}
      {(onEdit || handle) && (
        <div className="absolute end-2 top-2 flex gap-1 opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
          {handle && <span {...handle} className="grid size-7 place-items-center rounded-lg bg-black/45 text-white backdrop-blur"><Icon name="grip" className="size-3.5" /></span>}
          {onResize && <button type="button" onClick={onResize} aria-label="تغيير الحجم" title="تغيير الحجم" className="grid size-7 place-items-center rounded-lg bg-black/45 text-white backdrop-blur"><Icon name="maximize" className="size-3.5" /></button>}
          {onEdit && <button type="button" onClick={onEdit} aria-label="تعديل البطاقة" className="grid size-7 place-items-center rounded-lg bg-black/45 text-white backdrop-blur"><Icon name="edit" className="size-3.5" /></button>}
        </div>
      )}
    </div>
  );
}

function BoardDialog({ item, visions, onClose }: { item?: BoardItem; visions: Vision[]; onClose: () => void }) {
  const service = useVisionService();
  const images = useBoardImages();
  const fileRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<BoardKind>(item?.kind ?? "phrase");
  const [text, setText] = useState(item?.text ?? "");
  const [caption, setCaption] = useState(item?.caption ?? "");
  const [size, setSize] = useState<BoardSize>(item?.size ?? "s");
  const [color, setColor] = useState(item?.color ?? "gold");
  const [visionId, setVisionId] = useState(item?.visionId ?? "");
  const [areaId, setAreaId] = useState(item?.areaId ?? "");
  const [picture, setPicture] = useState<{ dataUrl: string; width: number; height: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const preview = picture?.dataUrl ?? (item?.imageId ? images?.get(item.imageId) : undefined);

  const pickKind = (k: BoardKind) => {
    setKind(k);
    if (!item) setSize(k === "image" ? "t" : k === "phrase" ? "w" : "s");
  };
  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError("");
    try { setPicture(await readImage(file)); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const save = async () => {
    setError("");
    try {
      if (item) await service.updateBoardItem(item.id, { text, caption, size, color, visionId: visionId || null, areaId: areaId || null });
      else await service.addBoardItem({ kind, text, caption, size, color, visionId: visionId || null, areaId: areaId || null }, picture ?? undefined);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const canSave = kind === "image" ? !!preview : !!text.trim();

  return (
    <Dialog open onClose={onClose} wide title={item ? "تعديل البطاقة" : "بطاقة جديدة"}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {item && (confirmDelete
            ? <Button variant="danger" size="sm" onClick={() => void service.removeBoardItem(item.id).then(onClose)}>تأكيد الحذف</Button>
            : <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}><Icon name="trash" className="size-4" />حذف</Button>)}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={() => void save()} disabled={!canSave || busy}>حفظ</Button>
        </div>
      }>
      <div className="space-y-4">
        {!item && (
          <Group label="نوع البطاقة">
            <ChoiceChips value={kind} onChange={pickKind} items={BOARD_KINDS.map((k) => ({ value: k.value, label: <span className="inline-flex items-center gap-1"><Icon name={k.icon} className="size-3.5" />{k.label}</span> }))} />
          </Group>
        )}
        {kind === "image" && (
          <Group label="الصورة" hint="تُصغَّر الصورة على جهازك قبل حفظها، وتبقى ضمن بياناتك ونسختك الاحتياطية.">
            <input ref={fileRef} type="file" accept="image/*" className="sr-only" onChange={(e) => void onFile(e.target.files?.[0])} aria-label="اختيار صورة" />
            {preview ? (
              <div className="relative overflow-hidden rounded-2xl border border-line">
                <img src={preview} alt="" className="max-h-64 w-full object-cover" />
                {!item && <Button size="sm" variant="subtle" className="absolute bottom-2 end-2" onClick={() => fileRef.current?.click()}>تغيير</Button>}
              </div>
            ) : (
              <button type="button" onClick={() => fileRef.current?.click()} disabled={busy}
                className="flex h-36 w-full flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-line text-sm text-muted transition-colors hover:border-accent hover:text-ink">
                <Icon name="upload" className="size-6" />{busy ? "جارٍ التحضير…" : "اختر صورة من جهازك"}
              </button>
            )}
          </Group>
        )}
        <Field label={kind === "image" ? "عنوان (اختياري)" : kind === "quote" ? "الاقتباس" : "النص"}>
          {kind === "image" ? <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="مثال: بيتي الهادئ" />
            : <Textarea rows={3} value={text} onChange={(e) => setText(e.target.value)} autoFocus={!item} placeholder={kind === "phrase" ? "عبارة تريد أن تراها كل يوم" : kind === "ambition" ? "طموح أريد أن أبلغه" : kind === "goal" ? "هدف أراه أمامي" : ""} />}
        </Field>
        <Field label={kind === "quote" ? "القائل (اختياري)" : "سطر إضافي (اختياري)"}>
          <Input value={caption} onChange={(e) => setCaption(e.target.value)} />
        </Field>
        <Group label="حجم البطاقة"><ChoiceChips value={size} onChange={setSize} items={BOARD_SIZES} /></Group>
        {kind !== "image" && <Group label="اللون"><ColorPicker value={color} onChange={setColor} /></Group>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="ترتبط برؤية">
            <Select value={visionId} onChange={(e) => setVisionId(e.target.value)}>
              <option value="">بدون</option>
              {visions.map((v) => <option key={v.id} value={v.id}>{v.title} — {horizonLabel(v)}</option>)}
            </Select>
          </Field>
          <Field label="ترتبط بمجال">
            <Select value={areaId} onChange={(e) => setAreaId(e.target.value)}>
              <option value="">بدون</option>
              <AreaOptions value={areaId || null} />
            </Select>
          </Field>
        </div>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      </div>
    </Dialog>
  );
}
