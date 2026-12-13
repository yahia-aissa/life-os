import { AppLink } from "@life-os/kernel/react";
import { Card, CardHeader, Icon } from "@life-os/ui";
import { useStatement } from "./hooks";

/** Today: the person's mission, the "why" above the day's tasks. */
export function MissionWidget() {
  const { statement } = useStatement();
  if (!statement) return null;
  return (
    <Card>
      <CardHeader title="رسالتي" icon="compass" action={<AppLink to="/vision" className="text-xs text-accent">فتح</AppLink>} />
      {statement.mission ? (
        <p className="text-sm leading-7">
          <Icon name="quote" className="mb-1 inline size-4 text-accent" /> {statement.mission}
        </p>
      ) : (
        <AppLink to="/vision" className="block rounded-xl bg-surface-2 p-3 text-sm text-muted transition-colors hover:bg-line">
          اكتب رسالتك في الحياة: جملة تذكّرك كل صباح لماذا تفعل ما تفعل.
        </AppLink>
      )}
      {statement.values.length > 0 && (
        <p className="mt-3 text-xs text-muted">قيمي: {statement.values.map((v) => v.name).join(" · ")}</p>
      )}
    </Card>
  );
}
