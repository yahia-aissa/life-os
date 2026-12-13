import { useAreas } from "@life-os/kernel/react";
import { Button, ChoiceChips, Dialog, Field, Icon, Input, Select, Textarea } from "@life-os/ui";
import { useState } from "react";
import { useGoalsService } from "./hooks";
import type { GoalInput } from "./service";
import type { Goal, KeyResult, Project } from "./types";

type KrDraft = Omit<KeyResult, "id"> & { id?: string };

export function GoalDialog({ goal, onClose }: { goal?: Goal; onClose: () => void }) {
  const service = useGoalsService();
  const { areas, areaOf } = useAreas();
  const [title, setTitle] = useState(goal?.title ?? "");
  const [areaId, setAreaId] = useState<string | null>(goal?.areaId ?? null);
  const [why, setWhy] = useState(goal?.why ?? "");
  const [dueDate, setDueDate] = useState(goal?.dueDate ?? "");
  const [krs, setKrs] = useState<KrDraft[]>(goal?.keyResults ?? [{ title: "", start: 0, current: 0, target: 10 }]);
  const upd = (i: number, p: Partial<KrDraft>) => setKrs((x) => x.map((k, j) => (j === i ? { ...k, ...p } : k)));

  const save = async () => {
    const input: GoalInput & { id?: string } = { id: goal?.id, title, areaId, why, dueDate: dueDate || null, keyResults: krs };
    await service.saveGoal(input);
    onClose();
  };

  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={goal ? "تعديل الهدف" : "هدف جديد"}
      footer={
        <>
          {goal && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeGoal(goal.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save} disabled={!title.trim()}>حفظ</Button>
        </>
      }
    >
      <Field label="الهدف"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: إطلاق المتجر الإلكتروني" /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="مجال الحياة">
          <Select value={areaId ?? ""} onChange={(e) => setAreaId(e.target.value || null)}>
            <option value="">بدون</option>
            {areas.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            {areaId && !areas.some((a) => a.id === areaId) && areaOf(areaId) && <option value={areaId}>{areaOf(areaId)!.name}</option>}
          </Select>
        </Field>
        <Field label="الموعد النهائي"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
      </div>
      <Field label="لماذا هذا الهدف مهم لك؟" hint="سيظهر لك هذا السبب عندما تحتاج إلى تذكير.">
        <Textarea value={why} onChange={(e) => setWhy(e.target.value)} rows={2} />
      </Field>
      <Field label="النتائج الرئيسية (كيف ستقيس التقدم؟)">
        <div className="space-y-2">
          {krs.map((k, i) => (
            <div key={k.id ?? i} className="grid grid-cols-[1fr_70px_70px_80px_auto] items-center gap-2">
              <Input value={k.title} onChange={(e) => upd(i, { title: e.target.value })} placeholder="مثال: كتب منجزة" aria-label="النتيجة" />
              <Input type="number" value={k.start} onChange={(e) => upd(i, { start: Number(e.target.value) })} aria-label="البداية" title="البداية" />
              <Input type="number" value={k.target} onChange={(e) => upd(i, { target: Number(e.target.value) })} aria-label="الهدف" title="الهدف" />
              <Input value={k.unit ?? ""} onChange={(e) => upd(i, { unit: e.target.value })} placeholder="الوحدة" aria-label="الوحدة" />
              <Button variant="ghost" size="icon" aria-label="حذف" onClick={() => setKrs((x) => x.filter((_, j) => j !== i))}><Icon name="close" className="size-4" /></Button>
            </div>
          ))}
          <div className="flex items-center justify-between text-[11px] text-muted">
            <Button variant="subtle" size="sm" onClick={() => setKrs((x) => [...x, { title: "", start: 0, current: 0, target: 10 }])}><Icon name="plus" className="size-3.5" />نتيجة</Button>
            <span>البداية ← الهدف (يمكن أن يكون تنازلياً مثل الوزن)</span>
          </div>
        </div>
      </Field>
    </Dialog>
  );
}

export function ProjectDialog({ project, goalId, onClose }: { project?: Project; goalId: string | null; onClose: () => void }) {
  const service = useGoalsService();
  const [title, setTitle] = useState(project?.title ?? "");
  const [status, setStatus] = useState<Project["status"]>(project?.status ?? "next");
  const [dueDate, setDueDate] = useState(project?.dueDate ?? "");
  const save = async () => {
    await service.saveProject({ id: project?.id, goalId: project?.goalId ?? goalId, title, status, dueDate: dueDate || null });
    onClose();
  };
  return (
    <Dialog
      open
      onClose={onClose}
      title={project ? "تعديل المشروع" : "مشروع جديد"}
      footer={
        <>
          {project && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeProject(project.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={save} disabled={!title.trim()}>حفظ</Button>
        </>
      }
    >
      <Field label="اسم المشروع"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثال: ربط الدفع والشحن" /></Field>
      <Field label="الحالة"><ChoiceChips value={status} onChange={setStatus} items={[{ value: "next", label: "التالي" }, { value: "active", label: "قيد العمل" }, { value: "done", label: "منجز" }]} /></Field>
      <Field label="الموعد"><Input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>
    </Dialog>
  );
}
