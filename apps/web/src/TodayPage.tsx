import { formatArabicDate } from "@life-os/kernel";
import { useKernel } from "@life-os/kernel/react";
import { Badge, Card, CardHeader, cn, Icon } from "@life-os/ui";

function greeting(hour: number) {
  if (hour < 5) return "ليلة هادئة";
  if (hour < 12) return "صباح الخير";
  if (hour < 18) return "مساء الخير";
  return "مساء النور";
}

/** Modules on the roadmap — shown until they are installed. */
const ROADMAP = [
  { id: "habits", label: "العادات والروتين", icon: "habits" },
  { id: "notes", label: "الملاحظات واليوميات", icon: "notebook" },
  { id: "goals", label: "الأهداف والمشاريع", icon: "goals" },
  { id: "reviews", label: "المراجعات الدورية", icon: "calendar" },
  { id: "ai", label: "المساعد الذكي", icon: "sparkles" },
];

export function TodayPage() {
  const kernel = useKernel();
  const widgets = kernel.widgets("today");
  const now = new Date();
  const installed = new Set(kernel.modules.map((m) => m.id));
  const upcoming = ROADMAP.filter((r) => !installed.has(r.id));

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-8">
        <p className="text-sm text-muted">{formatArabicDate(now)}</p>
        <p className="text-xs text-faint">{formatArabicDate(now, { hijri: true })}</p>
        <h1 className="mt-3 text-3xl font-bold tracking-tight">{greeting(now.getHours())} 👋</h1>
        <p className="mt-1 text-sm text-muted">هذا ما ينتظرك اليوم.</p>
      </header>

      <div className="grid gap-4 lg:grid-cols-3">
        {widgets.map(({ id, moduleId, size, component: Widget }) => {
          const W = Widget as () => React.ReactNode;
          return (
            <div key={`${moduleId}-${id}`} className={cn(size === "lg" && "lg:col-span-2")}>
              <W />
            </div>
          );
        })}

        {upcoming.length > 0 && (
          <Card>
            <CardHeader title="قيد البناء" icon="sparkles" />
            <ul className="space-y-3">
              {upcoming.map((m) => (
                <li key={m.id} className="flex items-center gap-3 text-sm text-muted">
                  <span className="grid size-8 place-items-center rounded-lg bg-surface-2">
                    <Icon name={m.icon} className="size-4" />
                  </span>
                  <span className="flex-1">{m.label}</span>
                  <Badge>قريباً</Badge>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </div>
  );
}
