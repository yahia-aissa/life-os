import { AREA_PRIORITY_LABEL, areaColor, formatDay, type AreaItem, type LifeArea } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { Badge, cn, Icon, Progress } from "@life-os/ui";
import type { CSSProperties, ReactNode } from "react";

/** Sets `--area` to the area's color for the subtree (used with color-mix in inline styles). */
export const areaStyle = (area: Pick<LifeArea, "color"> | undefined): CSSProperties => ({ "--area": areaColor(area) }) as CSSProperties;
export const tint = (pct: number) => `color-mix(in srgb, var(--area) ${pct}%, transparent)`;

export function AreaIcon({ area, size = "md" }: { area: LifeArea; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-xl", size === "sm" ? "size-7" : size === "lg" ? "size-12 rounded-2xl" : "size-10")}
      style={{ ...areaStyle(area), background: tint(16), color: "var(--area)", boxShadow: `inset 0 0 0 1px ${tint(22)}` }}
    >
      <Icon name={area.icon} className={size === "sm" ? "size-3.5" : size === "lg" ? "size-6" : "size-5"} />
    </span>
  );
}

/** Satisfaction 1–10 as a short meter; "not rated" when there is no rating. */
export function Satisfaction({ score, date, compact }: { score: number | null; date?: string; compact?: boolean }) {
  if (score === null) return <span className="text-xs text-faint">لم تقيّمه بعد</span>;
  return (
    <span className="flex items-center gap-2" title={date ? `آخر تقييم: ${formatDay(date, { year: true })}` : undefined}>
      <span className="flex gap-0.5" aria-hidden>
        {Array.from({ length: 10 }, (_, i) => (
          <span key={i} className={cn("h-2 rounded-full", compact ? "w-1" : "w-1.5")} style={{ background: i < score ? "var(--area)" : "var(--track)" }} />
        ))}
      </span>
      <span className="text-xs font-semibold">{score}<span className="text-faint">/10</span></span>
    </span>
  );
}

export function PriorityBadge({ area }: { area: LifeArea }) {
  if (area.priority === "medium") return null;
  return <Badge tone={area.priority === "high" ? "warn" : "neutral"}>{AREA_PRIORITY_LABEL[area.priority]}</Badge>;
}

export function Importance({ value }: { value: number }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`الأهمية ${value} من 5`} title={`الأهمية ${value} من 5`}>
      {Array.from({ length: 5 }, (_, i) => <Icon key={i} name="star" className={cn("size-3", i < value ? "fill-current text-[color:var(--area)]" : "text-faint/50")} />)}
    </span>
  );
}

const VIA: Record<AreaItem["via"], string> = { direct: "", link: "مربوط يدوياً", inherited: "ضمن مشروع أو هدف" };

export function ItemRow({ item, area, onUnlink }: { item: AreaItem; area?: LifeArea; onUnlink?: () => void }) {
  return (
    <li className="group flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
      <Icon name={item.icon} className={cn("size-4", item.done ? "text-faint" : "text-muted")} />
      <AppLink to={item.path} className="min-w-0 flex-1">
        <span className={cn("block truncate text-sm", item.done && "text-muted line-through")}>{item.title}</span>
        <span className="block truncate text-[11px] text-faint">
          {[item.subtitle, item.date && `الموعد ${formatDay(item.date)}`, VIA[item.via], area && `في «${area.name}»`].filter(Boolean).join(" · ")}
        </span>
      </AppLink>
      {typeof item.progress === "number" && (
        <span className="flex w-24 items-center gap-2">
          <Progress value={item.progress} className="flex-1" />
          <span className="text-[11px] font-medium">{item.progress}%</span>
        </span>
      )}
      {item.done && <Badge>منجز</Badge>}
      {onUnlink && (
        <button type="button" onClick={onUnlink} className="rounded-lg px-2 py-1 text-[11px] text-faint opacity-100 hover:bg-line hover:text-ink sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100">
          إلغاء الربط
        </button>
      )}
    </li>
  );
}

export function MiniStat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: ReactNode; icon: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2 text-xs text-muted"><Icon name={icon} className="size-4" />{label}</div>
      <p className="mt-2 font-display text-2xl font-semibold leading-none">{value}</p>
      {hint && <p className="mt-2 text-[11px] text-muted">{hint}</p>}
    </div>
  );
}
