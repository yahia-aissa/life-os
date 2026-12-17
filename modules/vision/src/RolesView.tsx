import { AreaOptions, useQueryParam } from "@life-os/kernel/react";
import { Button, cn, Dialog, EmptyState, Field, Icon, Input, Select, SwitchField, Textarea, useSortable } from "@life-os/ui";
import { useState } from "react";
import type { VisionData } from "./hooks";
import { useVisionService } from "./hooks";
import { ROLE_ENTITY, ROLE_EXAMPLES, type LifeRole } from "./types";
import { AreaTags, ColorPicker, IconPicker, ListEditor, SectionHead, ServedBy, ToneIcon, toneMix, toneStyle, Group } from "./ui";

export function RolesView({ data }: { data: VisionData }) {
  const service = useVisionService();
  const [id, setId] = useQueryParam("id");
  const [creating, setCreating] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const active = data.roles.filter((r) => !r.archivedAt);
  const archived = data.roles.filter((r) => r.archivedAt);
  const byId = new Map(data.roles.map((r) => [r.id, r]));
  const sortable = useSortable(active.map((r) => r.id), (ids) => void service.reorderRoles(ids), "roles");
  const open = id ? byId.get(id) : undefined;
  const examples = ROLE_EXAMPLES.filter((n) => !data.roles.some((r) => r.name === n));

  return (
    <div className="space-y-6">
      <SectionHead eyebrow="من أكون للآخرين" title="الأدوار الحياتية" action={<Button size="sm" onClick={() => setCreating("")}><Icon name="plus" className="size-4" />دور</Button>} />
      <p className="-mt-2 max-w-2xl text-sm leading-7 text-muted">كل دور تؤديه أمانة: في بيتك، وعملك، ومجتمعك. حدّد مسؤولياتك وطموحك في كل دور، واربطه بمجاله وبالأهداف التي تخدمه.</p>

      {active.length === 0 ? (
        <EmptyState icon="users" title="لم تحدد أدوارك بعد" hint="مثال: ابن، زوج، أب، رائد أعمال، عضو في جمعية…" />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sortable.order.map((rid) => {
            const r = byId.get(rid)!;
            return (
              <li key={rid} {...sortable.item(rid)} style={toneStyle(r.color)}
                className={cn("group relative overflow-hidden rounded-2xl border border-line bg-surface p-4 transition-shadow", sortable.draggingId === rid && "z-10 shadow-xl ring-2 ring-[color:var(--tone)]")}>
                <span aria-hidden className="pointer-events-none absolute -top-10 end-[-2.5rem] size-28 rounded-full blur-2xl" style={{ background: toneMix(22) }} />
                <div className="flex items-start gap-3">
                  <button type="button" onClick={() => setId(rid)} className="flex min-w-0 flex-1 items-start gap-3 text-start">
                    <ToneIcon icon={r.icon} color={r.color} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-display font-semibold">{r.name}</span>
                      {r.description ? <span className="mt-1 line-clamp-2 block text-xs leading-6 text-muted">{r.description}</span> : <span className="mt-1 block text-xs text-faint">صف هذا الدور ←</span>}
                    </span>
                  </button>
                  <span {...sortable.handle(rid, `ترتيب «${r.name}»`)} className="grid size-7 shrink-0 place-items-center rounded-lg text-faint hover:bg-surface-2"><Icon name="grip" className="size-4" /></span>
                </div>
                {(r.responsibilities.length > 0 || r.ambitions.length > 0) && (
                  <p className="mt-3 text-[11px] text-faint">{[r.responsibilities.length && `${r.responsibilities.length} مسؤوليات`, r.ambitions.length && `${r.ambitions.length} طموحات`].filter(Boolean).join(" · ")}</p>
                )}
                <AreaTags ids={[r.areaId]} className="mt-2" />
              </li>
            );
          })}
        </ul>
      )}

      {examples.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>أمثلة اختيارية:</span>
          {examples.map((n) => (
            <button key={n} type="button" onClick={() => setCreating(n)} className="rounded-full border border-dashed border-line px-3 py-1 hover:border-accent hover:text-ink">{n}</button>
          ))}
        </div>
      )}

      {archived.length > 0 && (
        <div>
          <SwitchField checked={showArchived} onChange={setShowArchived} label={`الأدوار المؤرشفة (${archived.length})`} />
          {showArchived && (
            <ul className="mt-3 flex flex-wrap gap-2">
              {archived.map((r) => (
                <li key={r.id}><button type="button" onClick={() => setId(r.id)} className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1.5 text-sm text-muted hover:text-ink"><Icon name={r.icon} className="size-3.5" />{r.name}</button></li>
              ))}
            </ul>
          )}
        </div>
      )}

      {(open || creating !== null) && <RoleDialog key={open?.id ?? "new"} role={open} presetName={creating ?? ""} onClose={() => { setId(null); setCreating(null); }} />}
    </div>
  );
}

function RoleDialog({ role, presetName, onClose }: { role?: LifeRole; presetName: string; onClose: () => void }) {
  const service = useVisionService();
  const [name, setName] = useState(role?.name ?? presetName);
  const [icon, setIcon] = useState(role?.icon ?? "user");
  const [color, setColor] = useState(role?.color ?? "sky");
  const [description, setDescription] = useState(role?.description ?? "");
  const [responsibilities, setResponsibilities] = useState(role?.responsibilities ?? []);
  const [ambitions, setAmbitions] = useState(role?.ambitions ?? []);
  const [areaId, setAreaId] = useState(role?.areaId ?? "");
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const save = async () => {
    try {
      await service.saveRole({ id: role?.id, name, icon, color, description, responsibilities, ambitions, areaId: areaId || null });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog open onClose={onClose} wide title={role ? "الدور" : "دور جديد"}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {role && (
            <>
              <Button variant="ghost" size="sm" onClick={() => void service.archiveRole(role.id, !role.archivedAt).then(onClose)}>
                <Icon name={role.archivedAt ? "restore" : "archive"} className="size-4" />{role.archivedAt ? "استعادة" : "أرشفة"}
              </Button>
              {confirmDelete
                ? <Button variant="danger" size="sm" onClick={() => void service.removeRole(role.id).then(onClose)}>تأكيد الحذف</Button>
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
          <Input aria-label="اسم الدور" value={name} onChange={(e) => setName(e.target.value)} placeholder="اسم الدور" autoFocus={!role} className="font-display text-base font-semibold" />
        </div>
        <Field label="وصف الدور">
          <Textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="ما معنى هذا الدور في حياتك؟ ومن يعتمد عليك فيه؟" />
        </Field>
        <Group label="المسؤوليات"><ListEditor label="المسؤوليات" items={responsibilities} onChange={setResponsibilities} placeholder="مسؤولية واحدة، ثم Enter" /></Group>
        <Group label="طموحاتي في هذا الدور"><ListEditor label="الطموحات" items={ambitions} onChange={setAmbitions} placeholder="مثال: أن يكون بيتي مكاناً هادئاً يحب أبنائي العودة إليه" /></Group>
        <Field label="مجال الحياة المرتبط">
          <Select value={areaId} onChange={(e) => setAreaId(e.target.value)}>
            <option value="">بدون</option>
            <AreaOptions value={areaId || null} />
          </Select>
        </Field>
        <Group label="اللون"><ColorPicker value={color} onChange={setColor} /></Group>
        <Group label="الأيقونة"><IconPicker value={icon} onChange={setIcon} color={color} /></Group>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        {role && (
          <div className="border-t border-line pt-4">
            <ServedBy target={{ type: ROLE_ENTITY, id: role.id }} name={role.name} />
          </div>
        )}
      </div>
    </Dialog>
  );
}
