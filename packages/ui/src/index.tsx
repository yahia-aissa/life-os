/**
 * Life OS design system.
 *
 * RTL rules: never use left/right utilities (ml-, pr-, left-…). Always use
 * logical ones: ms-/me-/ps-/pe-/start-/end-, text-start/text-end.
 * Colors come from CSS variables defined in apps/web/src/styles.css.
 */
import { clsx, type ClassValue } from "clsx";
import {
  ArrowUpRight,
  Bell,
  BookOpen,
  Bot,
  Brain,
  Briefcase,
  CalendarDays,
  ChartColumn,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Ellipsis,
  Flag,
  Flame,
  GraduationCap,
  Heart,
  Home,
  Inbox,
  Layers,
  Lightbulb,
  Link2,
  MessageCircle,
  Moon,
  NotebookPen,
  Pencil,
  Plus,
  Quote,
  Repeat,
  Search,
  Send,
  Settings,
  Sparkles,
  Sprout,
  Star,
  Sun,
  Target,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  Wallet,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import {
  forwardRef,
  useEffect,
  useState,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const icons: Record<string, LucideIcon> = {
  "home": Home,
  "tasks": CheckSquare,
  "calendar": CalendarDays,
  "notebook": NotebookPen,
  "habits": Repeat,
  "goals": Target,
  "inbox": Inbox,
  "sparkles": Sparkles,
  "settings": Settings,
  "flag": Flag,
  "plus": Plus,
  "check": Check,
  "trash": Trash2,
  "download": Download,
  "upload": Upload,
  "book": BookOpen,
  "chart": ChartColumn,
  "chat": MessageCircle,
  "flame": Flame,
  "search": Search,
  "link": Link2,
  "clock": Clock,
  "sun": Sun,
  "moon": Moon,
  "zap": Zap,
  "chevron-start": ChevronRight,
  "chevron-end": ChevronLeft,
  "brain": Brain,
  "idea": Lightbulb,
  "heart": Heart,
  "wallet": Wallet,
  "users": Users,
  "work": Briefcase,
  "growth": Sprout,
  "send": Send,
  "bot": Bot,
  "quote": Quote,
  "learning": GraduationCap,
  "more": Ellipsis,
  "arrow-out": ArrowUpRight,
  "trend": TrendingUp,
  "edit": Pencil,
  "close": X,
  "star": Star,
  "layers": Layers,
  "bell": Bell,
};

export function Icon({ name, className }: { name: string; className?: string }) {
  const Cmp = icons[name] ?? Sparkles;
  return <Cmp className={cn("size-5 shrink-0", className)} strokeWidth={1.75} aria-hidden />;
}

type ButtonVariant = "primary" | "ghost" | "subtle" | "danger";

export const Button = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: "sm" | "md" | "icon" }
>(function Button({ className, variant = "primary", size = "md", ...props }, ref) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-colors",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
        size === "md" && "h-10 px-4 text-sm",
        size === "sm" && "h-8 px-3 text-xs",
        size === "icon" && "size-9",
        variant === "primary" && "bg-accent text-on-accent hover:bg-accent-strong",
        variant === "ghost" && "text-muted hover:bg-surface-2 hover:text-ink",
        variant === "subtle" && "bg-surface-2 text-ink hover:bg-line",
        variant === "danger" && "text-danger hover:bg-danger/10",
        className,
      )}
      {...props}
    />
  );
});

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return (
      <input
        ref={ref}
        className={cn(
          "h-11 w-full rounded-xl border border-line bg-surface px-4 text-sm text-ink",
          "placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15",
          className,
        )}
        {...props}
      />
    );
  },
);

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("rounded-2xl border border-line bg-surface p-5 shadow-[0_1px_2px_rgb(0_0_0/0.04)]", className)}
      {...props}
    />
  );
}

export function CardHeader({ title, action, icon }: { title: string; action?: ReactNode; icon?: string }) {
  return (
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-ink">
        {icon && <Icon name={icon} className="size-4 text-accent" />}
        {title}
      </h2>
      {action}
    </div>
  );
}

export function Badge({ className, tone = "neutral", ...props }: HTMLAttributes<HTMLSpanElement> & { tone?: "neutral" | "accent" | "danger" | "warn" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium",
        tone === "neutral" && "bg-surface-2 text-muted",
        tone === "accent" && "bg-accent/10 text-accent",
        tone === "danger" && "bg-danger/10 text-danger",
        tone === "warn" && "bg-warn/15 text-warn",
        className,
      )}
      {...props}
    />
  );
}

export function Checkbox({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-md border-[1.5px] transition-colors",
        checked ? "border-accent bg-accent text-on-accent" : "border-faint hover:border-accent",
      )}
    >
      {checked && <Check className="size-3.5" strokeWidth={3} />}
    </button>
  );
}

export function EmptyState({ icon, title, hint }: { icon: string; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <div className="grid size-12 place-items-center rounded-2xl bg-accent/10 text-accent">
        <Icon name={icon} />
      </div>
      <p className="text-sm font-medium text-ink">{title}</p>
      {hint && <p className="max-w-xs text-xs leading-relaxed text-muted">{hint}</p>}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="inline-flex gap-1 rounded-xl bg-surface-2 p-1" role="tablist">
      {items.map((item) => (
        <button
          key={item.value}
          role="tab"
          aria-selected={value === item.value}
          onClick={() => onChange(item.value)}
          className={cn(
            "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
            value === item.value ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink",
          )}
        >
          {item.label}
          {item.count !== undefined && item.count > 0 && (
            <span className="text-[10px] text-faint">{item.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

export function Progress({ value, className, tone = "accent" }: { value: number; className?: string; tone?: "accent" | "warn" }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full bg-surface-2", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all duration-500", tone === "accent" ? "bg-accent" : "bg-warn")} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Ring({ value, size = 40, stroke = 4, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--surface-2)" strokeWidth={stroke} />
        {v > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--accent)" strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className="transition-all duration-500" />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-[10px] font-semibold">{children}</div>
    </div>
  );
}

export function Stat({ label, value, delta, icon }: { label: string; value: ReactNode; delta?: ReactNode; icon: string }) {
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

export function IconBubble({ icon, className, muted }: { icon: string; className?: string; muted?: boolean }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", muted ? "bg-surface-2 text-muted" : "bg-accent/10 text-accent", className)}>
      <Icon name={icon} className="size-[18px]" />
    </span>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted">{hint}</span>}
    </label>
  );
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      className={cn(
        "min-h-20 w-full resize-y rounded-xl border border-line bg-surface px-4 py-3 text-sm leading-7 text-ink",
        "placeholder:text-faint focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15",
        className,
      )}
      {...props}
    />
  );
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, ...props }, ref) {
  return (
    <select
      ref={ref}
      className={cn("h-11 w-full rounded-xl border border-line bg-surface px-3 text-sm text-ink focus:border-accent focus:outline-none focus:ring-4 focus:ring-accent/15", className)}
      {...props}
    />
  );
});

/** Pick-one row of chips. */
export function ChoiceChips<T extends string | number>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode }[]; className?: string }) {
  return (
    <div className={cn("flex flex-wrap gap-1.5", className)} role="radiogroup">
      {items.map((item) => (
        <button
          key={String(item.value)}
          type="button"
          role="radio"
          aria-checked={value === item.value}
          onClick={() => onChange(item.value)}
          className={cn(
            "rounded-xl border px-3 py-1.5 text-xs transition-colors",
            value === item.value ? "border-accent bg-accent text-on-accent" : "border-line bg-surface text-muted hover:text-ink",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}

/** Modal dialog (no browser dialogs). Closes on Escape and backdrop click. */
export function Dialog({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/30 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cn("max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-surface p-6 shadow-xl sm:rounded-3xl", wide ? "sm:max-w-2xl" : "sm:max-w-md")}>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold">{title}</h2>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="إغلاق"><Icon name="close" className="size-4" /></Button>
        </div>
        <div className="space-y-4">{children}</div>
        {footer && <div className="mt-6 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

/** Signed number that renders correctly inside RTL text (e.g. "+7" / "−16"). */
export function Signed({ value, suffix = "", digits = 0 }: { value: number; suffix?: string; digits?: number }) {
  const f = 10 ** digits;
  const n = Math.round(value * f) / f;
  return <bdi dir="ltr">{n > 0 ? "+" : n < 0 ? "−" : ""}{Math.abs(n).toFixed(digits)}{suffix}</bdi>;
}

export interface PickableItem {
  type: string;
  id: string;
  title: string;
  subtitle?: string;
  icon: string;
}

/** Search-and-pick dialog for linking items across modules. `search` is injected (the UI package knows no kernel). */
export function EntityPicker<T extends PickableItem>({ onClose, onPick, search, exclude, title = "ربط بعنصر" }: { onClose: () => void; onPick: (item: T) => void; search: (q: string) => Promise<T[]>; exclude?: string; title?: string }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<T[]>([]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => void search(q).then((r) => alive && setResults(r)), 120);
    return () => { alive = false; clearTimeout(t); };
  }, [q, search]);
  return (
    <Dialog open onClose={onClose} title={title}>
      <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث عن مهمة، عادة، ملاحظة، هدف…" />
      <ul className="max-h-80 space-y-1 overflow-y-auto">
        {results.filter((r) => r.id !== exclude).map((r) => (
          <li key={`${r.type}-${r.id}`}>
            <button type="button" onClick={() => { onPick(r); onClose(); }} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start hover:bg-surface-2">
              <Icon name={r.icon} className="size-4 text-muted" />
              <span className="flex-1 truncate text-sm">{r.title}</span>
              {r.subtitle && <span className="truncate text-[11px] text-faint">{r.subtitle}</span>}
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="py-6 text-center text-sm text-muted">لا نتائج</li>}
      </ul>
    </Dialog>
  );
}

/* ---------------------------------------------------------------------------
 * Charts — single-series, accent-coloured, RTL-aware (time flows right → left:
 * the first point is on the right, the newest on the left).
 * Every mark has a hover tooltip; values are also available as text.
 * ------------------------------------------------------------------------- */
export interface ChartPoint {
  label: string;
  value: number | null;
  /** formatted value for tooltips/labels */
  display?: string;
}

export function BarChart({ data, height = 160, ariaLabel }: { data: ChartPoint[]; height?: number; ariaLabel: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value ?? 0));
  const last = data.length - 1;
  return (
    <div role="img" aria-label={ariaLabel}>
      <div className="relative flex items-end gap-1.5 border-b border-line" style={{ height }}>
        {data.map((d, i) => (
          <div key={d.label + i} className="relative flex h-full flex-1 flex-col items-center justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            {(hover === i || (hover === null && i === last)) && d.value !== null && (
              <span className="absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-md bg-ink px-1.5 py-0.5 text-[10px] font-semibold text-canvas">{d.display ?? d.value}</span>
            )}
            <div
              className={cn("w-full max-w-10 rounded-t-[4px] transition-colors", i === last || hover === i ? "bg-accent" : "bg-accent/45")}
              style={{ height: `${((d.value ?? 0) / max) * 88}%`, minHeight: d.value ? 2 : 0 }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex gap-1.5">
        {data.map((d, i) => (
          <span key={d.label + i} className="flex-1 truncate text-center text-[10px] text-faint">{i === 0 || i === last || data.length <= 8 ? d.label : ""}</span>
        ))}
      </div>
    </div>
  );
}

export function LineChart({ data, height = 160, ariaLabel, min, max }: { data: ChartPoint[]; height?: number; ariaLabel: string; min?: number; max?: number }) {
  const [hover, setHover] = useState<number | null>(null);
  const w = 600;
  const values = data.map((d) => d.value).filter((v): v is number => v !== null);
  const lo = min ?? Math.min(...values, 0);
  const hi = max ?? Math.max(...values, 1);
  const pad = 10;
  const x = (i: number) => w - pad - (i / Math.max(1, data.length - 1)) * (w - pad * 2);
  const y = (v: number) => height - 8 - ((v - lo) / Math.max(1e-9, hi - lo)) * (height - 24);
  const segments: string[] = [];
  let cur = "";
  data.forEach((d, i) => {
    if (d.value === null) { if (cur) segments.push(cur); cur = ""; return; }
    cur += `${cur ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)} `;
  });
  if (cur) segments.push(cur);
  const focus = hover ?? data.map((d) => d.value !== null).lastIndexOf(true);
  const fp = data[focus];
  return (
    <div role="img" aria-label={ariaLabel}>
      <svg viewBox={`0 0 ${w} ${height}`} className="w-full overflow-visible" style={{ height }} onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const rect = (e.currentTarget as SVGSVGElement).getBoundingClientRect();
          const px = ((e.clientX - rect.left) / rect.width) * w;
          const i = Math.round(((w - pad - px) / (w - pad * 2)) * (data.length - 1));
          setHover(Math.max(0, Math.min(data.length - 1, i)));
        }}>
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <line x1={0} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" />
            <text x={w} y={y(v) - 4} textAnchor="end" fontSize={11} fill="var(--faint)">{Math.round(v)}</text>
          </g>
        ))}
        {segments.map((d) => <path key={d} d={d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {fp && fp.value !== null && (
          <g>
            <line x1={x(focus)} x2={x(focus)} y1={0} y2={height} stroke="var(--line)" strokeDasharray="3 3" />
            <circle cx={x(focus)} cy={y(fp.value)} r={5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} />
            <text x={x(focus) + (focus === 0 ? -8 : 8)} y={y(fp.value) - 10} textAnchor={focus === 0 ? "end" : "start"} fontSize={12} fontWeight={600} fill="var(--ink)">{fp.display ?? fp.value}</text>
          </g>
        )}
      </svg>
      <div className="mt-1.5 flex justify-between text-[10px] text-faint">
        <span>{data[0]?.label}</span>
        {fp && hover !== null && <span className="text-muted">{fp.label}</span>}
        <span>{data.at(-1)?.label}</span>
      </div>
    </div>
  );
}
