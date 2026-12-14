import { AppLink } from "@life-os/kernel/react";
import { Button, Card, CardHeader, Icon, Progress } from "@life-os/ui";
import { useState } from "react";
import { formatRef, wirdEnd, wirdSize } from "./engine";
import { useQuranData } from "./hooks";

/** Today: the wird from the khatma position, one tap to record it. Hidden until the module is used. */
export function TodayQuranWidget() {
  const { data, service } = useQuranData();
  const [msg, setMsg] = useState("");
  if (!data) return null;
  const { active, activeProgress, todayRecited } = data.summary;
  const wird = data.settings.wird;
  if (!active && !wird && !data.segments.length) return null;
  const start = active?.position ?? { s: 1, a: 1 };
  const size = wird ? wirdSize(start, wird) : 0;
  return (
    <Card>
      <CardHeader title="القرآن اليوم" icon="book" action={<AppLink to="/quran" className="text-xs text-accent">القرآن الكريم</AppLink>} />
      {active ? (
        <div className="space-y-2 text-sm">
          <p>التوقف عند <span className="font-semibold">{formatRef(start)}</span></p>
          {wird && <p className="text-xs text-muted">ورد اليوم: إلى {formatRef(wirdEnd(start, wird))} ({size} آية) · قرأت اليوم {todayRecited} آية</p>}
          <div className="flex items-center gap-2"><Progress value={activeProgress!.percent} className="flex-1" /><span className="text-xs tabular-nums">{activeProgress!.percent}%</span></div>
          {wird && (
            <Button size="sm" onClick={async () => { try { const r = await service.logWird(active.id); setMsg(r.habitError ? `سُجّل؛ تعذّر تسجيل العادة: ${r.habitError}` : "سُجّل ورد اليوم"); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } }}>
              <Icon name="check" className="size-3.5" />قرأت ورد اليوم
            </Button>
          )}
          {msg && <p role="status" className="text-xs text-muted">{msg}</p>}
        </div>
      ) : (
        <p className="text-xs text-muted">لا ختمة جارية. <AppLink to="/quran?tab=recite" className="text-accent">ابدأ ختمة</AppLink></p>
      )}
    </Card>
  );
}
