import { formatArabicDate, localDate, minutesAr } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { cn, Icon, Progress, Stat, type Tone } from "@life-os/ui";
import { useEffect, useState } from "react";
import { CLOUD } from "./cloud/config";
import { useAccount } from "./cloud/client";

function greeting(hour: number) {
  if (hour < 5) return "ليلة هادئة";
  if (hour < 12) return "صباح الخير";
  if (hour < 18) return "مساء الخير";
  return "مساء النور";
}

interface Pulse {
  tasksDone: number;
  tasksTotal: number;
  habits: number | null;
  goals: number | null;
  mood: number | null;
}

/** Today's numbers, read through the kernel (no module imports). */
function usePulse(): Pulse | undefined {
  const kernel = useKernel();
  const today = localDate();
  return useLiveQuery(async () => {
    // same count as the tasks widget: open tasks due today or earlier, plus those finished today
    const [agenda, report] = await Promise.all([kernel.agenda("0000-01-01", today), kernel.metrics(today, today)]);
    const open = agenda.filter((a) => a.ref?.type === "task" && !a.done).length;
    const metric = (id: string) => report.metrics.find((m) => m.id === id)?.value ?? null;
    const done = metric("tasks-done") ?? 0;
    return {
      tasksDone: done,
      tasksTotal: open + done,
      habits: metric("habits-rate"),
      goals: metric("goals-progress"),
      mood: metric("journal-mood"),
    };
  }, [kernel, today]);
}

function Tile({ to, tone, icon, label, value, note, progress, loading }: { to: string; tone: Tone; icon: string; label: string; value: React.ReactNode; note: string; progress?: number | null; loading: boolean }) {
  return (
    <AppLink to={to} className="block rounded-3xl transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.99]">
      <Stat
        tone={tone}
        icon={icon}
        label={label}
        value={loading ? <span aria-label="يحمّل" className="inline-block h-7 w-16 animate-pulse rounded-lg bg-white/25" /> : value}
        delta={loading ? "\u00a0" : note}
        className="h-full"
      >
        {progress != null && <Progress value={progress} tone="tile" />}
      </Stat>
    </AppLink>
  );
}

/** "بعد ساعة و20 دقيقة" */
function inAr(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return minutesAr(m);
  const hours = h === 1 ? "ساعة" : h === 2 ? "ساعتين" : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  return m ? `${hours} و${minutesAr(m)}` : hours;
}

/** The next prayer today, from the calendar's reminders (absent when prayer times are off). */
function NextPrayer() {
  const kernel = useKernel();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  const today = localDate(now);
  const list = useLiveQuery(() => kernel.reminders(today), [kernel, today]);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const next = list?.find((r) => r.groupKey === "calendar:prayer" && r.at > minutes);
  if (!next) return null;
  const time = `${String(Math.floor(next.at / 60)).padStart(2, "0")}:${String(next.at % 60).padStart(2, "0")}`;
  return (
    <p className="mt-4 inline-flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-1.5 text-xs text-muted">
      <Icon name="moon" className="size-4 text-accent" />
      <span className="font-medium text-ink">{next.label}</span>
      <bdi dir="ltr" className="text-ink">{time}</bdi>
      <span>— بعد {inAr(next.at - minutes)}</span>
    </p>
  );
}

/** Until this device is signed in, its data stays here only. */
function SignInHint() {
  const account = useAccount();
  if (account !== null) return null;
  return (
    <AppLink to="/settings" className="mb-5 flex items-center gap-3 rounded-2xl border border-accent/30 bg-accent/10 px-4 py-3 text-sm text-ink hover:bg-accent/15">
      <Icon name="cloud" className="size-5 shrink-0 text-accent" />
      <span className="flex-1">سجّل الدخول لتظهر بياناتك على كل أجهزتك ولتصلك التذكيرات حتى والتطبيق مغلق.</span>
      <span className="font-medium text-accent">الإعدادات</span>
    </AppLink>
  );
}

export function TodayPage() {
  const kernel = useKernel();
  const widgets = kernel.widgets("today");
  const now = new Date();
  const p = usePulse();

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-7">
        <p className="text-sm text-muted">{formatArabicDate(now)}</p>
        <p className="text-xs text-faint">{formatArabicDate(now, { hijri: true })}</p>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight md:text-[42px]">{greeting(now.getHours())}</h1>
        <p className="mt-1 text-sm text-muted">هذا ما ينتظرك اليوم.</p>
        <NextPrayer />
      </header>

      {CLOUD && <SignInHint />}

      <section aria-label="ملخص اليوم" className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile
          loading={!p}
          to="/tasks" tone="amber" icon="tasks" label="مهام اليوم"
          value={p && p.tasksTotal > 0 ? <bdi dir="ltr">{p.tasksDone}/{p.tasksTotal}</bdi> : "—"}
          note={!p || p.tasksTotal === 0 ? "لا مهام مجدولة لليوم" : p.tasksDone === p.tasksTotal ? "أنجزتها كلها" : `بقي ${p.tasksTotal - p.tasksDone}`}
          progress={p && p.tasksTotal > 0 ? (p.tasksDone / p.tasksTotal) * 100 : null}
        />
        <Tile
          loading={!p}
          to="/habits" tone="violet" icon="habits" label="العادات"
          value={p?.habits != null ? <bdi dir="ltr">{p.habits}%</bdi> : "—"}
          note={p?.habits != null ? "التزامك بعادات اليوم" : "لا عادات مستحقة اليوم"}
          progress={p?.habits}
        />
        <Tile
          loading={!p}
          to="/goals" tone="sky" icon="goals" label="الأهداف"
          value={p?.goals != null ? <bdi dir="ltr">{p.goals}%</bdi> : "—"}
          note={p?.goals != null ? "متوسط تقدم أهدافك النشطة" : "حدّد هدفك الأول"}
          progress={p?.goals}
        />
        <Tile
          loading={!p}
          to="/journal" tone="rose" icon="heart" label="المزاج"
          value={p?.mood != null ? <bdi dir="ltr">{p.mood.toFixed(1).replace(/\.0$/, "")}<span className="text-lg opacity-75"> / 5</span></bdi> : "—"}
          note={p?.mood != null ? "كما سجّلته في يومياتك" : "سجّل مزاجك في اليوميات"}
        />
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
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
