import { addDays, formatArabicDate, localDate, minutesAr, startOfWeek, type WidgetProps } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery, useQueryParam } from "@life-os/kernel/react";
import { Button, cn, Dialog, Icon, Input, Select, SwitchField, Tabs } from "@life-os/ui";
import { useEffect, useState } from "react";
import { arrange, EMPTY_TAB, move, setVisible, useHomeLayout, type HomeTab } from "./homeLayout";
import { CLOUD } from "./cloud/config";
import { useAccount } from "./cloud/client";

function greeting(hour: number) {
  if (hour < 5) return "ليلة هادئة";
  if (hour < 12) return "صباح الخير";
  if (hour < 18) return "مساء الخير";
  return "مساء النور";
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

const isDay = (d: string | null): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T12:00:00`).getTime());
type PeriodKey = "week" | "month" | "30" | "year";
const PERIODS: { value: PeriodKey; label: string }[] = [{ value: "week", label: "هذا الأسبوع" }, { value: "month", label: "هذا الشهر" }, { value: "30", label: "آخر 30 يوماً" }, { value: "year", label: "هذه السنة" }];
function periodOf(key: PeriodKey, today: string): WidgetProps["period"] {
  const label = PERIODS.find((p) => p.value === key)!.label;
  const from = key === "week" ? startOfWeek(today) : key === "month" ? `${today.slice(0, 7)}-01` : key === "year" ? `${today.slice(0, 4)}-01-01` : addDays(today, -29);
  return { from, to: today, label };
}

/**
 * The personal command center (ADR-0022): a Today tab (the chosen day) and an
 * Overview tab. Every card is a module's widget (or one of the app's own,
 * which read the modules through the kernel); the person shows, hides and
 * orders them. The page itself owns no data and computes nothing.
 */
export function TodayPage() {
  const kernel = useKernel();
  const [tabParam, setTab] = useQueryParam("tab");
  const [dateParam, setDate] = useQueryParam("date");
  const [periodParam, setPeriod] = useQueryParam("period");
  const [layout, saveLayout] = useHomeLayout();
  const [customizing, setCustomizing] = useState(false);
  const tab: HomeTab = tabParam === "overview" ? "overview" : "today";
  const today = localDate();
  const date = isDay(dateParam) ? dateParam : today;
  const isToday = date === today;
  const periodKey = (PERIODS.some((p) => p.value === periodParam) ? periodParam : "week") as PeriodKey;
  const period = periodOf(periodKey, today);
  const now = new Date();
  const shownDate = new Date(`${date}T12:00:00`);
  const arranged = arrange(kernel.widgets(tab), layout[tab] ?? EMPTY_TAB);
  const visible = arranged.filter((x) => x.visible);
  const onDay = tab === "today" && !isToday ? visible.filter((x) => x.widget.anyDay) : visible;
  const todayOnly = visible.length - onDay.length;
  const props: WidgetProps = { date, isToday, period };
  const go = (d: string) => setDate(d === today ? null : d);

  return (
    <div className="mx-auto max-w-6xl">
      <header className="mb-5">
        <p className="text-sm text-muted">{formatArabicDate(shownDate)}</p>
        <p className="text-xs text-faint">{formatArabicDate(shownDate, { hijri: true })}</p>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight md:text-[42px]">{tab === "overview" ? "النظرة الشاملة" : isToday ? greeting(now.getHours()) : date < today ? "يوم مضى" : "يوم قادم"}</h1>
        <p className="mt-1 text-sm text-muted">{tab === "overview" ? "أهدافك ومشاريعك ومجالاتك وتقدمك." : isToday ? "هذا ما ينتظرك اليوم." : "برنامج ومهام وعادات هذا اليوم."}</p>
        {tab === "today" && isToday && <NextPrayer />}
      </header>

      {CLOUD && <SignInHint />}

      <div className="mb-5 flex flex-wrap items-center gap-2">
        <Tabs value={tab} onChange={(v) => setTab(v === "today" ? null : v)} items={[{ value: "today" as HomeTab, label: "اليوم" }, { value: "overview" as HomeTab, label: "النظرة الشاملة" }]} />
        <div className="flex flex-1 flex-wrap items-center justify-end gap-2">
          {tab === "today" ? (
            <div className="flex items-center gap-1" role="group" aria-label="التنقل بين الأيام">
              <Button size="icon" variant="ghost" className="size-9" aria-label="اليوم السابق" onClick={() => go(addDays(date, -1))}><Icon name="chevron-start" className="size-4" /></Button>
              <Input type="date" aria-label="اختر يوماً" value={date} onChange={(e) => isDay(e.target.value) && go(e.target.value)} className="h-9 w-40" />
              <Button size="icon" variant="ghost" className="size-9" aria-label="اليوم التالي" onClick={() => go(addDays(date, 1))}><Icon name="chevron-end" className="size-4" /></Button>
              {!isToday && <Button size="sm" variant="subtle" onClick={() => go(today)}>اليوم</Button>}
            </div>
          ) : (
            <Select aria-label="الفترة" value={periodKey} onChange={(e) => setPeriod(e.target.value === "week" ? null : e.target.value)} className="h-9 w-36">{PERIODS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</Select>
          )}
          <Button size="sm" variant="ghost" onClick={() => setCustomizing(true)}><Icon name="settings" className="size-4" />تخصيص</Button>
        </div>
      </div>

      {todayOnly > 0 && <p className="mb-3 text-xs text-muted">تُعرض البطاقات التي تتبع اليوم المختار؛ {todayOnly} بطاقات أخرى (القرآن، الأذكار، الروتين…) تخص اليوم الحالي فقط.</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {onDay.map(({ widget: { id, moduleId, size, component: Widget }, key }) => {
          const W = Widget as (p: WidgetProps) => React.ReactNode;
          return (
            <div key={key} data-widget={key} className={cn(size === "lg" && "lg:col-span-2", size === "full" && "lg:col-span-3")}>
              <W {...props} key={`${moduleId}-${id}`} />
            </div>
          );
        })}
      </div>
      {!onDay.length && <p className="text-center text-sm text-muted">كل البطاقات مخفية. اضغط «تخصيص» لإظهارها.</p>}

      {customizing && (
        <Dialog open onClose={() => setCustomizing(false)} title={`تخصيص ${tab === "overview" ? "النظرة الشاملة" : "اليوم"}`} footer={<><Button variant="ghost" onClick={() => saveLayout({ ...layout, [tab]: EMPTY_TAB })}>الترتيب الافتراضي</Button><Button onClick={() => setCustomizing(false)}>تم</Button></>}>
          <p className="mb-3 text-xs text-muted">أظهر ما تحتاجه وأخفِ الباقي، ورتّب البطاقات. يُحفظ اختيارك ويتبعك على أجهزتك عند تسجيل الدخول.</p>
          <ul className="space-y-1.5">{arranged.map(({ widget, key, visible: on }, i) => (
            <li key={key} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2">
              <SwitchField checked={on} onChange={(v) => saveLayout({ ...layout, [tab]: setVisible(layout[tab], key, v) })} label={widget.title} className="flex-1" />
              {tab === "today" && !widget.anyDay && <span className="text-[11px] text-faint">اليوم فقط</span>}
              <Button size="icon" variant="ghost" className="size-8" aria-label={`تحريك ${widget.title} للأعلى`} disabled={i === 0} onClick={() => saveLayout({ ...layout, [tab]: move(layout[tab], arranged.map((x) => x.key), key, -1) })}><Icon name="chevron-up" className="size-4" /></Button>
              <Button size="icon" variant="ghost" className="size-8" aria-label={`تحريك ${widget.title} للأسفل`} disabled={i === arranged.length - 1} onClick={() => saveLayout({ ...layout, [tab]: move(layout[tab], arranged.map((x) => x.key), key, 1) })}><Icon name="chevron-down" className="size-4" /></Button>
            </li>
          ))}</ul>
        </Dialog>
      )}
    </div>
  );
}
