import { AppLink, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Card, CardHeader, GeometricPattern, Icon } from "@life-os/ui";
import { setById, suggestedSet } from "./catalog";
import { useAdhkarData } from "./hooks";

/** Today: the adhkar that suit the hour, and whether their linked habit is done. Hidden until the module is set up. */
export function TodayAdhkarWidget() {
  const { data } = useAdhkarData();
  const kernel = useKernel();
  const today = useLiveQuery(async () => (await kernel.runTool<{ habits: { id: string; done: boolean }[] }>("habits_today", {}).catch(() => ({ habits: [] }))).habits, [kernel]);
  if (!data || (!Object.keys(data.settings.habits).length && !data.favorites.length && !data.settings.areaId)) return null;
  const order = [suggestedSet(), "morning", "evening"].filter((x, i, a) => a.indexOf(x) === i).slice(0, 2);
  return (
    <Card className="relative overflow-hidden">
      <GeometricPattern className="text-accent" opacity={0.05} />
      <div className="relative">
        <CardHeader title="الأذكار" icon="sparkles" action={<AppLink to="/adhkar" className="text-xs text-accent">كل الأذكار</AppLink>} />
        <ul className="space-y-2">
          {order.map((id) => {
            const set = setById(id)!;
            const habitId = data.settings.habits[id];
            const done = habitId ? today?.find((h) => h.id === habitId)?.done : undefined;
            return (
              <li key={id}>
                <AppLink to={`/adhkar?read=${id}`} className="flex items-center gap-3 rounded-2xl border border-line px-3 py-2.5 hover:border-accent/50">
                  <Icon name={set.icon} className="size-4 text-accent" />
                  <span className="flex-1 text-sm">{set.name}</span>
                  <span className="text-[11px] text-muted">{done ? "تمّت اليوم" : `${set.items.length} ذكراً`}</span>
                </AppLink>
              </li>
            );
          })}
        </ul>
      </div>
    </Card>
  );
}
