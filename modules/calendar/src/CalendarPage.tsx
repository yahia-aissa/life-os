import { WEEKDAY_NAMES } from "@life-os/kernel";
import { useQueryParam } from "@life-os/kernel/react";
import { Button, Dialog, Field, Icon, Input, PageHeader, Select, SwitchField, Tabs } from "@life-os/ui";
import { useState } from "react";
import { CalendarView } from "./CalendarView";
import { useCalendarService, useSettings } from "./hooks";
import { PlannerView } from "./PlannerView";
import { ALGERIAN_CITIES } from "./prayer";
import { parseTime, toTimeInput } from "./schedule";
import { SeasonsView } from "./SeasonsView";
import { TemplatesView } from "./TemplatesView";
import { TimeView } from "./TimeView";
import { Group } from "./ui";

export type CalendarTab = "calendar" | "planner" | "templates" | "seasons" | "time";
export const CALENDAR_TABS: { value: CalendarTab; label: string; icon: string }[] = [
  { value: "calendar", label: "التقويم", icon: "calendar" },
  { value: "planner", label: "البرنامج الأسبوعي", icon: "layers" },
  { value: "templates", label: "البرنامج الأسبوعي الثابت", icon: "grid" },
  { value: "seasons", label: "البرامج الموسمية", icon: "sun" },
  { value: "time", label: "تتبع الوقت", icon: "clock" },
];

export function CalendarPage() {
  const [tabParam, setTab] = useQueryParam("tab");
  const tab: CalendarTab = CALENDAR_TABS.some((t) => t.value === tabParam) ? (tabParam as CalendarTab) : "calendar";
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <div className="mx-auto max-w-7xl">
      <PageHeader
        title="التقويم والبرنامج"
        subtitle="مواعيدك ووقتك المخصص لأهدافك ومشاريعك ومهامك — في مكان واحد."
        action={<Button variant="ghost" onClick={() => setSettingsOpen(true)}><Icon name="settings" className="size-4" />إعدادات التقويم</Button>}
      />
      <div className="mb-4 overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => setTab(v === "calendar" ? null : v)} items={CALENDAR_TABS} /></div>
      {tab === "calendar" && <CalendarView />}
      {tab === "planner" && <PlannerView />}
      {tab === "templates" && <TemplatesView />}
      {tab === "seasons" && <SeasonsView />}
      {tab === "time" && <TimeView />}
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

function SettingsDialog({ onClose }: { onClose: () => void }) {
  const service = useCalendarService();
  const s = useSettings();
  const save = (patch: Parameters<typeof service.saveSettings>[0]) => void service.saveSettings(patch);
  const time = (v: string, fallback: number) => parseTime(v) ?? fallback;
  const order = [s.weekStart, ...[1, 2, 3, 4, 5, 6].map((i) => (s.weekStart + i) % 7)];
  return (
    <Dialog open wide onClose={onClose} title="إعدادات التقويم" footer={<Button onClick={onClose}>تم</Button>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="بداية الأسبوع">
          <Select value={s.weekStart} onChange={(e) => save({ weekStart: Number(e.target.value) })}>
            {[6, 0, 1].map((d) => <option key={d} value={d}>{WEEKDAY_NAMES[d]}</option>)}
          </Select>
        </Field>
        <Field label="بداية اليوم"><Input type="time" value={toTimeInput(s.dayStart)} onChange={(e) => save({ dayStart: time(e.target.value, s.dayStart) })} /></Field>
        <Field label="نهاية اليوم"><Input type="time" value={toTimeInput(s.dayEnd)} onChange={(e) => save({ dayEnd: time(e.target.value, s.dayEnd) })} /></Field>
      </div>

      <Group label="النوم (اختياري)" hint="يظهر في البرنامج الأسبوعي، ويُنبّهك إن جدولت شيئاً فيه.">
        <SwitchField checked={!!s.sleep} onChange={(v) => save({ sleep: v ? { from: 23 * 60, to: 6 * 60 } : null })} label="تحديد وقت النوم والاستيقاظ" />
        {s.sleep && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="النوم"><Input type="time" value={toTimeInput(s.sleep.from)} onChange={(e) => save({ sleep: { ...s.sleep!, from: time(e.target.value, s.sleep!.from) } })} /></Field>
            <Field label="الاستيقاظ"><Input type="time" value={toTimeInput(s.sleep.to)} onChange={(e) => save({ sleep: { ...s.sleep!, to: time(e.target.value, s.sleep!.to) } })} /></Field>
          </div>
        )}
      </Group>

      <Group label="الوقت المتاح للأنشطة المخططة (بالساعات)" hint="للمقارنة بالوقت المجدول فقط. الراحة والوقت الحر لا تُحسب. لا يُفترض أن يُملأ كل وقت.">
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
          {order.map((d) => (
            <label key={d} className="space-y-1 text-center text-[11px] text-muted">
              <span className="block">{WEEKDAY_NAMES[d]}</span>
              <Input type="number" min={0} max={24} step={0.5} value={(s.capacity[d] ?? 0) / 60} onChange={(e) => save({ capacity: s.capacity.map((c, i) => (i === d ? Math.round(Math.max(0, Number(e.target.value) || 0) * 60) : c)) })} className="h-9 text-center" />
            </label>
          ))}
        </div>
      </Group>

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="وقت انتقالي افتراضي بين الالتزامات (دقائق)"><Input type="number" min={0} max={60} value={s.bufferMinutes} onChange={(e) => save({ bufferMinutes: Math.max(0, Number(e.target.value) || 0) })} /></Field>
        <div className="space-y-2 pt-6">
          <SwitchField checked={s.overloadAlerts} onChange={(v) => save({ overloadAlerts: v })} label="تنبيه هادئ عند تجاوز الوقت المتاح" />
        </div>
      </div>

      <Group label="تذكير التخطيط الأسبوعي" hint="يظهر ضمن التذكيرات، ويمكن إيقافه من الإعدادات العامة.">
        <SwitchField checked={!!s.planningReminder} onChange={(v) => save({ planningReminder: v ? { weekday: 5, at: 20 * 60 } : null })} label="ذكّرني بالتخطيط للأسبوع القادم" />
        {s.planningReminder && (
          <div className="grid grid-cols-2 gap-3">
            <Select aria-label="يوم التذكير" value={s.planningReminder.weekday} onChange={(e) => save({ planningReminder: { ...s.planningReminder!, weekday: Number(e.target.value) } })}>
              {order.map((d) => <option key={d} value={d}>{WEEKDAY_NAMES[d]}</option>)}
            </Select>
            <Input type="time" aria-label="وقت التذكير" value={toTimeInput(s.planningReminder.at)} onChange={(e) => save({ planningReminder: { ...s.planningReminder!, at: time(e.target.value, s.planningReminder!.at) } })} />
          </div>
        )}
      </Group>

      <Group label="مواقيت الصلاة">
        <SwitchField checked={s.showPrayers} onChange={(v) => save({ showPrayers: v })} label="إظهار أوقات الصلاة في التقويم" />
        <Select aria-label="المدينة" value={s.cityId} onChange={(e) => save({ cityId: e.target.value })}>
          {ALGERIAN_CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <p className="text-[11px] text-faint">الحساب محلي دون إنترنت: الفجر 18°، العشاء 17°، العصر بظل المثل (وزارة الشؤون الدينية).</p>
      </Group>
    </Dialog>
  );
}
