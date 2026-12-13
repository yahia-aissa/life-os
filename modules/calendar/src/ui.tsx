import { areaColor, type LifeArea } from "@life-os/kernel";
import { useAreas } from "@life-os/kernel/react";
import { cn } from "@life-os/ui";
import type { CSSProperties, ReactNode } from "react";
import { CATEGORIES, type Category, type Flex, type Occurrence } from "./types";

/**
 * Colors: the life area's color when the activity has one (the same color
 * everywhere in the app); otherwise the accent, tinted by kind. Fixed
 * commitments are solid, flexible ones tinted with a dashed edge, open time is
 * an outline only.
 */
export function useTone() {
  const { areaOf } = useAreas({ includeArchived: true });
  return (areaId: string | null | undefined): string => {
    const a: LifeArea | undefined = areaOf(areaId ?? null);
    return a ? areaColor(a) : "var(--color-accent)";
  };
}

export function blockStyle(color: string, flex: Flex, status: Occurrence["status"]): { className: string; style: CSSProperties } {
  const faded = status === "skipped" || status === "moved";
  if (flex === "fixed") {
    return {
      className: cn("text-white", faded && "opacity-45 line-through"),
      style: { background: `color-mix(in oklab, ${color} 78%, black)`, borderColor: color },
    };
  }
  if (flex === "open") {
    return {
      className: cn("border border-dashed text-muted", faded && "opacity-45"),
      style: { borderColor: `color-mix(in oklab, ${color} 55%, transparent)`, background: `repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in oklab, ${color} 10%, transparent) 6px 12px)` },
    };
  }
  return {
    className: cn("border border-dashed text-ink", faded && "opacity-45 line-through"),
    style: { background: `color-mix(in oklab, ${color} 22%, var(--color-surface))`, borderColor: `color-mix(in oklab, ${color} 70%, transparent)` },
  };
}

export const categoryIcon = (c: Category) => CATEGORIES.find((x) => x.value === c)?.icon ?? "calendar";

/** A labelled group of controls (not a <label>: that would press its first button). */
export function Group({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("space-y-1.5", className)}>
      <span className="block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted">{hint}</span>}
    </div>
  );
}

export const dayFmt = (day: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { timeZone: "UTC", ...opts }).format(new Date(`${day}T12:00:00Z`));
