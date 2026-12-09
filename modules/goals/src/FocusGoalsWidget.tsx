import { AppLink } from "@life-os/kernel/react";
import { Card, CardHeader, Progress } from "@life-os/ui";
import { useGoalsData } from "./hooks";
import { paceStatus } from "./service";

export function FocusGoalsWidget() {
  const { data } = useGoalsData();
  if (!data) return null;
  const focus = data.views.filter((v) => v.goal.status === "active" && v.goal.focus).slice(0, 4);
  const list = focus.length ? focus : data.views.filter((v) => v.goal.status === "active").slice(0, 3);
  return (
    <Card>
      <CardHeader title="أهداف في التركيز" icon="goals" action={<AppLink to="/goals" className="text-xs text-accent">الأهداف</AppLink>} />
      {list.length === 0 ? (
        <AppLink to="/goals" className="block rounded-xl border border-dashed border-line p-4 text-center text-sm text-muted hover:text-accent">حدّد هدفك الأول ←</AppLink>
      ) : (
        list.map((v) => {
          const behind = paceStatus(v.goal, v.progress) === "behind";
          return (
            <div key={v.goal.id} className="mb-4 last:mb-0">
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate">{v.goal.title}</span>
                <span className={behind ? "shrink-0 text-xs text-warn" : "shrink-0 text-xs text-muted"}>{Math.round(v.progress)}%</span>
              </div>
              <Progress value={v.progress} tone={behind ? "warn" : "accent"} />
            </div>
          );
        })
      )}
    </Card>
  );
}
