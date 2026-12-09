import { WEEKDAY_NAMES } from "@life-os/kernel";
import { useKernel } from "@life-os/kernel/react";
import { Button, ChoiceChips, cn, Dialog, EntityPicker, Field, Icon, Input, Textarea, type PickableItem } from "@life-os/ui";
import { useState } from "react";
import { useCalendarService } from "./hooks";
import { parseTime, toTimeInput } from "./service";
import { EVENT_ENTITY, type CalendarEvent, type Repeat } from "./types";

export interface EventDraft {
  id?: string;
  title: string;
  date: string;
  start: number | null;
  end: number | null;
  kind: CalendarEvent["kind"];
  notes: string;
  repeat: Repeat;
}

export function EventDialog({ draft: initial, onClose }: { draft: EventDraft; onClose: () => void }) {
  const service = useCalendarService();
  const kernel = useKernel();
  const [d, setD] = useState(initial);
  const [linked, setLinked] = useState<PickableItem | null>(null);
  const [picking, setPicking] = useState(false);
  const set = (p: Partial<EventDraft>) => setD((x) => ({ ...x, ...p }));
  const allDay = d.start === null;

  const save = async () => {
    const e = await service.save(d);
    if (linked) await kernel.links.link({ type: EVENT_ENTITY, id: e.id }, { type: linked.type, id: linked.id }, "schedules");
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={d.id ? "تعديل الحدث" : d.kind === "block" ? "حجز وقت" : "حدث جديد"}
      footer={
        <>
          {d.id && <Button variant="danger" className="me-auto" onClick={async () => { await service.remove(d.id!); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save}>حفظ</Button>
        </>
      }
    >
      <ChoiceChips value={d.kind} onChange={(kind) => set({ kind })} items={[{ value: "event", label: "موعد / حدث" }, { value: "block", label: "وقت محجوز لعمل" }]} />
      <Field label="العنوان">
        <Input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder={d.kind === "block" ? "وقت عميق: …" : "اجتماع، موعد…"} />
      </Field>
      {!d.id && (
        <div className="flex items-center gap-2 text-sm">
          {linked ? (
            <span className="flex items-center gap-2 rounded-xl bg-accent/10 px-3 py-1.5 text-accent">
              <Icon name={linked.icon} className="size-4" />{linked.title}
              <button type="button" aria-label="إزالة" onClick={() => setLinked(null)}><Icon name="close" className="size-3.5" /></button>
            </span>
          ) : (
            <Button variant="subtle" size="sm" onClick={() => setPicking(true)}><Icon name="link" className="size-3.5" />ربط بمهمة أو هدف</Button>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="التاريخ"><Input type="date" value={d.date} onChange={(e) => e.target.value && set({ date: e.target.value })} /></Field>
        <Field label="المدة">
          <label className="flex h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={allDay} onChange={(e) => set(e.target.checked ? { start: null, end: null } : { start: 9 * 60, end: 10 * 60 })} className="size-4 accent-[var(--accent)]" />
            طوال اليوم
          </label>
        </Field>
      </div>
      {!allDay && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="من"><Input type="time" value={toTimeInput(d.start!)} onChange={(e) => { const v = parseTime(e.target.value); if (v !== null) set({ start: v, end: Math.max(d.end ?? v + 60, v + 15) }); }} /></Field>
          <Field label="إلى"><Input type="time" value={toTimeInput(d.end ?? d.start! + 60)} onChange={(e) => { const v = parseTime(e.target.value); if (v !== null) set({ end: v }); }} /></Field>
        </div>
      )}
      <Field label="التكرار">
        <ChoiceChips value={d.repeat.type} onChange={(type) => set({ repeat: type === "weekly" ? { type, days: [new Date(`${d.date}T12:00:00`).getDay()] } : { type } })} items={[{ value: "none", label: "مرة واحدة" }, { value: "daily", label: "يومياً" }, { value: "weekly", label: "أسبوعياً" }]} />
      </Field>
      {d.repeat.type === "weekly" && (
        <div className="flex flex-wrap gap-1.5">
          {[6, 0, 1, 2, 3, 4, 5].map((day) => {
            const days = (d.repeat as { days: number[] }).days;
            const on = days.includes(day);
            return (
              <button key={day} type="button" aria-pressed={on} onClick={() => set({ repeat: { type: "weekly", days: on ? days.filter((x) => x !== day) : [...days, day] } })} className={cn("rounded-xl px-3 py-1.5 text-xs", on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>
                {WEEKDAY_NAMES[day]}
              </button>
            );
          })}
        </div>
      )}
      <Field label="ملاحظات"><Textarea value={d.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} /></Field>
      {picking && (
        <EntityPicker
          title="ربط الحدث"
          onClose={() => setPicking(false)}
          search={(q) => kernel.entities.search(q, 30).then((r) => r.filter((x) => x.type !== EVENT_ENTITY))}
          onPick={(item) => { setLinked(item); if (!d.title.trim()) set({ title: d.kind === "block" ? `وقت عميق: ${item.title}` : item.title }); }}
        />
      )}
    </Dialog>
  );
}
