import { AREA_COLORS, areaColor, NO_REPEAT, WEEKDAY_NAMES, WEEK_START } from "@life-os/kernel";
import { useAreas, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Badge, cn, Icon, Input } from "@life-os/ui";
import type { FullRoutine } from "./routine";
import { SESSION_STATUS_LABEL, STEP_KIND_ICON, type RoutineSchedule, type SessionStatus, type StepKind } from "./types";

export const ROUTINE_ICONS = ["sun", "moon", "clock", "work", "book", "learning", "heart", "flame", "zap", "users", "star", "compass", "target", "history", "habits"];
export const KIND_SUGGESTIONS = ["روتين الصباح", "روتين المساء", "روتين بداية العمل", "روتين نهاية العمل", "روتين التعلم والمطالعة", "الروتين الإيماني", "روتين النشاط البدني", "روتين المراجعة والتخطيط", "روتين العطلة", "الروتين الموسمي"];
export type PeriodInfo = { id: string; kind: string; label: string; start: string; end: string };

export const fmtMin = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} س${m % 60 ? ` و${m % 60} د` : ""}` : `${m} د`);
export const fmtClock = (ms: number) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return `${h ? `${h}:` : ""}${String(m).padStart(h ? 2 : 1, "0")}:${String(s).padStart(2, "0")}`;
};
export const toHHMM = (m: number | null | undefined) => (m == null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
export const fromHHMM = (v: string) => {
  const [h, m] = v.split(":").map(Number);
  return v && Number.isFinite(h) && Number.isFinite(m) ? h! * 60 + m! : null;
};

export function useRoutineColor() {
  const { areaOf } = useAreas();
  return (r: Pick<FullRoutine, "color" | "areaId">): string => (r.color && AREA_COLORS[r.color] ? AREA_COLORS[r.color]!.hex : r.areaId && areaOf(r.areaId) ? areaColor(areaOf(r.areaId)) : "var(--color-accent)");
}

export function RoutineIcon({ routine, size = "md" }: { routine: Pick<FullRoutine, "icon" | "color" | "areaId">; size?: "sm" | "md" | "lg" }) {
  const color = useRoutineColor()(routine);
  const box = size === "lg" ? "size-12 rounded-2xl" : size === "sm" ? "size-7 rounded-lg" : "size-9 rounded-xl";
  return (
    <span className={cn("grid shrink-0 place-items-center", box)} style={{ background: `color-mix(in oklab, ${color} 16%, transparent)`, color }}>
      <Icon name={routine.icon} className={size === "lg" ? "size-6" : "size-4"} />
    </span>
  );
}

export function StepGlyph({ kind, icon, className }: { kind?: StepKind; icon?: string; className?: string }) {
  return <Icon name={icon || STEP_KIND_ICON[kind ?? "activity"]} className={cn("size-4", className)} />;
}

export function SessionBadge({ status }: { status: SessionStatus | "scheduled" }) {
  const tone = status === "completed" ? "accent" : status === "running" || status === "paused" ? "warn" : "neutral";
  return <Badge tone={tone}>{SESSION_STATUS_LABEL[status]}</Badge>;
}

export function usePeriods() {
  const kernel = useKernel();
  return useLiveQuery(async () => {
    const r = await kernel.runTool<{ seasons: PeriodInfo[]; current: PeriodInfo[] }>("goals_periods", {}).catch(() => ({ seasons: [], current: [] }));
    const seen = new Set<string>();
    return [...r.seasons, ...r.current].filter((p) => !seen.has(p.id) && seen.add(p.id));
  }, [kernel]);
}

/** One schedule editor for routines: the shared recurrence rule, a quota, or on demand. */
export function ScheduleEditor({ value, onChange }: { value: RoutineSchedule; onChange: (s: RoutineSchedule) => void }) {
  const rule = value.kind === "rule" ? value.rule : null;
  const mode = value.kind === "manual" ? "manual" : value.kind === "quota" ? `quota-${value.per}` : rule!.freq === "weekly" ? "weekdays" : rule!.interval > 1 ? "everyN" : "daily";
  const weekdays = [WEEK_START, ...[1, 2, 3, 4, 5, 6].map((i) => (WEEK_START + i) % 7)];
  return (
    <div className="space-y-2">
      <select
        aria-label="التكرار"
        value={mode}
        onChange={(e) => {
          const v = e.target.value;
          onChange(v === "manual" ? { kind: "manual" } : v === "daily" ? { kind: "rule", rule: { ...NO_REPEAT, freq: "daily" } } : v === "weekdays" ? { kind: "rule", rule: { ...NO_REPEAT, freq: "weekly", days: [new Date().getDay()] } } : v === "everyN" ? { kind: "rule", rule: { ...NO_REPEAT, freq: "daily", interval: 2 } } : { kind: "quota", times: 3, per: v === "quota-month" ? "month" : "week" });
        }}
        className="h-11 w-full rounded-xl border border-line bg-panel px-3 text-sm"
      >
        <option value="daily">يومياً</option>
        <option value="weekdays">أيام محددة من الأسبوع</option>
        <option value="everyN">كل عدد من الأيام</option>
        <option value="quota-week">عدد مرات في الأسبوع (أي يوم)</option>
        <option value="quota-month">عدد مرات في الشهر (أي يوم)</option>
        <option value="manual">عند الحاجة فقط (دون موعد)</option>
      </select>
      {mode === "weekdays" && rule && (
        <div className="flex flex-wrap gap-1" role="group" aria-label="أيام الأسبوع">
          {weekdays.map((wd) => {
            const on = rule.days.includes(wd);
            return <button key={wd} type="button" aria-pressed={on} onClick={() => onChange({ kind: "rule", rule: { ...rule, days: on ? rule.days.filter((x) => x !== wd) : [...rule.days, wd] } })} className={cn("rounded-lg px-2.5 py-1 text-xs", on ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>{WEEKDAY_NAMES[wd]}</button>;
          })}
        </div>
      )}
      {mode === "everyN" && rule && <label className="flex items-center gap-2 text-sm">كل <Input type="number" min={2} max={30} value={rule.interval} onChange={(e) => onChange({ kind: "rule", rule: { ...rule, interval: Math.max(2, Number(e.target.value) || 2) } })} className="h-8 w-16" aria-label="كل كم يوماً" /> أيام</label>}
      {value.kind === "quota" && <label className="flex items-center gap-2 text-sm"><Input type="number" min={1} max={value.per === "week" ? 7 : 31} value={value.times} onChange={(e) => onChange({ ...value, times: Math.max(1, Number(e.target.value) || 1) })} className="h-8 w-16" aria-label="عدد المرات" /> مرات في {value.per === "week" ? "الأسبوع" : "الشهر"}</label>}
      {value.kind === "quota" && <p className="text-[11px] text-muted">مرن: لا يُعد أي يوم فائتاً؛ ترى فقط كم جلسة سجلت في الفترة.</p>}
    </div>
  );
}
