import { formatDay } from "@life-os/kernel";
import { AppLink, useAreas } from "@life-os/kernel/react";
import { Card, CardHeader, cn, Icon } from "@life-os/ui";
import { useAssessments } from "./hooks";
import { latestScore, sortAssessments } from "./service";

/** Overview (ADR-0022): every life area with its latest rating (the wheel of life), from the areas module. */
export function AreasOverviewWidget() {
  const { areas } = useAreas();
  const assessments = useAssessments();
  if (!assessments) return null;
  const top = areas.filter((a) => !a.parentId && !a.hidden);
  const last = sortAssessments(assessments)[0];
  return (
    <Card>
      <CardHeader title="مجالات الحياة" icon="grid" action={<AppLink to="/areas?tab=wheel" className="text-xs text-accent">{last ? "تقييم جديد" : "قيّم مجالاتك"}</AppLink>} />
      {last && <p className="mb-2 text-[11px] text-muted">آخر تقييم: {formatDay(last.date, { year: true })}</p>}
      <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">{top.map((a) => {
        const s = latestScore(assessments, a.id);
        const d = s && s.previous !== null ? s.score - s.previous : null;
        return (
          <li key={a.id}>
            <AppLink to={`/areas?id=${a.id}`} className="flex items-center gap-2 text-sm hover:text-accent">
              <Icon name={a.icon} className="size-4 text-muted" />
              <span className="min-w-0 flex-1 truncate">{a.name}</span>
              {s ? <span className="tabular-nums"><b>{s.score}</b><span className="text-[11px] text-muted">/10</span>{d !== null && d !== 0 && <span className={cn("ms-1 text-[11px]", d > 0 ? "text-accent" : "text-warn")}><bdi dir="ltr">{d > 0 ? `+${d}` : d}</bdi></span>}</span> : <span className="text-[11px] text-faint">لم يُقيّم</span>}
            </AppLink>
          </li>
        );
      })}</ul>
    </Card>
  );
}
