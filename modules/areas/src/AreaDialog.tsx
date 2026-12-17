import { AREA_COLORS, AREA_ICONS, AREA_IMPORTANCE_LABEL, AREA_PRIORITY_LABEL, areaDescendants, areaTree, type AreaPriority, type LifeArea } from "@life-os/kernel";
import { useAreas, useKernel } from "@life-os/kernel/react";
import { Button, ChoiceChips, cn, Dialog, Field, Icon, Input, Select, SwitchField, Textarea } from "@life-os/ui";
import { useState } from "react";

/** Create or edit an area (or a sub-area when `parentId` is given for a new one). */
export function AreaDialog({ area, parentId, onClose, onDeleted }: { area?: LifeArea; parentId?: string | null; onClose: () => void; onDeleted?: () => void }) {
  const kernel = useKernel();
  const { areas } = useAreas();
  const [draft, setDraft] = useState({
    name: area?.name ?? "",
    description: area?.description ?? "",
    vision: area?.vision ?? "",
    icon: area?.icon ?? "star",
    color: area?.color ?? "sky",
    parentId: area ? area.parentId : parentId ?? null,
    importance: area?.importance ?? 3,
    priority: area?.priority ?? ("medium" as AreaPriority),
    hidden: area?.hidden ?? false,
  });
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof draft>) => setDraft((d) => ({ ...d, ...patch }));

  // a parent can't be the area itself or one of its sub-areas
  const blocked = new Set(area ? [area.id, ...areaDescendants(areas, area.id)] : []);
  const parents = areaTree(areas).filter((a) => !blocked.has(a.id));

  const run = async (action: () => Promise<unknown>, after?: () => void) => {
    try {
      setError(null);
      await action();
      onClose();
      after?.();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={area ? `تعديل «${area.name}»` : draft.parentId ? "مجال فرعي جديد" : "مجال جديد"}
      footer={
        <>
          {area && (
            <div className="me-auto flex flex-wrap gap-1">
              <Button variant="ghost" onClick={() => run(() => kernel.areas.archive(area.id, !area.archivedAt))}>
                <Icon name="archive" className="size-4" />{area.archivedAt ? "إلغاء الأرشفة" : "أرشفة"}
              </Button>
              <Button variant="danger" onClick={() => (confirmDelete ? run(() => kernel.areas.remove(area.id), onDeleted) : setConfirmDelete(true))}>
                <Icon name="trash" className="size-4" />{confirmDelete ? "تأكيد الحذف" : "حذف"}
              </Button>
            </div>
          )}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={!draft.name.trim()} onClick={() => run(() => kernel.areas.save({ id: area?.id, ...draft }))}>حفظ</Button>
        </>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="اسم المجال"><Input autoFocus value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="مثال: الصحة والرياضة" /></Field>
        <Field label="ضمن مجال (اختياري)">
          <Select value={draft.parentId ?? ""} onChange={(e) => set({ parentId: e.target.value || null })}>
            <option value="">مجال رئيسي</option>
            {parents.map((a) => <option key={a.id} value={a.id}>{`${"   ".repeat(a.depth)}${a.name}`}</option>)}
          </Select>
        </Field>
      </div>
      <Field label="وصف مختصر"><Input value={draft.description} onChange={(e) => set({ description: e.target.value })} placeholder="ماذا يشمل هذا المجال؟" /></Field>
      <Field label="الرؤية والطموحات" hint="كيف تريد أن يكون هذا الجانب من حياتك؟ وماذا تطمح أن تحقق فيه؟">
        <Textarea value={draft.vision} onChange={(e) => set({ vision: e.target.value })} rows={3} />
      </Field>
      <Field label="اللون">
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="اللون">
          {Object.entries(AREA_COLORS).map(([key, c]) => (
            <button key={key} type="button" role="radio" aria-checked={draft.color === key} aria-label={c.label} title={c.label} onClick={() => set({ color: key })}
              className={cn("size-8 rounded-full ring-offset-2 ring-offset-[var(--canvas)] transition-transform motion-safe:hover:scale-110", draft.color === key && "ring-2 ring-ink")}
              style={{ background: c.hex }} />
          ))}
        </div>
      </Field>
      <Field label="الأيقونة">
        <div className="flex flex-wrap gap-1.5">
          {AREA_ICONS.map((i) => (
            <button key={i} type="button" aria-label={i} aria-pressed={draft.icon === i} onClick={() => set({ icon: i })}
              className={cn("grid size-9 place-items-center rounded-xl transition-colors", draft.icon === i ? "text-white" : "bg-surface-2 text-muted hover:text-ink")}
              style={draft.icon === i ? { background: AREA_COLORS[draft.color]?.hex } : undefined}>
              <Icon name={i} className="size-4" />
            </button>
          ))}
        </div>
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={`الأهمية في حياتك: ${AREA_IMPORTANCE_LABEL[draft.importance]}`}>
          <ChoiceChips value={draft.importance} onChange={(importance) => set({ importance })} items={[1, 2, 3, 4, 5].map((v) => ({ value: v, label: String(v) }))} />
        </Field>
        <Field label="الأولوية الحالية">
          <ChoiceChips value={draft.priority} onChange={(priority) => set({ priority })} items={(["high", "medium", "low"] as AreaPriority[]).map((p) => ({ value: p, label: AREA_PRIORITY_LABEL[p].replace("أولوية ", "") }))} />
        </Field>
      </div>
      <SwitchField checked={!draft.hidden} onChange={(v) => set({ hidden: !v })} label="يظهر في صفحة المجالات وعجلة الحياة" />
      {area?.builtIn && <p className="text-[11px] text-muted">هذا من المجالات الافتراضية. يمكنك تعديله كما تشاء، وإن حذفته تستطيع استعادته لاحقاً.</p>}
      {confirmDelete && <p role="alert" className="text-xs text-danger">الحذف لا يمس الأهداف والمهام المرتبطة، لكنها تصبح بلا مجال. مجالاته الفرعية تنتقل إلى المجال الأعلى. اضغط «تأكيد الحذف» للمتابعة.</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
