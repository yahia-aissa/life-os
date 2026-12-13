import { addDays, AREA_COLORS, areaColor, formatDay, localDate, WEEKDAY_SHORT } from "@life-os/kernel";
import { useAreas } from "@life-os/kernel/react";
import { Badge, Button, cn, Icon, Input } from "@life-os/ui";
import { useState, type CSSProperties, type ReactNode } from "react";
import { criterionLabel, dayInfo, heat, quotaState, type DayState, type LogIndex } from "./engine";
import { useHabitsService } from "./hooks";
import type { Habit } from "./types";

/** A habit's color: its own, else its life area's, else the accent. */
export function useHabitColor() {
  const { areaOf } = useAreas({ includeArchived: true });
  return (h: Pick<Habit, "color" | "areaId">): string => (h.color && AREA_COLORS[h.color] ? AREA_COLORS[h.color]!.hex : h.areaId && areaOf(h.areaId) ? areaColor(areaOf(h.areaId)) : "var(--color-accent)");
}

export function HabitIcon({ habit, size = "md", muted }: { habit: Habit; size?: "sm" | "md" | "lg"; muted?: boolean }) {
  const color = useHabitColor()(habit);
  const s = size === "lg" ? "size-12 rounded-2xl" : size === "sm" ? "size-8 rounded-xl" : "size-9 rounded-xl";
  return (
    <span className={cn("grid shrink-0 place-items-center", s)} style={{ background: `color-mix(in oklab, ${color} ${muted ? 10 : 20}%, transparent)`, color } as CSSProperties}>
      <Icon name={habit.icon} className={size === "lg" ? "size-6" : "size-[18px]"} />
    </span>
  );
}

export const STATE_LABEL: Record<DayState, string> = {
  done: "مكتملة", partial: "جزئية", skipped: "تخطيتها", postponed: "مؤجلة", missed: "فائتة", rest: "راحة",
  pending: "لم تُسجل بعد", unrecorded: "بلا تسجيل", optional: "مرنة", off: "ليست يومها", paused: "متوقفة", inactive: "غير نشطة",
};

export function StateDot({ state }: { state: DayState }) {
  const cls: Partial<Record<DayState, string>> = {
    done: "bg-accent", partial: "bg-accent/50", missed: "bg-danger/70", skipped: "bg-warn/60", rest: "border border-line bg-surface-2", postponed: "border border-dashed border-faint",
    unrecorded: "border border-dashed border-faint/70", pending: "border border-line", optional: "border border-line", off: "bg-transparent", paused: "bg-line/40", inactive: "bg-transparent",
  };
  return <span className={cn("inline-block size-3 rounded-[4px]", cls[state])} title={STATE_LABEL[state]} aria-label={STATE_LABEL[state]} />;
}

/**
 * The quick record control: one tap for binary habits, +/− and a value for
 * quantities, minutes for durations. Every place uses this one control and
 * the one service call, so a day never gets two records.
 */
export function LogControl({ habit, idx, date, compact }: { habit: Habit; idx: LogIndex; date: string; compact?: boolean }) {
  const service = useHabitsService();
  const info = dayInfo(habit, idx, date, localDate());
  const color = useHabitColor()(habit);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState("");
  if (info.state === "inactive") return <span className="text-[11px] text-faint">غير نشطة</span>;
  if (habit.measure === "binary") {
    const done = info.state === "done";
    return (
      <button
        type="button"
        onClick={() => service.toggle(habit.id, date)}
        aria-pressed={done}
        aria-label={`${done ? "إلغاء تسجيل" : "تسجيل"} ${habit.name}`}
        className={cn("grid shrink-0 place-items-center rounded-xl border-2 transition-all active:scale-95", compact ? "size-8" : "size-10", done ? "border-transparent text-white" : "border-line text-faint hover:border-[color:var(--c)] hover:text-[color:var(--c)]")}
        style={{ "--c": color, background: done ? color : undefined } as CSSProperties}
      >
        <Icon name="check" className={compact ? "size-4" : "size-5"} />
      </button>
    );
  }
  const step = habit.measure === "duration" ? 5 : 1;
  const done = info.state === "done";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <Button variant="ghost" size="icon" className="size-7" aria-label={`إنقاص ${habit.name}`} disabled={info.value <= 0} onClick={() => service.addValue(habit.id, date, -step)}>−</Button>
      {editing ? (
        <form onSubmit={(e) => { e.preventDefault(); const n = Number(text); if (Number.isFinite(n) && n >= 0) void service.setValue(habit.id, date, n); setEditing(false); }}>
          <Input autoFocus type="number" min={0} value={text} onChange={(e) => setText(e.target.value)} onBlur={() => setEditing(false)} aria-label={`قيمة ${habit.name}`} className="h-8 w-16 px-1 text-center" />
        </form>
      ) : (
        <button type="button" onClick={() => { setText(String(info.value || "")); setEditing(true); }} className={cn("min-w-14 rounded-lg px-1.5 py-1 text-center text-xs tabular-nums", done ? "font-semibold" : "text-muted")} style={done ? { color } : undefined} aria-label={`${habit.name}: ${info.value} من ${info.target}`}>
          {info.value}/{criterionLabel(habit, info.target)}
        </button>
      )}
      <Button variant="ghost" size="icon" className="size-7 text-white" style={{ background: color }} aria-label={`زيادة ${habit.name}`} onClick={() => service.addValue(habit.id, date, step)}>+</Button>
    </span>
  );
}

/** "1 من 3 هذا الأسبوع · بقي 4 أيام" for flexible habits. */
export function QuotaLine({ habit, idx, date }: { habit: Habit; idx: LogIndex; date: string }) {
  const q = quotaState(habit, idx, date, localDate());
  if (!q) return null;
  return (
    <span className={cn("text-[11px]", q.met ? "text-accent" : q.possible ? "text-muted" : "text-warn")}>
      {q.done} من {q.times} {habit.schedule.kind === "quota" && habit.schedule.per === "month" ? "هذا الشهر" : "هذا الأسبوع"}
      {!q.met && !q.ended && ` · ${q.daysLeft} أيام متبقية`}
    </span>
  );
}

/** Year heatmap: weeks as columns, newest at the end (RTL: at the start side). */
export function Heatmap({ habit, idx, days = 182 }: { habit: Habit; idx: LogIndex; days?: number }) {
  const today = localDate();
  const color = useHabitColor()(habit);
  const from = addDays(today, -days + 1);
  // align to the weekday so rows are weekdays
  const start = addDays(from, -new Date(`${from}T12:00:00`).getDay());
  const cells = heat(habit, idx, start, today, today);
  const weeks: typeof cells[] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const bg = (l: 0 | 1 | 2 | 3 | null) => (l === null ? "transparent" : l === 0 ? "var(--color-line)" : `color-mix(in oklab, ${color} ${[0, 35, 65, 100][l]}%, var(--color-surface))`);
  return (
    <div className="overflow-x-auto" role="img" aria-label={`خريطة ممارسة ${habit.name} لآخر ${Math.round(days / 7)} أسبوعاً`}>
      <div className="flex gap-[3px]">
        <div className="me-1 flex flex-col gap-[3px] text-[8px] text-faint">
          {WEEKDAY_SHORT.map((w, i) => <span key={i} className="h-[11px] leading-[11px]">{i % 2 ? "" : w}</span>)}
        </div>
        {weeks.map((w) => (
          <div key={w[0]!.date} className="flex flex-col gap-[3px]">
            {w.map((c) => (
              <span key={c.date} title={`${formatDay(c.date)}: ${STATE_LABEL[c.state]}`} className={cn("size-[11px] rounded-[3px]", (c.state === "unrecorded") && "outline-dashed outline-1 outline-faint/50")} style={{ background: c.date > today ? "transparent" : bg(c.level) }} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function Group({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("space-y-1.5", className)}>
      <span className="block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted">{hint}</span>}
    </div>
  );
}

export function StatusBadge({ habit }: { habit: Habit }) {
  if (habit.status === "active") return null;
  return <Badge tone={habit.status === "paused" ? "warn" : "neutral"}>{{ planned: "مخطط لها", paused: "متوقفة مؤقتاً", archived: "مؤرشفة", stopped: "متوقفة نهائياً", active: "" }[habit.status]}</Badge>;
}

export const dayLabel = (date: string, today: string) => (date === today ? "اليوم" : date === addDays(today, -1) ? "أمس" : formatDay(date, { weekday: true }));
