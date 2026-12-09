import { formatArabicDate } from "@life-os/kernel";
import { useKernel } from "@life-os/kernel/react";
import { cn } from "@life-os/ui";

function greeting(hour: number) {
  if (hour < 5) return "ليلة هادئة";
  if (hour < 12) return "صباح الخير";
  if (hour < 18) return "مساء الخير";
  return "مساء النور";
}

export function TodayPage() {
  const kernel = useKernel();
  const widgets = kernel.widgets("today");
  const now = new Date();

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
            <div key={`${moduleId}-${id}`} className={cn(size === "lg" && "lg:col-span-2", size === "full" && "lg:col-span-3")}>
              <W />
            </div>
          );
        })}

      </div>
    </div>
  );
}
