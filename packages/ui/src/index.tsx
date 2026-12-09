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
import { forwardRef, type ButtonHTMLAttributes, type HTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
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
