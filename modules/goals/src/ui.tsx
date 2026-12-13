import { formatDay } from "@life-os/kernel";
import { useAreas } from "@life-os/kernel/react";
import { Badge, cn, Icon, Progress } from "@life-os/ui";
import type { ReactNode } from "react";
import { daysLeftText, type ProgressResult, type Signals } from "./engine";
import { resolvePeriod } from "./periods";
import { LEVEL_LABEL, PRIORITY_LABEL, STATUSES, type Goal, type GoalStatus, type PeriodRow } from "./types";

/** A labelled group of controls. Not a <label>: a label around several buttons would press the first one. */
export function Group({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("space-y-1.5", className)}>
      <span className="block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted">{hint}</span>}
    </div>
  );
}

export function StatusBadge({ status }: { status: GoalStatus }) {
  const s = STATUSES.find((x) => x.value === status)!;
  return <Badge tone={s.tone}>{status === "done" && <Icon name="check" className="size-3" />}{s.label}</Badge>;
}

/** Progress that says "no data" instead of showing a fake 0%. */
export function GoalProgress({ result, className, big }: { result: ProgressResult; className?: string; big?: boolean }) {
  const v = result.value;
  return (
    <div className={cn("flex items-center gap-3", className)} title={result.explanation}>
      {v === null ? (
        <div className="h-1.5 flex-1 rounded-full border border-dashed border-line" />
      ) : (
        <Progress value={v} className={cn("flex-1", big && "h-2")} />
      )}
      <span className={cn("shrink-0 font-semibold tabular-nums", big ? "text-lg" : "text-xs", v === null && "font-normal text-faint")}>{v === null ? "بلا بيانات" : `${Math.round(v)}%`}</span>
    </div>
  );
}

export function SignalBadges({ s, compact }: { s: Signals; compact?: boolean }) {
  const items: { on: boolean; label: string; tone: "warn" | "danger" | "neutral"; icon: string }[] = [
    { on: s.overdue, label: "متأخر", tone: "danger", icon: "clock" },
    { on: s.blocked, label: "متعثر", tone: "warn", icon: "shield" },
    { on: s.needsReview, label: "يحتاج مراجعة", tone: "warn", icon: "history" },
    { on: s.stale, label: "لم يُحدَّث مؤخراً", tone: "neutral", icon: "hourglass" },
  ];
  const on = items.filter((i) => i.on);
  if (!on.length) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {on.map((i) => (
        <Badge key={i.label} tone={i.tone} title={i.label}>
          <Icon name={i.icon} className="size-3" />
          {!compact && i.label}
        </Badge>
      ))}
    </span>
  );
}

export function AreaTag({ areaId }: { areaId: string | null }) {
  const area = useAreas().areaOf(areaId);
  if (!area) return null;
  return (
    <Badge>
      <Icon name={area.icon} className="size-3" />
      {area.name}
    </Badge>
  );
}

/** "سنوية · سنة 2026 · حتى 31 ديسمبر" */
export function goalMeta(goal: Goal, seasons: PeriodRow[]): string {
  const period = resolvePeriod(goal.periodId, seasons);
  return [LEVEL_LABEL[goal.level], period?.label, goal.dueDate && `حتى ${formatDay(goal.dueDate, { year: true })}`].filter(Boolean).join(" · ");
}

export const priorityTone = (p: Goal["priority"]) => (p === "high" ? "warn" : "neutral");
export function PriorityBadge({ priority }: { priority: Goal["priority"] }) {
  if (priority !== "high") return null;
  return <Badge tone="warn"><Icon name="flag" className="size-3" />{PRIORITY_LABEL[priority]}</Badge>;
}

export { daysLeftText };

/** Section heading inside a card. */
export function SectionTitle({ title, action, hint }: { title: string; action?: ReactNode; hint?: string }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3">
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        {hint && <p className="mt-0.5 text-[11px] text-muted">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

/** Small editable list of strings. */
export function TextList({ label, values, onChange, placeholder }: { label: string; values: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const list = values.length ? values : [""];
  return (
    <Group label={label}>
      <div className="space-y-1.5">
        {list.map((v, i) => (
          <div key={i} className="flex gap-1.5">
            <input
              value={v}
              aria-label={`${label} ${i + 1}`}
              placeholder={placeholder}
              onChange={(e) => onChange(list.map((x, j) => (j === i ? e.target.value : x)))}
              className="h-10 w-full rounded-xl border border-line bg-panel px-3 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/15"
            />
            <button type="button" aria-label="حذف" className="rounded-lg px-2 text-faint hover:text-danger" onClick={() => onChange(list.filter((_, j) => j !== i))}>
              <Icon name="close" className="size-4" />
            </button>
          </div>
        ))}
        <button type="button" className="text-xs text-accent" onClick={() => onChange([...list, ""])}>+ إضافة</button>
      </div>
    </Group>
  );
}
