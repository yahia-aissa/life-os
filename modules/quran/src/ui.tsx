import { localDate } from "@life-os/kernel";
import { AreaOptions, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Button, ChoiceChips, Dialog, Field, Input, Select, SwitchField, Textarea } from "@life-os/ui";
import { useState } from "react";
import { SURAHS } from "./data/warsh";
import { ayahCount, formatRange, isRef, versesIn, wirdEnd } from "./engine";
import { useQuranService, type QuranData } from "./hooks";
import { KIND_LABEL, MASTERY_LABEL, WIRD_UNIT_LABEL, type ActivityKind, type Mastery, type Ref, type WirdUnit } from "./types";

/** Surah select (names as printed in the KFGQPC Warsh data, with their ayah counts). */
export function SurahSelect({ value, onChange, label }: { value: number; onChange: (s: number) => void; label: string }) {
  return (
    <Select aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {SURAHS.map(([name, n], i) => <option key={i} value={i + 1}>{i + 1}. {name} ({n})</option>)}
    </Select>
  );
}

/** One ayah: surah + ayah number (limited to that surah's count in Warsh). */
export function RefInput({ value, onChange, label }: { value: Ref; onChange: (r: Ref) => void; label: string }) {
  return (
    <div className="grid grid-cols-[1fr_88px] gap-2">
      <SurahSelect label={`${label}: السورة`} value={value.s} onChange={(s) => onChange({ s, a: Math.min(value.a, ayahCount(s)) })} />
      <Input type="number" min={1} max={ayahCount(value.s)} value={value.a} onChange={(e) => onChange({ s: value.s, a: Math.max(1, Math.min(ayahCount(value.s), Number(e.target.value) || 1)) })} aria-label={`${label}: الآية`} />
    </div>
  );
}

/** A labelled group for compound inputs (a <label> may hold one control only). */
export function FieldGroup({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <span className="block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted">{hint}</span>}
    </div>
  );
}

export const MASTERY_ITEMS = (Object.keys(MASTERY_LABEL) as Mastery[]).map((m) => ({ value: m, label: MASTERY_LABEL[m] }));

/** Records a memorization, review or recitation session. */
export function LogDialog({ data, kind: initialKind, from: initialFrom, to: initialTo, onClose }: { data: QuranData; kind: ActivityKind; from?: Ref; to?: Ref; onClose: () => void }) {
  const service = useQuranService();
  const active = data.summary.active;
  const start: Ref = initialFrom ?? (initialKind === "recite" && active?.position ? active.position : { s: 1, a: 1 });
  const [kind, setKind] = useState<ActivityKind>(initialKind);
  const [from, setFrom] = useState<Ref>(start);
  const [to, setTo] = useState<Ref>(initialTo ?? (initialKind === "recite" && data.settings.wird ? wirdEnd(start, data.settings.wird) : { s: start.s, a: ayahCount(start.s) }));
  const [date, setDate] = useState(localDate());
  const [mastery, setMastery] = useState<Mastery | "">("");
  const [minutes, setMinutes] = useState("");
  const [note, setNote] = useState("");
  const [inKhatma, setInKhatma] = useState(!!active);
  const [error, setError] = useState("");
  const valid = isRef(from) && isRef(to) && versesIn(from, to) > 0;
  const save = async () => {
    setError("");
    try {
      const r = await service.log({ kind, date, from, to: kind === "memorize" ? { s: from.s, a: to.a } : to, mastery: mastery || null, khatmaId: kind === "recite" && inKhatma ? active?.id ?? null : null, minutes: minutes ? Number(minutes) : null, note });
      if (r.habitError) setError(`سُجّلت الجلسة، لكن تعذّر تسجيل العادة المرتبطة: ${r.habitError}`);
      else onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <Dialog open onClose={onClose} title="تسجيل جلسة" footer={<><Button variant="ghost" onClick={onClose}>إغلاق</Button><Button onClick={save} disabled={!valid}>حفظ</Button></>}>
      <div className="space-y-3">
        <ChoiceChips value={kind} onChange={setKind} items={(Object.keys(KIND_LABEL) as ActivityKind[]).map((k) => ({ value: k, label: KIND_LABEL[k] }))} />
        <FieldGroup label="من"><RefInput label="من" value={from} onChange={(r) => { setFrom(r); if (kind === "memorize" || versesIn(r, to) === 0) setTo({ s: r.s, a: Math.max(r.a, r.s === to.s ? to.a : r.a) }); }} /></FieldGroup>
        {kind === "memorize" ? (
          <Field label="إلى الآية"><Input type="number" min={from.a} max={ayahCount(from.s)} value={to.s === from.s ? to.a : from.a} onChange={(e) => setTo({ s: from.s, a: Math.max(from.a, Math.min(ayahCount(from.s), Number(e.target.value) || from.a)) })} aria-label="إلى الآية" /></Field>
        ) : (
          <FieldGroup label="إلى"><RefInput label="إلى" value={to} onChange={setTo} /></FieldGroup>
        )}
        {valid && <p className="text-xs text-muted">{formatRange(from, kind === "memorize" ? { s: from.s, a: to.a } : to)} · {versesIn(from, kind === "memorize" ? { s: from.s, a: to.a } : to)} آية</p>}
        {kind === "review" && <FieldGroup label="مستوى الإتقان (اختياري)"><ChoiceChips value={mastery} onChange={setMastery} items={[{ value: "", label: "بلا تقييم" }, ...MASTERY_ITEMS]} /></FieldGroup>}
        {kind === "recite" && active && <SwitchField checked={inKhatma} onChange={setInKhatma} label={`ضمن «${active.name}» (يحدّث موضع التوقف)`} />}
        <div className="grid grid-cols-2 gap-3">
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
          <Field label="المدة بالدقائق (اختياري)"><Input type="number" min={0} value={minutes} onChange={(e) => setMinutes(e.target.value)} /></Field>
        </div>
        <Field label="ملاحظات (اختياري)"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

/** Wird, life area, linked habit and reminder. */
export function SettingsDialog({ data, onClose }: { data: QuranData; onClose: () => void }) {
  const service = useQuranService();
  const kernel = useKernel();
  const habits = useLiveQuery(async () => (await kernel.entities.search("", 100)).filter((x) => x.type === "habit"), [kernel]);
  const s = data.settings;
  const [unit, setUnit] = useState<WirdUnit | "">(s.wird?.unit ?? "");
  const [amount, setAmount] = useState(s.wird?.amount ?? 1);
  const [areaId, setAreaId] = useState(s.areaId ?? "");
  const [habitId, setHabitId] = useState(s.habitId ?? "");
  const [reminder, setReminder] = useState(s.reminderAt == null ? "" : `${String(Math.floor(s.reminderAt / 60)).padStart(2, "0")}:${String(s.reminderAt % 60).padStart(2, "0")}`);
  const [error, setError] = useState("");
  const save = async () => {
    try {
      const [h, m] = reminder.split(":").map(Number);
      await service.saveSettings({ wird: unit ? { unit, amount } : null, areaId: areaId || null, habitId: habitId || null, reminderAt: reminder ? h! * 60 + m! : null });
      onClose();
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  };
  return (
    <Dialog open onClose={onClose} title="إعدادات القرآن" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={save}>حفظ</Button></>}>
      <div className="space-y-3">
        <FieldGroup label="الورد اليومي">
          <div className="grid grid-cols-[100px_1fr] gap-2">
            <Input type="number" min={1} value={amount} onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))} aria-label="مقدار الورد" disabled={!unit} />
            <Select aria-label="وحدة الورد" value={unit} onChange={(e) => setUnit(e.target.value as WirdUnit | "")}>
              <option value="">بلا ورد محدد</option>
              {(Object.keys(WIRD_UNIT_LABEL) as WirdUnit[]).map((u) => <option key={u} value={u}>{WIRD_UNIT_LABEL[u]}</option>)}
            </Select>
          </div>
        </FieldGroup>
        <Field label="مجال الحياة" hint="تظهر الوحدة في صفحة هذا المجال"><Select value={areaId} onChange={(e) => setAreaId(e.target.value)}><option value="">بدون</option><AreaOptions value={areaId || null} /></Select></Field>
        <Field label="عادة مرتبطة (اختياري)" hint="عند تسجيل تلاوة تُسجَّل ممارسة هذه العادة لذلك اليوم في صفحة العادات — سجل واحد لا يتكرر">
          <Select value={habitId} onChange={(e) => setHabitId(e.target.value)}><option value="">بدون</option>{habits?.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}</Select>
        </Field>
        <Field label="تذكير يومي بالورد (اختياري)"><Input type="time" value={reminder} onChange={(e) => setReminder(e.target.value)} /></Field>
        <p className="text-[11px] text-muted">رواية ورش عن نافع، العدد المدني الأخير (6214 آية). لا تعرض الوحدة نص القرآن؛ تعتمد على أسماء السور وأعداد الآيات والأجزاء والأحزاب من بيانات مجمع الملك فهد لطباعة المصحف الشريف، بعد مطابقتها بمصدر ثانٍ مستقل.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}
