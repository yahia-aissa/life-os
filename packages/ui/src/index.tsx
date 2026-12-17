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
  History,
  Hourglass,
  ImageIcon,
  Maximize2,
  Mountain,
  ShieldCheck,
  Telescope,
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
  Cloud,
  Share,
  Mic,
  Square,
  Volume2,
  VolumeOff,
  Palette,
  User,
  ArrowUp,
  ArrowDown,
  Eye,
  EyeOff,
  Compass,
  LayoutGrid,
  List,
  Archive,
  GripVertical,
  RotateCcw,
  Gauge,
  Pin,
  PinOff,
  PanelRightClose,
  PanelRightOpen,
  ChevronDown,
  Menu,
  ChevronUp,
  Copy,
  Crosshair,
  Pause,
  Play,
  SkipForward,
  Undo2,
  Wind,
  Music,
  Waves,
  Drum,
  FileText,
  AudioLines,
  Landmark,
  CreditCard,
  PiggyBank,
  HandCoins,
  ArrowLeftRight,
  ArrowDownLeft,
  Receipt,
  Tags,
  TriangleAlert,
  Cake,
  Gift,
  MapPin,
  Phone,
  Mail,
  Handshake,
  CalendarHeart,
  Newspaper,
  Rss,
  ExternalLink,
} from "lucide-react";
import {
  forwardRef,
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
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
  "cloud": Cloud,
  "share": Share,
  "mic": Mic,
  "stop": Square,
  "volume": Volume2,
  "volume-off": VolumeOff,
  "palette": Palette,
  "user": User,
  "arrow-up": ArrowUp,
  "arrow-down": ArrowDown,
  "eye": Eye,
  "eye-off": EyeOff,
  "compass": Compass,
  "grid": LayoutGrid,
  "list": List,
  "archive": Archive,
  "grip": GripVertical,
  "restore": RotateCcw,
  "gauge": Gauge,
  "image": ImageIcon,
  "history": History,
  "hourglass": Hourglass,
  "maximize": Maximize2,
  "mountain": Mountain,
  "shield": ShieldCheck,
  "sprout": Sprout,
  "telescope": Telescope,
  "pin": Pin,
  "pin-off": PinOff,
  "sidebar-collapse": PanelRightClose,
  "sidebar-expand": PanelRightOpen,
  "chevron-down": ChevronDown,
  "chevron-up": ChevronUp,
  copy: Copy,
  target: Crosshair,
  play: Play,
  pause: Pause,
  skip: SkipForward,
  undo: Undo2,
  "menu": Menu,
  wind: Wind,
  music: Music,
  waves: Waves,
  drum: Drum,
  file: FileText,
  audio: AudioLines,
  landmark: Landmark,
  card: CreditCard,
  piggy: PiggyBank,
  "hand-coins": HandCoins,
  transfer: ArrowLeftRight,
  income: ArrowDownLeft,
  expense: ArrowUpRight,
  receipt: Receipt,
  tags: Tags,
  alert: TriangleAlert,
  cake: Cake,
  gift: Gift,
  "map-pin": MapPin,
  phone: Phone,
  mail: Mail,
  handshake: Handshake,
  occasion: CalendarHeart,
  news: Newspaper,
  rss: Rss,
  external: ExternalLink,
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
        "inline-flex items-center justify-center gap-2 rounded-xl font-medium transition-[background,color,filter,box-shadow]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50",
        size === "md" && "h-10 px-4 text-sm",
        size === "sm" && "h-8 px-3 text-xs",
        size === "icon" && "size-9",
        variant === "primary" && "bg-[image:var(--grad-accent)] font-semibold text-on-grad shadow-[0_10px_28px_-12px_rgb(238_131_80/0.8)] hover:brightness-110",
        variant === "ghost" && "text-muted hover:bg-surface-2 hover:text-ink",
        variant === "subtle" && "border border-line bg-surface-2 text-ink hover:bg-line",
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
          "h-11 w-full rounded-xl border border-line bg-field px-4 text-sm text-ink",
          "placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/15",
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
      className={cn(
        "rounded-3xl border border-line bg-[image:var(--card)] p-5 shadow-[var(--card-shadow)]",
        className,
      )}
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
        tone === "accent" && "bg-accent/15 text-accent",
        tone === "danger" && "bg-danger/15 text-danger",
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
        checked ? "border-transparent bg-[image:var(--grad-accent)] text-on-grad" : "border-faint hover:border-accent",
      )}
    >
      {checked && <Check className="size-3.5" strokeWidth={3} />}
    </button>
  );
}

/** On/off toggle. */
export function Switch({ checked, onChange, label, className }: { checked: boolean; onChange: (v: boolean) => void; label: string; className?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
        checked ? "bg-[image:var(--grad-accent)]" : "bg-track",
        className,
      )}
    >
      <span className={cn("absolute size-5 rounded-full bg-white shadow transition-[inset-inline-start]", checked ? "start-[18px]" : "start-0.5")} />
    </button>
  );
}

/**
 * A quiet Islamic geometric pattern (eight-pointed stars, khatam) drawn in the
 * current color at low opacity — for headers and reading surfaces. Decorative only.
 */
export function GeometricPattern({ className, opacity = 0.07 }: { className?: string; opacity?: number }) {
  const id = useId();
  return (
    <svg aria-hidden className={cn("pointer-events-none absolute inset-0 size-full", className)} style={{ opacity }}>
      <defs>
        <pattern id={id} width="56" height="56" patternUnits="userSpaceOnUse">
          <g fill="none" stroke="currentColor" strokeWidth="1">
            <rect x="14" y="14" width="28" height="28" />
            <rect x="14" y="14" width="28" height="28" transform="rotate(45 28 28)" />
            <circle cx="28" cy="28" r="6" />
            <path d="M0 0 L8 8 M56 0 L48 8 M0 56 L8 48 M56 56 L48 48" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** A checkbox with its label visible beside it (the whole row toggles). */
export function CheckboxField({ checked, onChange, label, className }: { checked: boolean; onChange: (v: boolean) => void; label: string; className?: string }) {
  return (
    <div className={cn("flex items-start gap-2.5", className)}>
      <span className="pt-0.5"><Checkbox checked={checked} onChange={onChange} label={label} /></span>
      <button type="button" tabIndex={-1} onClick={() => onChange(!checked)} className="text-start text-sm">{label}</button>
    </div>
  );
}

/** A switch with its label visible beside it (the whole row toggles). */
export function SwitchField({ checked, onChange, label, hint, className }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <Switch checked={checked} onChange={onChange} label={label} />
      <button type="button" tabIndex={-1} onClick={() => onChange(!checked)} className="text-start text-sm">
        {label}
        {hint && <span className="block text-[11px] text-muted">{hint}</span>}
      </button>
    </div>
  );
}

export function EmptyState({ icon, title, hint }: { icon: string; title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
      <div className="grid size-12 place-items-center rounded-2xl bg-accent/10 text-accent ring-1 ring-accent/20">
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
        <h1 className="font-display text-[26px] font-semibold leading-snug text-ink md:text-[30px]">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[] }) {
  return (
    <div className="inline-flex gap-1 rounded-2xl border border-line bg-field p-1" role="tablist">
      {items.map((item) => (
        <button
          key={item.value}
          role="tab"
          aria-selected={value === item.value}
          onClick={() => onChange(item.value)}
          className={cn(
            "flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors",
            value === item.value ? "bg-chip text-ink shadow-[var(--chip-shadow)]" : "text-muted hover:text-ink",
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

/** `tile` draws in the surrounding text colour, for use on a tinted Stat. */
export function Progress({ value, className, tone = "accent" }: { value: number; className?: string; tone?: "accent" | "warn" | "tile" }) {
  return (
    <div className={cn("h-1.5 overflow-hidden rounded-full", tone === "tile" ? "bg-black/20" : "bg-track", className)} role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all duration-500", tone === "accent" ? "bg-[image:var(--grad-accent)]" : tone === "warn" ? "bg-warn" : "bg-current")} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

export function Ring({ value, size = 40, stroke = 4, children }: { value: number; size?: number; stroke?: number; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  const id = useId();
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f9c07c" />
            <stop offset="1" stopColor="#ee8350" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={stroke} />
        {v > 0 && (
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={`url(#${CSS.escape(id)})`} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - v / 100)} className="transition-all duration-500" />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-[10px] font-semibold">{children}</div>
    </div>
  );
}

/** Colour families for tiles. Each module keeps the same one everywhere (colour follows the thing, never its rank). */
export type Tone = "glass" | "amber" | "violet" | "rose" | "sky";

const TONE_BG: Record<Exclude<Tone, "glass">, string> = {
  amber: "bg-[image:var(--grad-amber)] text-on-grad",
  violet: "bg-[image:var(--grad-violet)] text-white",
  rose: "bg-[image:var(--grad-rose)] text-white",
  sky: "bg-[image:var(--grad-sky)] text-white",
};

/** A number with its label. Tinted tones are solid gradient tiles; "glass" sits quietly on the page. */
export function Stat({ label, value, delta, icon, tone = "glass", children, className }: { label: string; value: ReactNode; delta?: ReactNode; icon: string; tone?: Tone; children?: ReactNode; className?: string }) {
  const tinted = tone !== "glass";
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-3xl p-4",
        tinted
          ? cn(TONE_BG[tone], "shadow-[inset_0_1px_0_rgb(255_255_255/0.25),0_18px_40px_-22px_rgb(40_15_5/0.7)]")
          : "border border-line bg-[image:var(--card)] shadow-[var(--card-shadow)]",
        className,
      )}
    >
      {tinted && <span aria-hidden className="pointer-events-none absolute -end-10 -top-12 size-32 rounded-full bg-white/20 blur-2xl" />}
      <div className={cn("relative flex items-center gap-2 text-xs font-medium", tinted ? "opacity-90" : "text-muted")}>
        <span className={cn("grid size-7 place-items-center rounded-full", tinted ? "bg-white/20" : "bg-surface-2")}>
          <Icon name={icon} className="size-4" />
        </span>
        {label}
      </div>
      <p className="relative mt-3 font-display text-[28px] font-semibold leading-none">{value}</p>
      {delta && <p className={cn("relative mt-2 text-[11px]", tinted ? "opacity-90" : "text-muted")}>{delta}</p>}
      {children && <div className="relative mt-3">{children}</div>}
    </div>
  );
}

export function IconBubble({ icon, className, muted }: { icon: string; className?: string; muted?: boolean }) {
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", muted ? "bg-surface-2 text-muted" : "bg-accent/12 text-accent ring-1 ring-accent/15", className)}>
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
        "min-h-20 w-full resize-y rounded-xl border border-line bg-field px-4 py-3 text-sm leading-7 text-ink",
        "placeholder:text-faint focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/15",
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
      className={cn("h-11 w-full rounded-xl border border-line bg-panel px-3 text-sm text-ink focus:border-accent/60 focus:outline-none focus:ring-4 focus:ring-accent/15", className)}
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
            value === item.value ? "border-transparent bg-[image:var(--grad-accent)] font-medium text-on-grad" : "border-line bg-field text-muted hover:text-ink",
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
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label={title} className={cn("glass max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-line p-6 shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)] sm:rounded-3xl", wide ? "sm:max-w-2xl" : "sm:max-w-md")}>
        <div className="mb-5 flex items-center justify-between gap-3">
          <h2 className="font-display text-lg font-semibold">{title}</h2>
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
 * Charts — single-series, warm amber on glass, RTL-aware (time flows right → left:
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
      <div className="relative flex items-end gap-1.5 border-b border-dashed border-line" style={{ height }}>
        {data.map((d, i) => (
          <div key={d.label + i} className="relative flex h-full flex-1 flex-col items-center justify-end" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            {(hover === i || (hover === null && i === last)) && d.value !== null && (
              <span className="absolute -top-1 z-10 -translate-y-full whitespace-nowrap rounded-full bg-ink px-2 py-0.5 text-[10px] font-semibold text-canvas">{d.display ?? d.value}</span>
            )}
            <div
              className={cn(
                "w-full max-w-9 rounded-t-[10px] rounded-b-[3px] bg-[linear-gradient(180deg,#f9c07c_0%,#c98bd0_55%,rgb(169_155_255/0.35)_100%)] transition-opacity",
                i === last || hover === i ? "opacity-100 shadow-[0_0_24px_-4px_rgb(246_180_108/0.55)]" : "opacity-45",
              )}
              style={{ height: `${((d.value ?? 0) / max) * 88}%`, minHeight: d.value ? 3 : 0 }}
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
  // area under each segment, closed to the baseline
  const areas = segments.map((d) => {
    const pts = d.trim().split(" ");
    const first = pts[0]!.slice(1).split(",")[0];
    const lastX = pts.at(-1)!.slice(1).split(",")[0];
    return `${d} L${lastX},${height - 8} L${first},${height - 8} Z`;
  });
  const gid = useId();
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
        <defs>
          <linearGradient id={`${gid}-a`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" style={{ stopColor: "var(--accent)" }} stopOpacity="0.32" />
            <stop offset="1" style={{ stopColor: "var(--accent)" }} stopOpacity="0" />
          </linearGradient>
          <filter id={`${gid}-g`} x="-10%" y="-40%" width="120%" height="180%">
            <feGaussianBlur stdDeviation="4" result="b" />
            <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
          </filter>
        </defs>
        {[lo, (lo + hi) / 2, hi].map((v) => (
          <g key={v}>
            <line x1={0} x2={w} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="4 6" />
            <text x={w} y={y(v) - 4} textAnchor="end" fontSize={11} fill="var(--faint)">{Math.round(v)}</text>
          </g>
        ))}
        {areas.map((d) => <path key={d} d={d} fill={`url(#${CSS.escape(gid)}-a)`} />)}
        {segments.map((d) => <path key={d} d={d} fill="none" stroke="var(--accent)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" filter={`url(#${CSS.escape(gid)}-g)`} />)}
        {fp && fp.value !== null && (
          <g>
            <line x1={x(focus)} x2={x(focus)} y1={0} y2={height} stroke="var(--faint)" strokeOpacity={0.5} strokeDasharray="3 3" />
            <circle cx={x(focus)} cy={y(fp.value)} r={5.5} fill="var(--accent)" stroke="var(--canvas)" strokeWidth={2.5} />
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

/* ---------------------------------------------------------------------------
 * Drag-to-reorder for lists and grids — pointer based, so it works with a
 * mouse, a finger (iPhone) or a pen; arrow keys on the handle for keyboards.
 * Render items from `order`, spread `item(id)` on each item and `handle(id)`
 * on its drag handle.
 * ------------------------------------------------------------------------- */
export function useSortable(ids: string[], onReorder: (ids: string[]) => void, group = "sort") {
  const [drag, setDrag] = useState<{ id: string; order: string[] } | null>(null);
  const latest = useRef(drag);
  const props = useRef({ ids, onReorder });
  props.current = { ids, onReorder };
  const order = drag?.order ?? ids;

  // keep the ref in step with every change, not only on render: a quick release must see the last move
  const update = (next: { id: string; order: string[] } | null) => {
    latest.current = next;
    setDrag(next);
  };

  // Moving the dragged item in the DOM drops pointer capture, so follow the pointer on the window.
  const start = (id: string) => {
    update({ id, order: props.current.ids });
    const move = (e: PointerEvent) => {
      const d = latest.current;
      if (!d) return;
      const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(`[data-sort-group="${group}"]`)?.dataset.sortId;
      if (!over || over === d.id) return;
      const next = d.order.filter((x) => x !== d.id);
      next.splice(d.order.indexOf(over), 0, d.id);
      update({ id: d.id, order: next });
    };
    const end = (e: PointerEvent) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      const d = latest.current;
      update(null);
      if (e.type === "pointerup" && d && d.order.join() !== props.current.ids.join()) props.current.onReorder(d.order);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  return {
    order,
    draggingId: drag?.id ?? null,
    item: (id: string) => ({ "data-sort-group": group, "data-sort-id": id }),
    handle: (id: string, label: string) => ({
      role: "button" as const,
      tabIndex: 0,
      "aria-label": label,
      title: "اسحب لإعادة الترتيب (أو استعمل الأسهم)",
      style: { touchAction: "none" as const, cursor: "grab" },
      onPointerDown: (e: ReactPointerEvent<HTMLElement>) => {
        if (e.button !== 0) return;
        e.preventDefault();
        start(id);
      },
      onKeyDown: (e: ReactKeyboardEvent<HTMLElement>) => {
        const step = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
        if (!step) return;
        e.preventDefault();
        const i = ids.indexOf(id);
        const j = i + step;
        if (i < 0 || j < 0 || j >= ids.length) return;
        const next = [...ids];
        [next[i], next[j]] = [next[j]!, next[i]!];
        onReorder(next);
      },
    }),
  };
}

/* ---------------------------------------------------------------------------
 * Radar chart (e.g. the wheel of life): one axis per item, 0…max, several
 * series (current vs. a previous rating). Missing values sit at the center.
 * ------------------------------------------------------------------------- */
export interface RadarSeries {
  label: string;
  values: (number | null)[];
  color: string;
  dashed?: boolean;
}

function wrapLabel(label: string, max = 12): string[] {
  const words = label.split(/\s+/);
  const lines: string[] = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last !== undefined && (last + " " + w).length <= max) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines.slice(0, 3);
}

export function RadarChart({ axes, series, max = 10, size = 260, ariaLabel }: { axes: { label: string; color?: string }[]; series: RadarSeries[]; max?: number; size?: number; ariaLabel: string }) {
  const n = axes.length;
  const pad = 100;
  const c = size / 2 + pad;
  const r = size / 2;
  const angle = (i: number) => -Math.PI / 2 + (i / Math.max(1, n)) * Math.PI * 2;
  const point = (i: number, v: number) => [c + Math.cos(angle(i)) * r * (v / max), c + Math.sin(angle(i)) * r * (v / max)] as const;
  const rings = [0.2, 0.4, 0.6, 0.8, 1];
  if (n < 3) return <p className="text-sm text-muted">يحتاج المخطط ثلاثة مجالات على الأقل.</p>;
  return (
    <svg viewBox={`0 0 ${c * 2} ${c * 2}`} role="img" aria-label={ariaLabel} className="mx-auto w-full max-w-[470px] overflow-visible">
      {rings.map((k) => (
        <polygon key={k} points={axes.map((_, i) => point(i, max * k).join(",")).join(" ")} fill={k === 1 ? "var(--field)" : "none"} stroke="var(--line)" strokeDasharray={k === 1 ? undefined : "3 5"} />
      ))}
      {rings.map((k) => (
        <text key={`t${k}`} x={c + 4} y={c - r * k + 12} fontSize={9} fill="var(--faint)">{Math.round(max * k)}</text>
      ))}
      {axes.map((_, i) => {
        const [x, y] = point(i, max);
        return <line key={`ax${i}`} x1={c} y1={c} x2={x} y2={y} stroke="var(--line)" />;
      })}
      {series.map((s) => {
        const pts = s.values.map((v, i) => point(i, Math.max(0, Math.min(max, v ?? 0))).join(",")).join(" ");
        return (
          <g key={s.label}>
            <polygon points={pts} fill={s.dashed ? "none" : s.color} fillOpacity={0.16} stroke={s.color} strokeWidth={s.dashed ? 1.75 : 2.5} strokeDasharray={s.dashed ? "6 5" : undefined} strokeLinejoin="round" className="motion-safe:transition-all motion-safe:duration-500" />
            {!s.dashed && s.values.map((v, i) => {
              if (v === null) return null;
              const [x, y] = point(i, v);
              return (
                <circle key={i} cx={x} cy={y} r={5} fill={axes[i]?.color ?? s.color} stroke="var(--canvas)" strokeWidth={2}>
                  <title>{`${axes[i]?.label}: ${v} / ${max}`}</title>
                </circle>
              );
            })}
          </g>
        );
      })}
      {axes.map((a, i) => {
        const [x, y] = point(i, max * 1.13);
        const cos = Math.cos(angle(i));
        // direction="rtl": "end" is the left edge of the text, so it grows rightwards
        const anchor = Math.abs(cos) < 0.25 ? "middle" : cos > 0 ? "end" : "start";
        const lines = wrapLabel(a.label);
        const sin = Math.sin(angle(i));
        // labels above the wheel grow upwards, below it downwards, at the sides they are centered
        const top = sin < -0.8 ? y - (lines.length - 1) * 16 : sin > 0.8 ? y + 10 : y - ((lines.length - 1) * 16) / 2 + 5;
        return (
          <text key={`l${i}`} x={x} y={top} textAnchor={anchor} fontSize={15} fontWeight={600} fill={a.color ?? "var(--muted)"} direction="rtl">
            {lines.map((line, j) => <tspan key={j} x={x} dy={j ? 16 : 0}>{line}</tspan>)}
          </text>
        );
      })}
    </svg>
  );
}

/* ---------------------------------------------------------------------------
 * A text the person writes and revisits: saved when leaving the field and
 * when the component unmounts (navigating away), never lost on a timer.
 * Edits from another device show up while the field is not focused.
 * ------------------------------------------------------------------------- */
export function AutoSaveTextarea({ value, onSave, className, ...props }: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "value" | "onChange" | "onBlur" | "onFocus"> & { value: string; onSave: (v: string) => unknown }) {
  const [text, setText] = useState(value);
  const focused = useRef(false);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  useEffect(() => () => {
    const { text: t, value: v, onSave: save } = latest.current;
    if (t.trim() !== v.trim()) void save(t);
  }, []);
  return (
    <Textarea
      {...props}
      className={className}
      value={text}
      onFocus={() => { focused.current = true; }}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        focused.current = false;
        if (text.trim() !== value.trim()) void onSave(text);
      }}
    />
  );
}

export { dictationSupported, pickVoice, speak, speakableText, speechChunks, speechOutputSupported, stopSpeaking, unlockSpeech, useDictation, useSpeaking } from "./speech";

/**
 * Pin / unpin an item to the sidebar's quick access. Pair it with
 * `usePin(ref)` from @life-os/kernel/react: `<PinToggle {...usePin(ref)} label="…" />`.
 */
export function PinToggle({ pinned, toggle, label, className }: { pinned: boolean; toggle: () => unknown; label: string; className?: string }) {
  return (
    <Button
      size="sm"
      variant="ghost"
      className={className}
      aria-pressed={pinned}
      title={pinned ? "إزالة من الوصول السريع (لا يحذف العنصر)" : "تثبيت في الوصول السريع"}
      aria-label={pinned ? `إزالة ${label} من الوصول السريع` : `تثبيت ${label} في الوصول السريع`}
      onClick={() => void toggle()}
    >
      <Icon name={pinned ? "pin-off" : "pin"} className="size-3.5" />
      {pinned ? "مثبّت" : "تثبيت"}
    </Button>
  );
}
