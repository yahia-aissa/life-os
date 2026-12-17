import { addDays, localDate, startOfWeek } from "@life-os/kernel";
import { useQueryParam } from "@life-os/kernel/react";
import { Button, Card, Dialog, EmptyState, Field, Icon, Input, PageHeader, Select, Tabs } from "@life-os/ui";
import { useState } from "react";
import { RoutinesView } from "./components";
import { criterionLabel, scheduleLabel, stats, targetOn } from "./engine";
import { HabitDetail } from "./HabitDetail";
import { HabitDialog } from "./HabitDialog";
import { AnalyticsView, HabitsListView, OverviewView, TrackingView } from "./HabitsViews";
import { useHabitsData, useHabitsService } from "./hooks";
import { LIBRARY, type LibraryHabit } from "./library";
import type { Habit, HabitTemplate } from "./types";
import { HabitIcon } from "./ui";

export type HabitsTab = "overview" | "habits" | "log" | "analytics" | "routines";
export const HABITS_TABS: { value: HabitsTab; label: string; icon: string }[] = [
  { value: "overview", label: "النظرة العامة", icon: "home" },
  { value: "habits", label: "العادات", icon: "habits" },
  { value: "log", label: "سجل المتابعة", icon: "calendar" },
  { value: "analytics", label: "التحليلات", icon: "chart" },
  { value: "routines", label: "الروتين", icon: "clock" },
];

export function HabitsPage() {
  const { data } = useHabitsData();
  const [id, setId] = useQueryParam("id");
  const [tabParam, setTab] = useQueryParam("tab");
  const [run] = useQueryParam("run");
  const [dialog, setDialog] = useState<{ type: "new"; from?: LibraryHabit } | { type: "library" } | { type: "review" } | null>(null);
  if (!data) return null;
  if (id) return <div className="mx-auto max-w-5xl"><HabitDetail key={id} habitId={id} onBack={() => setId(null)} /></div>;
  const tab: HabitsTab = HABITS_TABS.some((t) => t.value === tabParam) ? (tabParam as HabitsTab) : "overview";
  // execution mode: the routine alone, without the page's header and tabs
  if (tab === "routines" && run) return <div className="mx-auto max-w-6xl pt-2"><RoutinesView /></div>;
  const open = (x: string) => { setTab(null); setId(x); };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="العادات والروتين"
        subtitle="ممارسات صغيرة مستمرة تحوّل رؤيتك وأهدافك إلى واقع — بمرونة لا بمثالية."
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setDialog({ type: "library" })}><Icon name="book" className="size-4" />مكتبة القوالب</Button>
            {data.habits.length > 0 && <Button variant="subtle" onClick={() => setDialog({ type: "review" })}><Icon name="history" className="size-4" />مراجعة العادات</Button>}
            <Button onClick={() => setDialog({ type: "new" })}><Icon name="plus" className="size-4" />عادة جديدة</Button>
          </div>
        }
      />
      <div className="mb-4 overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => setTab(v === "overview" ? null : v)} items={HABITS_TABS} /></div>

      {data.all.length === 0 && tab !== "routines" ? (
        <Card>
          <EmptyState icon="habits" title="ابدأ بعادة واحدة صغيرة" hint="عادة واضحة بمعيار بسيط أفضل من عشر عادات مثالية. أنشئ عادتك، أو اختر من مكتبة القوالب وعدّلها كما تشاء." />
          <div className="flex justify-center gap-2">
            <Button onClick={() => setDialog({ type: "new" })}><Icon name="plus" className="size-4" />عادة جديدة</Button>
            <Button variant="subtle" onClick={() => setDialog({ type: "library" })}>مكتبة القوالب</Button>
          </div>
        </Card>
      ) : (
        <>
          {tab === "overview" && <OverviewView onOpen={open} />}
          {tab === "habits" && <HabitsListView onOpen={open} />}
          {tab === "log" && <TrackingView onOpen={open} />}
          {tab === "analytics" && <AnalyticsView onOpen={open} />}
          {tab === "routines" && <RoutinesView />}
        </>
      )}

      {dialog?.type === "new" && <HabitDialog from={dialog.from} habits={data.all} onClose={() => setDialog(null)} onSaved={open} />}
      {dialog?.type === "library" && <LibraryDialog templates={data.templates} onPick={(from) => setDialog({ type: "new", from })} onClose={() => setDialog(null)} />}
      {dialog?.type === "review" && <ReviewDialog habits={data.habits} onClose={() => setDialog(null)} />}
    </div>
  );
}

/** Templates to start from: built-in examples and the person's own. Nothing is added until chosen. */
function LibraryDialog({ templates, onPick, onClose }: { templates: HabitTemplate[]; onPick: (h: LibraryHabit) => void; onClose: () => void }) {
  const [cat, setCat] = useState(LIBRARY[0]!.id);
  const service = useHabitsService();
  const own = templates.filter((t) => t.category === cat);
  const group = LIBRARY.find((g) => g.id === cat)!;
  return (
    <Dialog open wide onClose={onClose} title="مكتبة قوالب العادات" footer={<Button variant="ghost" onClick={onClose}>إغلاق</Button>}>
      <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="التصنيفات">
        {LIBRARY.map((g) => <button key={g.id} type="button" role="tab" aria-selected={g.id === cat} onClick={() => setCat(g.id)} className={`rounded-full px-3 py-1 text-xs ${g.id === cat ? "bg-accent text-on-accent" : "bg-surface-2 text-muted"}`}>{g.label}</button>)}
      </div>
      <p className="text-xs text-muted">اختر قالباً لتعدّل كل خصائصه قبل الحفظ. لا يُضاف شيء إلى عاداتك دون اختيارك.</p>
      <ul className="grid gap-2 sm:grid-cols-2">
        {[...group.habits.map((h) => ({ key: h.name, h, own: null as HabitTemplate | null })), ...own.map((t) => ({ key: t.id, own: t, h: { ...t.definition, name: t.definition.name ?? t.name, icon: t.definition.icon ?? "habits", measure: t.definition.measure ?? "binary", unit: t.definition.unit ?? "", schedule: t.definition.schedule ?? group.habits[0]!.schedule, timeOfDay: t.definition.timeOfDay ?? "anytime" } as LibraryHabit }))].map(({ key, h, own: o }) => (
          <li key={key} className="flex items-center gap-3 rounded-2xl border border-line p-3">
            <HabitIcon habit={{ ...h, color: null, areaId: null } as unknown as Habit} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">{h.name}{o && <span className="ms-1 text-[10px] text-accent">قالبك</span>}</p>
              <p className="text-[11px] text-muted">{criterionLabel(h, h.target)} · {scheduleLabel(h.schedule)}</p>
            </div>
            <Button size="sm" variant="subtle" onClick={() => onPick(h)}>استخدام</Button>
            {o && <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف القالب ${h.name}`} onClick={() => service.removeTemplate(o.id)}><Icon name="trash" className="size-3.5" /></Button>}
          </li>
        ))}
      </ul>
    </Dialog>
  );
}

/**
 * Habits review: last week's facts per habit and a decision for each
 * (continue, lighter/stronger criterion, other frequency, pause, archive).
 * Decisions are kept in each habit's history; the periodic review itself
 * stays in the reviews module.
 */
function ReviewDialog({ habits, onClose }: { habits: Habit[]; onClose: () => void }) {
  const { service, idx } = useHabitsData();
  const today = localDate();
  const to = addDays(startOfWeek(today), -1);
  const from = addDays(to, -6);
  const [choice, setChoice] = useState<Record<string, { decision: string; target?: number; times?: number; note: string }>>({});
  const [done, setDone] = useState(false);
  const active = habits.filter((h) => h.status === "active");
  const apply = async () => {
    for (const h of active) {
      const c = choice[h.id];
      if (!c || !c.decision) continue;
      if (c.decision === "target") await service.decide(h.id, "target", { target: c.target, note: c.note });
      else if (c.decision === "schedule") await service.decide(h.id, "schedule", { schedule: { kind: "quota", times: c.times ?? 3, per: "week" }, note: c.note });
      else await service.decide(h.id, c.decision as "continue" | "pause" | "archive", { note: c.note });
    }
    setDone(true);
  };
  return (
    <Dialog open wide onClose={onClose} title="مراجعة العادات — الأسبوع الماضي" footer={done ? <Button onClick={onClose}>تم</Button> : <><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={apply}>حفظ القرارات</Button></>}>
      {done ? <p className="text-sm">حُفظت قراراتك في سجل كل عادة. يمكنك متابعة المراجعة الأسبوعية من قسم «المراجعات».</p> : (
        <ul className="space-y-3">
          {active.map((h) => {
            const s = stats(h, idx, from, to, today);
            const c = choice[h.id] ?? { decision: "", note: "" };
            const set = (p: Partial<typeof c>) => setChoice({ ...choice, [h.id]: { ...c, ...p } });
            return (
              <li key={h.id} className="rounded-2xl border border-line p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                  <HabitIcon habit={h} size="sm" />
                  <span className="font-medium">{h.name}</span>
                  <span className="text-xs text-muted">
                    {h.schedule.kind === "quota" ? `${s.done} ممارسات` : `${s.done} من ${s.required - s.unrecorded} أيام مسجلة`}{s.unrecorded ? ` · ${s.unrecorded} بلا تسجيل` : ""} · المعيار {criterionLabel(h, targetOn(h, today))} · {scheduleLabel(h.schedule)}
                  </span>
                </div>
                <div className="grid gap-2 sm:grid-cols-3">
                  <Select aria-label={`قرار ${h.name}`} value={c.decision} onChange={(e) => set({ decision: e.target.value })}>
                    <option value="">بلا قرار</option>
                    <option value="continue">الاستمرار كما هي</option>
                    {h.measure !== "binary" && <option value="target">تعديل المعيار</option>}
                    <option value="schedule">تغيير معدل التكرار</option>
                    <option value="pause">تعليقها مؤقتاً</option>
                    <option value="archive">أرشفتها</option>
                  </Select>
                  {c.decision === "target" && <Input type="number" min={1} aria-label={`المعيار الجديد لـ${h.name}`} placeholder="المعيار الجديد" value={c.target ?? ""} onChange={(e) => set({ target: Number(e.target.value) || undefined })} />}
                  {c.decision === "schedule" && <Field label="مرات أسبوعياً"><Input type="number" min={1} max={7} value={c.times ?? 3} onChange={(e) => set({ times: Number(e.target.value) || 3 })} /></Field>}
                  <Input aria-label={`ملاحظة ${h.name}`} placeholder="ملاحظة أو عقبة" value={c.note} onChange={(e) => set({ note: e.target.value })} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
