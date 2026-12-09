import { cn, Icon } from "@life-os/ui";
import type { ReactNode } from "react";

export const NAV = [
  { id: "today", label: "اليوم", icon: "home" },
  { id: "tasks", label: "المهام", icon: "tasks" },
  { id: "calendar", label: "التقويم", icon: "calendar" },
  { id: "habits", label: "العادات", icon: "habits" },
  { id: "goals", label: "الأهداف", icon: "goals" },
  { id: "notes", label: "الملاحظات", icon: "notebook" },
  { id: "journal", label: "اليوميات", icon: "edit" },
  { id: "learning", label: "التعلم", icon: "learning" },
  { id: "reviews", label: "المراجعات", icon: "layers" },
  { id: "analytics", label: "التحليلات", icon: "chart" },
  { id: "assistant", label: "المساعد", icon: "sparkles" },
];

export function Frame({ active, children, wide }: { active: string; children: ReactNode; wide?: boolean }) {
  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-e border-line bg-surface/60 px-3 py-6 md:flex">
        <div className="mb-7 flex items-center gap-3 px-2">
          <div className="grid size-9 place-items-center rounded-xl bg-accent text-on-accent">
            <Icon name="sparkles" className="size-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">نظام حياتي</p>
            <p className="text-[11px] text-muted">Life OS</p>
          </div>
        </div>
        <div className="mb-4 flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs text-faint">
          <Icon name="search" className="size-4" />
          <span className="flex-1">بحث أو أمر…</span>
          <kbd className="rounded bg-surface-2 px-1.5 text-[10px]">Ctrl K</kbd>
        </div>
        <nav className="flex flex-col gap-0.5">
          {NAV.map((n) => (
            <span
              key={n.id}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted",
                n.id === active && "bg-accent/10 font-semibold text-accent",
              )}
            >
              <Icon name={n.icon} />
              {n.label}
            </span>
          ))}
        </nav>
        <span className="mt-auto flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted">
          <Icon name="settings" />
          الإعدادات
        </span>
      </aside>
      <main className={cn("min-w-0 flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-10 md:pt-8", !wide && "")}>{children}</main>
      <nav className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-surface/90 px-2 pb-3 pt-2 backdrop-blur md:hidden">
        {[NAV[0]!, NAV[1]!, NAV[3]!, NAV[6]!, NAV[10]!].map((n) => (
          <span key={n.id} className={cn("flex flex-col items-center gap-1 px-2 text-[11px] text-muted", n.id === active && "font-semibold text-accent")}>
            <Icon name={n.icon} />
            {n.label}
          </span>
        ))}
      </nav>
    </div>
  );
}

export function Progress({ value, className, tone = "accent" }: { value: number; className?: string; tone?: "accent" | "warn" }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-surface-2", className)}>
      <div className={cn("h-full rounded-full", tone === "accent" ? "bg-accent" : "bg-warn")} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
}

export function Ring({ value, size = 40, stroke = 4, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - value / 100)}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-[10px] font-semibold">{children}</div>
    </div>
  );
}

export function Stat({ label, value, delta, icon }: { label: string; value: string; delta?: string; icon: string }) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center gap-2 text-xs text-muted">
        <Icon name={icon} className="size-4" />
        {label}
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight">{value}</p>
      {delta && <p className="mt-0.5 text-[11px] text-muted">{delta}</p>}
    </div>
  );
}

export function IconBubble({ icon, className }: { icon: string; className?: string }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent", className)}>
      <Icon name={icon} className="size-[18px]" />
    </span>
  );
}

export const WEEK = [
  { d: "السبت", n: 5, pct: 100 },
  { d: "الأحد", n: 6, pct: 86 },
  { d: "الإثنين", n: 7, pct: 71 },
  { d: "الثلاثاء", n: 8, pct: 100 },
  { d: "الأربعاء", n: 9, pct: 57, today: true },
  { d: "الخميس", n: 10, pct: 0 },
  { d: "الجمعة", n: 11, pct: 0 },
];

/** Deterministic pseudo-random for stable mock data */
export function seeded(i: number) {
  const x = Math.sin(i * 9301 + 49297) * 233280;
  return x - Math.floor(x);
}
