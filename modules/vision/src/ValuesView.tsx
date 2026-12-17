import { useQueryParam } from "@life-os/kernel/react";
import { Button, cn, Dialog, EmptyState, Field, Icon, Input, SwitchField, Textarea, useSortable } from "@life-os/ui";
import { useState } from "react";
import type { VisionData } from "./hooks";
import { useVisionService } from "./hooks";
import { VALUE_ENTITY, VALUE_EXAMPLES, type CoreValue } from "./types";
import { AreaChips, AreaTags, ColorPicker, IconPicker, ListEditor, SectionHead, ServedBy, ToneIcon, toneMix, toneStyle, Group } from "./ui";

export function ValuesView({ data }: { data: VisionData }) {
  const service = useVisionService();
  const [id, setId] = useQueryParam("id");
  const [creating, setCreating] = useState<Partial<CoreValue> | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const active = data.values.filter((v) => !v.archivedAt);
  const archived = data.values.filter((v) => v.archivedAt);
  const byId = new Map(data.values.map((v) => [v.id, v]));
  const sortable = useSortable(active.map((v) => v.id), (ids) => void service.reorderValues(ids), "values");
  const open = id ? byId.get(id) : undefined;
  const examples = VALUE_EXAMPLES.filter((e) => !data.values.some((v) => v.name === e.name));

  return (
    <div className="space-y-6">
      <SectionHead eyebrow="ما أؤمن به" title="القيم والمبادئ" action={<Button size="sm" onClick={() => setCreating({})}><Icon name="plus" className="size-4" />قيمة</Button>} />
      <p className="-mt-2 max-w-2xl text-sm leading-7 text-muted">القيم هي ما تحتكم إليه حين تختار. رتّبها حسب أولويتها عندك بالسحب، واكتب لكل قيمة معناها عندك وكيف تظهر في سلوكك.</p>

      {active.length === 0 ? (
        <EmptyState icon="star" title="لم تضف قيماً بعد" hint="ابدأ بثلاث إلى خمس قيم فقط؛ القيم الكثيرة لا توجّه." />
      ) : (
        <ol className="grid gap-3 md:grid-cols-2">
          {sortable.order.map((vid, i) => {
            const v = byId.get(vid)!;
            return (
              <li key={vid} {...sortable.item(vid)} style={toneStyle(v.color)}
                className={cn("group relative flex gap-3 rounded-2xl border border-line bg-surface p-4 transition-shadow", sortable.draggingId === vid && "z-10 shadow-xl ring-2 ring-[color:var(--tone)]")}>
                <span aria-hidden className="absolute inset-y-4 start-0 w-1 rounded-e-full" style={{ background: "var(--tone)" }} />
                <span {...sortable.handle(vid, `ترتيب «${v.name}»`)} className="grid size-7 shrink-0 place-items-center self-start rounded-lg text-faint hover:bg-surface-2"><Icon name="grip" className="size-4" /></span>
                <button type="button" onClick={() => setId(vid)} className="flex min-w-0 flex-1 gap-3 text-start">
                  <ToneIcon icon={v.icon} color={v.color} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="text-[11px] font-semibold text-faint">{i + 1}</span>
                      <span className="font-display font-semibold">{v.name}</span>
                    </span>
                    {v.definition ? <span className="mt-1 line-clamp-2 block text-xs leading-6 text-muted">{v.definition}</span> : <span className="mt-1 block text-xs text-faint">ماذا تعني لك؟ ←</span>}
                    {v.behaviors.length > 0 && <span className="mt-2 block text-[11px] text-faint">{v.behaviors.length} سلوكيات عملية</span>}
                    <AreaTags ids={v.areaIds} className="mt-2" />
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {examples.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>أمثلة اختيارية:</span>
          {examples.map((e) => (
            <button key={e.name} type="button" onClick={() => setCreating(e)} style={toneStyle(e.color)} className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-line px-3 py-1 hover:border-[color:var(--tone)] hover:text-ink">
              <Icon name={e.icon} className="size-3.5 text-[color:var(--tone)]" />{e.name}
            </button>
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <div>
          <SwitchField checked={showArchived} onChange={setShowArchived} label={`القيم المؤرشفة (${archived.length})`} />
          {showArchived && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {archived.map((v) => (
                <li key={v.id}><button type="button" onClick={() => setId(v.id)} className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm text-muted hover:text-ink"><Icon name={v.icon} className="size-3.5" />{v.name}</button></li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(open || creating) && <ValueDialog key={open?.id ?? "new"} value={open} preset={creating ?? undefined} onClose={() => { setId(null); setCreating(null); }} />}
    </div>
  );
}

function ValueDialog({ value, preset, onClose }: { value?: CoreValue; preset?: Partial<CoreValue>; onClose: () => void }) {
  const service = useVisionService();
  const base = value ?? preset ?? {};
  const [name, setName] = useState(base.name ?? "");
  const [icon, setIcon] = useState(base.icon ?? "star");
  const [color, setColor] = useState(base.color ?? "gold");
  const [definition, setDefinition] = useState(base.definition ?? "");
  const [behaviors, setBehaviors] = useState(base.behaviors ?? []);
  const [areaIds, setAreaIds] = useState(base.areaIds ?? []);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = async () => {
    try {
      await service.saveValue({ id: value?.id, name, icon, color, definition, behaviors, areaIds });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog open onClose={onClose} wide title={value ? "القيمة" : "قيمة جديدة"}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {value && (
            <>
              <Button variant="ghost" size="sm" onClick={() => void service.archiveValue(value.id, !value.archivedAt).then(onClose)}>
                <Icon name={value.archivedAt ? "restore" : "archive"} className="size-4" />{value.archivedAt ? "استعادة" : "أرشفة"}
              </Button>
              {confirmDelete
                ? <Button variant="danger" size="sm" onClick={() => void service.removeValue(value.id).then(onClose)}>تأكيد الحذف</Button>
                : <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}><Icon name="trash" className="size-4" />حذف</Button>}
            </>
          )}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={() => void save()} disabled={!name.trim()}>حفظ</Button>
        </div>
      }>
      <div className="space-y-4" style={toneStyle(color)}>
        <div className="flex items-center gap-3 rounded-2xl p-3" style={{ background: toneMix(10) }}>
          <ToneIcon icon={icon} color={color} size="lg" />
          <Input aria-label="اسم القيمة" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم القيمة" autoFocus={!value} className="font-display text-base font-semibold" />
        </div>
        <Field label="تعريفي الشخصي لها" hint="ليس تعريف القاموس، بل ما تعنيه لك أنت.">
          <Textarea rows={3} value={definition} onChange={(e) => setDefinition(e.target.value)} placeholder="الإتقان عندي: أن أعطي كل عمل حقه كأن الله يراني…" />
        </Field>
        <Group label="سلوكيات عملية تعبّر عنها">
          <ListEditor label="السلوكيات" items={behaviors} onChange={setBehaviors} placeholder="مثال: أراجع عملي مرتين قبل تسليمه" />
        </Group>
        <Group label="المجالات المرتبطة (اختياري)"><AreaChips value={areaIds} onChange={setAreaIds} /></Group>
        <Group label="اللون"><ColorPicker value={color} onChange={setColor} /></Group>
        <Group label="الأيقونة"><IconPicker value={icon} onChange={setIcon} color={color} /></Group>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        {value && (
          <div className="border-t border-line pt-4">
            <ServedBy target={{ type: VALUE_ENTITY, id: value.id }} name={value.name} />
          </div>
        )}
      </div>
    </Dialog>
  );
}
