import { addDays, AREA_COLORS, formatTime, localDate, WEEKDAY_NAMES } from "@life-os/kernel";
import { AreaOptions, useLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, Select, SwitchField, Textarea } from "@life-os/ui";
import { useState } from "react";
import { useCalendarService, useSettings } from "./hooks";
import { DAY, hm, parseTime, toTimeInput, weekOf, weekStartOf, type Conflict } from "./schedule";
import { TimeGrid, type GridItem } from "./TimeGrid";
import { PRAYER_LABEL } from "./prayer";
import { useBlockColor, WeeklyTableView } from "./WeeklyTable";
import { anchorLabel, applyToAllDays } from "./weekly";
import { CATEGORIES, FLEX_LABEL, type Category, type Flex, type PrayerAnchor, type ScheduledTemplateDraft, type ScheduleTemplate, type TemplateBlock } from "./types";
import { categoryIcon, dayFmt, Group } from "./ui";

/** A reference week to draw templates on (only the weekdays matter). */
const refWeek = (weekStart: number) => weekOf("2001-01-06", weekStart);
const wdOf = (d: string) => new Date(`${d}T12:00:00`).getDay();

export function TemplatesView() {
  const service = useCalendarService();
  const [showArchived, setShowArchived] = useState(false);
  const list = useLiveQuery(() => service.listTemplates(true), [service]);
  const [editing, setEditing] = useState<ScheduleTemplate | "new" | null>(null);
  const [applying, setApplying] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const settings = useSettings();
  const programs = useLiveQuery(() => service.listPrograms(), [service]);
  if (!list) return null;
  const shown = list.filter((t) => showArchived || !t.archivedAt);
  // which program is in force today: a seasonal program covering today, else the usual week (ADR-0024)
  const today = localDate();
  const season = (programs ?? []).filter((p) => p.templateId && p.start <= today && p.end >= today).sort((a, b) => b.rank - a.rank)[0];

  if (editing) return <TemplateEditor template={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />;
  const viewed = viewing ? list.find((t) => t.id === viewing) : undefined;
  if (viewed) return <WeeklyTableView template={viewed} onBack={() => setViewing(null)} onEdit={() => { setViewing(null); setEditing(viewed); }} />;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-muted">برامجك الأسبوعية المرجعية (السبت → الجمعة). البرنامج النشط هو أسبوعك المعتاد؛ وللشهر أو الموسم انسخ برنامجاً وعدّله ثم اربطه بفترته في «البرامج الموسمية». «تطبيق» ينشئ أنشطة مستقلة في التقويم لأسابيع تختارها.</p>
        <div className="ms-auto flex gap-2">
          <label className="flex items-center gap-1.5 text-xs text-muted"><input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />المؤرشفة</label>
          <Button onClick={() => setEditing("new")}><Icon name="plus" className="size-4" />برنامج جديد</Button>
        </div>
      </div>
      {shown.length === 0 ? (
        <Card><EmptyState icon="layers" title="لا برامج بعد" hint="أنشئ «البرنامج الأسبوعي العادي» مثلاً، أو احفظ أسبوعاً من «البرنامج الأسبوعي» كبرنامج." /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {shown.map((t) => {
            const minutes = t.blocks.reduce((s, b) => s + (b.end - b.start), 0);
            return (
              <Card key={t.id} className={cn(t.archivedAt && "opacity-60")}>
                <div className="mb-2 flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{t.name}</p>
                    {t.description && <p className="text-xs text-muted">{t.description}</p>}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {t.id === settings.defaultTemplateId && <Badge tone="accent">البرنامج النشط</Badge>}
                    {season?.templateId === t.id && <Badge tone="accent">نشط الآن · {season.name}</Badge>}
                    {t.archivedAt && <Badge>مؤرشف</Badge>}
                  </div>
                </div>
                <p className="mb-3 text-xs text-muted">{t.blocks.length} نشاطاً · {hm(minutes)} في الأسبوع</p>
                <div className="mb-3 grid grid-cols-7 gap-1">
                  {[...Array(7)].map((_, i) => {
                    const n = t.blocks.filter((b) => b.weekday === i).length;
                    return <span key={i} title={WEEKDAY_NAMES[i]} className="h-1.5 rounded-full" style={{ background: n ? `color-mix(in oklab, var(--color-accent) ${Math.min(30 + n * 15, 100)}%, transparent)` : "var(--color-line)" }} />;
                  })}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" onClick={() => setViewing(t.id)}><Icon name="grid" className="size-3.5" />الجدول والطباعة</Button>
                  {!t.archivedAt && t.id !== settings.defaultTemplateId && <Button size="sm" variant="subtle" onClick={() => service.saveSettings({ defaultTemplateId: t.id })}>اجعله النشط</Button>}
                  {!t.archivedAt && <Button size="sm" variant="ghost" onClick={() => setApplying(t.id)}>تطبيق</Button>}
                  <Button size="sm" variant="subtle" onClick={() => setEditing(t)}><Icon name="edit" className="size-3.5" />تعديل</Button>
                  <Button size="sm" variant="ghost" onClick={() => service.copyTemplate(t.id)}>نسخ</Button>
                  <Button size="sm" variant="ghost" onClick={() => service.archiveTemplate(t.id, !t.archivedAt)}>{t.archivedAt ? "استعادة" : "أرشفة"}</Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}
      {applying && <ApplyTemplateDialog templateId={applying} onClose={() => setApplying(null)} />}
    </div>
  );
}

type Draft = Omit<TemplateBlock, "id"> & { id: string };

function TemplateEditor({ template, onClose }: { template?: ScheduleTemplate; onClose: () => void }) {
  const service = useCalendarService();
  const settings = useSettings();
  const color = useBlockColor();
  const days = refWeek(settings.weekStart);
  const [name, setName] = useState(template?.name ?? "");
  const [description, setDescription] = useState(template?.description ?? "");
  const [blocks, setBlocks] = useState<Draft[]>(template?.blocks ?? []);
  const [edit, setEdit] = useState<{ block: Draft; isNew: boolean } | null>(null);
  const [error, setError] = useState("");

  const items: GridItem[] = blocks.map((b) => ({ key: b.id, date: days.find((d) => wdOf(d) === b.weekday)!, start: b.start, end: b.end, title: b.anchor?.start ? `${b.title} (${anchorLabel(b.anchor.start)})` : b.title, color: color(b), flex: b.flex, status: null, icon: categoryIcon(b.category), movable: true }));
  const save = async (asNew = false) => {
    setError("");
    try {
      await service.saveTemplate({ id: asNew ? undefined : template?.id, name: asNew && name === template?.name ? `${name} (نسخة)` : name, description, blocks: asNew ? blocks.map(({ id: _id, ...b }) => b) : blocks });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <Field label="اسم البرنامج"><Input value={name} onChange={(e) => setName(e.target.value)} placeholder="البرنامج الأسبوعي العادي" className="w-72" /></Field>
        <Field label="وصف (اختياري)"><Input value={description} onChange={(e) => setDescription(e.target.value)} className="w-72" /></Field>
        <div className="ms-auto flex gap-2">
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          {template && <Button variant="subtle" disabled={!name.trim()} onClick={() => save(true)}>حفظ كنسخة جديدة</Button>}
          <Button disabled={!name.trim()} onClick={() => save()}>حفظ البرنامج</Button>
        </div>
      </div>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <p className="text-xs text-muted">انقر في الشبكة لإضافة نشاط، واسحبه لنقله بين الأيام، ومن حافته السفلى لتغيير مدته. يمكن إضافة النشاط نفسه لعدة أيام دفعة واحدة.</p>
      <Card className="overflow-hidden p-0">
        <TimeGrid
          ariaLabel="محرر البرنامج"
          days={days}
          items={items}
          dayStart={settings.dayStart}
          dayEnd={settings.dayEnd}
          hourPx={40}
          dayLabel={(d) => <span className="text-xs font-semibold">{WEEKDAY_NAMES[wdOf(d)]}</span>}
          onCreate={(date, start) => setEdit({ isNew: true, block: { id: crypto.randomUUID(), weekday: wdOf(date), start, end: start + 60, title: "", kind: "block", category: "focus", flex: "flexible", ref: null, areaId: null, notes: "" } })}
          onOpen={(key) => { const b = blocks.find((x) => x.id === key); if (b) setEdit({ isNew: false, block: b }); }}
          // moving or resizing by hand fixes the times (the prayer tie is dropped)
          onChange={(key, date, start, end) => setBlocks((bs) => bs.map((b) => (b.id === key ? { ...b, weekday: wdOf(date), start, end, anchor: null } : b)))}
        />
      </Card>
      {edit && (
        <TemplateBlockDialog
          block={edit.block}
          isNew={edit.isNew}
          repeats={blocks.filter((x) => x.title.trim() === edit.block.title.trim()).length}
          weekStart={settings.weekStart}
          onClose={() => setEdit(null)}
          onSave={(b, extraDays, allDays) => {
            setBlocks((bs) => {
              const others = bs.filter((x) => x.id !== b.id);
              return [...(allDays ? applyToAllDays(others, edit.block.title, b) : others), b, ...extraDays.map((wd) => ({ ...b, id: crypto.randomUUID(), weekday: wd }))];
            });
            setEdit(null);
          }}
          onDelete={() => { setBlocks((bs) => bs.filter((x) => x.id !== edit.block.id)); setEdit(null); }}
        />
      )}
    </div>
  );
}

function TemplateBlockDialog({ block, isNew, repeats, weekStart, onSave, onDelete, onClose }: { block: Draft; isNew: boolean; /** days with an activity of this name */ repeats: number; weekStart: number; onSave: (b: Draft, extraDays: number[], allDays: boolean) => void; onDelete: () => void; onClose: () => void }) {
  const [b, setB] = useState(block);
  const [allDays, setAllDays] = useState(false);
  const [also, setAlso] = useState<number[]>([]);
  const set = (p: Partial<Draft>) => setB((x) => ({ ...x, ...p }));
  const order = [weekStart, ...[1, 2, 3, 4, 5, 6].map((i) => (weekStart + i) % 7)];
  return (
    <Dialog
      open
      onClose={onClose}
      title={isNew ? "نشاط في القالب" : "تعديل نشاط القالب"}
      footer={<>{!isNew && <Button variant="danger" className="me-auto" onClick={onDelete}><Icon name="trash" className="size-4" />حذف</Button>}<Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!b.title.trim()} onClick={() => onSave(b, also.filter((d) => d !== b.weekday), allDays)}>حفظ</Button></>}
    >
      <Field label="النشاط"><Input autoFocus value={b.title} onChange={(e) => set({ title: e.target.value })} placeholder="عمل عميق، وقت العائلة، رياضة…" /></Field>
      {!isNew && repeats > 1 && <SwitchField checked={allDays} onChange={setAllDays} label={`طبّق الاسم واللون والمجال على كل الأيام التي يتكرر فيها (${repeats})`} />}
      <div className="grid grid-cols-2 gap-3">
        <TimeOrPrayer label="من" minutes={b.start} anchor={b.anchor?.start ?? null} onTime={(v) => set({ start: v, end: v + (b.end - b.start) })} onAnchor={(a) => set({ anchor: { ...b.anchor, start: a } })} />
        <TimeOrPrayer label="إلى" minutes={b.end} anchor={b.anchor?.end ?? null} onTime={(v) => set({ end: v <= b.start ? v + DAY : v })} onAnchor={(a) => set({ anchor: { ...b.anchor, end: a } })} />
      </div>
      {(b.anchor?.start || b.anchor?.end) && <p className="text-[11px] text-muted">المرتبط بالصلاة يتبع أوقاتها كل يوم (حسب مدينتك في إعدادات التقويم)؛ إن ارتبطت البداية فقط تبقى المدة نفسها.</p>}
      <Group label="اللون">
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="اختيار اللون">
          <button type="button" role="radio" aria-checked={!b.color} onClick={() => set({ color: null })} className={cn("rounded-full border px-2.5 py-1 text-xs", !b.color ? "border-accent text-accent" : "border-line text-muted")}>لون المجال</button>
          {Object.entries(AREA_COLORS).map(([key, c]) => <button key={key} type="button" role="radio" aria-checked={b.color === key} aria-label={c.label} title={c.label} onClick={() => set({ color: key })} className={cn("size-7 rounded-full border-2", b.color === key ? "border-ink" : "border-transparent")} style={{ background: c.hex }} />)}
        </div>
      </Group>
      <Group label={isNew ? "الأيام" : "اليوم"} hint={isNew ? "اختر أكثر من يوم لتكرار النشاط في القالب" : undefined}>
        <div className="flex flex-wrap gap-1">
          {order.map((wd) => {
            const on = wd === b.weekday || also.includes(wd);
            return (
              <button key={wd} type="button" aria-pressed={on} onClick={() => (isNew ? (wd === b.weekday ? null : setAlso(on ? also.filter((x) => x !== wd) : [...also, wd])) : set({ weekday: wd }))} className={cn("rounded-lg px-2.5 py-1 text-xs", on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>{WEEKDAY_NAMES[wd]}</button>
            );
          })}
        </div>
      </Group>
      <div className="grid grid-cols-2 gap-3">
        <Field label="النوع"><Select value={b.category} onChange={(e) => set({ category: e.target.value as Category })}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
        <Field label="المجال"><Select value={b.areaId ?? ""} onChange={(e) => set({ areaId: e.target.value || null })}><option value="">بدون</option><AreaOptions value={b.areaId} /></Select></Field>
      </div>
      <Group label="المرونة"><ChoiceChips value={b.flex} onChange={(flex: Flex) => set({ flex, kind: flex === "fixed" && b.category === "appointment" ? "event" : "block" })} items={(["fixed", "flexible", "open"] as Flex[]).map((f) => ({ value: f, label: FLEX_LABEL[f] }))} /></Group>
      <Field label="ملاحظات"><Textarea rows={2} value={b.notes} onChange={(e) => set({ notes: e.target.value })} /></Field>
    </Dialog>
  );
}

/** A time typed by hand, or tied to a prayer with an offset (minutes after; negative = before). */
function TimeOrPrayer({ label, minutes, anchor, onTime, onAnchor }: { label: string; minutes: number; anchor: PrayerAnchor | null; onTime: (m: number) => void; onAnchor: (a: PrayerAnchor | null) => void }) {
  return (
    <Group label={label}>
      <div className="flex gap-1.5">
        <Select aria-label={`${label}: ساعة أم صلاة`} value={anchor?.prayer ?? ""} onChange={(e) => onAnchor(e.target.value ? { prayer: e.target.value as PrayerAnchor["prayer"], offset: anchor?.offset ?? 0 } : null)} className="w-28">
          <option value="">ساعة ثابتة</option>
          {(Object.keys(PRAYER_LABEL) as PrayerAnchor["prayer"][]).map((p) => <option key={p} value={p}>{PRAYER_LABEL[p]}</option>)}
        </Select>
        {anchor ? (
          <Input type="number" aria-label={`${label}: دقائق بعد الصلاة`} title="دقائق بعد الصلاة (بالسالب: قبلها)" value={anchor.offset} onChange={(e) => onAnchor({ ...anchor, offset: Number(e.target.value) || 0 })} className="w-20" />
        ) : (
          <Input type="time" aria-label={`${label}: الساعة`} value={toTimeInput(minutes % DAY)} onChange={(e) => { const v = parseTime(e.target.value); if (v !== null) onTime(v); }} className="flex-1" />
        )}
      </div>
    </Group>
  );
}

/**
 * Apply a template to one or more weeks: preview what will be added, what
 * already exists (not duplicated) and what collides; the person may leave out
 * colliding activities. Nothing existing is moved or replaced.
 */
export function ApplyTemplateDialog({ templateId, initialWeek, onClose }: { templateId?: string; initialWeek?: string; onClose: () => void }) {
  const service = useCalendarService();
  const settings = useSettings();
  const templates = useLiveQuery(() => service.listTemplates(), [service]);
  const [tid, setTid] = useState(templateId ?? "");
  const [from, setFrom] = useState(initialWeek ?? weekStartOf(addDays(localDate(), 7), settings.weekStart));
  const [weeks, setWeeks] = useState(1);
  const [preview, setPreview] = useState<{ drafts: ScheduledTemplateDraft[]; conflicts: Map<string, Conflict[]>; skippedExisting: number } | null>(null);
  const [exclude, setExclude] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<number | null>(null);
  const [error, setError] = useState("");
  const chosen = tid || templates?.[0]?.id || "";
  const days = () => Array.from({ length: weeks * 7 }, (_, i) => addDays(weekStartOf(from, settings.weekStart), i));
  const run = async () => {
    setError("");
    try {
      const p = await service.previewTemplate(chosen, days());
      setPreview(p);
      setExclude(new Set(p.conflicts.keys()));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title="تطبيق البرنامج على أسابيع"
      footer={done !== null ? <Button onClick={onClose}>تم</Button> : <><Button variant="ghost" onClick={onClose}>إلغاء</Button>{preview ? <Button disabled={!preview.drafts.length} onClick={async () => setDone((await service.applyTemplate(chosen, days(), { exclude: [...exclude] })).length)}>إضافة {preview.drafts.length - exclude.size} نشاطاً</Button> : <Button disabled={!chosen} onClick={run}>معاينة</Button>}</>}
    >
      {done !== null ? (
        <p className="text-sm">أُضيف {done} نشاطاً. يمكنك تعديل أي أسبوع دون أن يتغير القالب.</p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="البرنامج">
              <Select value={chosen} onChange={(e) => { setTid(e.target.value); setPreview(null); }}>
                {(templates ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </Select>
            </Field>
            <Field label="بداية من أسبوع"><Input type="date" value={from} onChange={(e) => { if (e.target.value) { setFrom(e.target.value); setPreview(null); } }} /></Field>
            <Field label="عدد الأسابيع"><Input type="number" min={1} max={26} value={weeks} onChange={(e) => { setWeeks(Math.max(1, Math.min(26, Number(e.target.value) || 1))); setPreview(null); }} /></Field>
          </div>
          {!templates?.length && <p className="text-sm text-muted">لا قوالب بعد.</p>}
          {preview && (
            <div className="space-y-2">
              <p className="text-sm">سيُضاف <b>{preview.drafts.length - exclude.size}</b> نشاطاً{preview.skippedExisting > 0 && <span className="text-muted"> · {preview.skippedExisting} موجودة مسبقاً من هذا القالب ولن تتكرر</span>}.</p>
              {preview.conflicts.size > 0 && (
                <div className="rounded-2xl border border-warn/40 bg-warn/10 p-3 text-sm">
                  <p className="mb-2 font-medium">تتعارض مع مواعيد موجودة (مستبعدة افتراضياً — المواعيد الحالية لا تُستبدل):</p>
                  <ul className="space-y-1">
                    {preview.drafts.filter((d) => preview.conflicts.has(d.key)).map((d) => (
                      <li key={d.key}>
                        <label className="flex items-start gap-2">
                          <input type="checkbox" className="mt-1" checked={!exclude.has(d.key)} onChange={(e) => { const n = new Set(exclude); if (e.target.checked) n.delete(d.key); else n.add(d.key); setExclude(n); }} />
                          <span>{d.block.title} · {dayFmt(d.date, { weekday: "long", day: "numeric", month: "long" })} {formatTime(d.block.start)}<span className="block text-xs text-muted">{preview.conflicts.get(d.key)!.map((c) => c.message).join("، ")}</span></span>
                        </label>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </>
      )}
    </Dialog>
  );
}
