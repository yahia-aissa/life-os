import { addDays, localDate, WEEKDAY_NAMES } from "@life-os/kernel";
import { AreaOptions, useAreas, useKernel, useLiveQuery, useQueryParam } from "@life-os/kernel/react";
import { BarChart, Button, Card, CardHeader, cn, Dialog, EmptyState, EntityPicker, Field, Icon, Input, Select, Stat, type PickableItem } from "@life-os/ui";
import { useState } from "react";
import { useCalendarData, useSettings, useTick } from "./hooks";
import { distribution, entryMinutes, hm, isRunning, parseTime, plannedVsTracked, toTimeInput, weekOf } from "./schedule";
import { TimerConflictError } from "./service";
import { CATEGORIES, CATEGORY_LABEL, type Category, type Ref, type TimeEntry } from "./types";
import { dayFmt } from "./ui";

/**
 * Actual time, kept apart from the plan. Each entry counts once in every
 * chart (one bucket per view). Untracked time is shown as untracked — not as
 * wasted — and rest or family time is never a lesser kind of time.
 */
export function TimeView() {
  const settings = useSettings();
  const [weekParam, setWeek] = useQueryParam("week");
  const today = localDate();
  const anchor = weekParam && /^\d{4}-\d{2}-\d{2}$/.test(weekParam) ? weekParam : today;
  const days = weekOf(anchor, settings.weekStart);
  const prev4 = addDays(days[0]!, -21);
  const { service, data } = useCalendarData(prev4, days[6]!);
  const entries = useLiveQuery(() => service.listEntries(prev4, days[6]!), [service, prev4, days[6]]);
  const { areaOf } = useAreas({ includeArchived: true });
  const kernel = useKernel();
  const [manual, setManual] = useState(false);
  const titles = useLiveQuery(async () => {
    const refs = new Map<string, string>();
    for (const e of entries ?? []) if (e.ref && !refs.has(`${e.ref.type}:${e.ref.id}`)) refs.set(`${e.ref.type}:${e.ref.id}`, (await kernel.entities.resolve(e.ref))?.title ?? "عنصر محذوف");
    return refs;
  }, [kernel, entries]);
  const anyRunning = (entries ?? []).some((e) => isRunning(e));
  const now = useTick(anyRunning);
  if (!data || !entries) return null;

  const weekEntries = entries.filter((e) => days.includes(e.date));
  const occWeek = data.occ.filter((o) => days.includes(o.date));
  const pvt = plannedVsTracked(occWeek, weekEntries, days, now);
  const tracked = pvt.reduce((s, d) => s + d.tracked, 0);
  const planned = pvt.reduce((s, d) => s + d.planned, 0);
  const awake = days.length * Math.max(0, settings.dayEnd - settings.dayStart);
  const untracked = Math.max(0, awake - tracked);
  const byArea = [...distribution(weekEntries, (e) => e.areaId ?? "", now)].sort((a, b) => b[1] - a[1]);
  const byCategory = [...distribution(weekEntries, (e) => e.category, now)].sort((a, b) => b[1] - a[1]);
  const byItem = [...distribution(weekEntries.filter((e) => e.ref), (e) => `${e.ref!.type}:${e.ref!.id}`, now)].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const weeks = [3, 2, 1, 0].map((i) => {
    const start = addDays(days[0]!, -7 * i);
    const wd = Array.from({ length: 7 }, (_, j) => addDays(start, j));
    const t = entries.filter((e) => wd.includes(e.date)).reduce((s, e) => s + entryMinutes(e, now), 0);
    return { label: dayFmt(start, { day: "numeric", month: "short" }), value: Math.round((t / 60) * 10) / 10 };
  });
  // average actual time for repeating planned activities (by title)
  const recurring = new Map<string, number[]>();
  for (const e of entries) {
    if (!e.blockKey || !e.stopped) continue;
    const o = data.occ.find((x) => x.key === e.blockKey);
    if (!o || o.event.rule.freq === "none") continue;
    const list = recurring.get(o.event.title) ?? [];
    list.push(entryMinutes(e, now));
    recurring.set(o.event.title, list);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="icon" aria-label="الأسبوع السابق" onClick={() => setWeek(addDays(days[0]!, -7))}><Icon name="chevron-start" /></Button>
        <Button variant="subtle" size="sm" onClick={() => setWeek(null)}>هذا الأسبوع</Button>
        <Button variant="ghost" size="icon" aria-label="الأسبوع التالي" onClick={() => setWeek(addDays(days[0]!, 7))}><Icon name="chevron-end" /></Button>
        <h2 className="text-lg font-semibold">{dayFmt(days[0]!, { day: "numeric", month: "long" })} – {dayFmt(days[6]!, { day: "numeric", month: "long" })}</h2>
        <Button size="sm" variant="subtle" className="ms-auto" onClick={() => setManual(true)}><Icon name="plus" className="size-4" />تسجيل وقت يدوياً</Button>
      </div>

      <TimerCard entries={entries} now={now} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat icon="clock" label="الوقت المسجل" value={hm(tracked)} tone="sky" />
        <Stat icon="calendar" label="الوقت المخطط (بلا الراحة)" value={hm(planned)} />
        <Stat icon="gauge" label="المسجل من المخطط" value={planned ? `${Math.round((tracked / planned) * 100)}%` : "—"} delta="للمقارنة فقط، لا للتقييم" />
        <Stat icon="eye-off" label="وقت لم يُتتبع" value={hm(untracked)} delta={`من ساعات يومك (${hm(awake)})`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader title="المخطط مقابل المسجل يومياً" icon="chart" />
          <ul className="space-y-2 text-xs">
            {pvt.map((d) => {
              const max = Math.max(60, ...pvt.map((x) => Math.max(x.planned, x.tracked)));
              return (
                <li key={d.date} className="grid grid-cols-[56px_1fr_88px] items-center gap-2">
                  <span className={cn(d.date === today && "font-semibold text-accent")}>{WEEKDAY_NAMES[new Date(`${d.date}T12:00:00`).getDay()]}</span>
                  <span className="space-y-1">
                    <span className="block h-1.5 rounded-full bg-line"><span className="block h-full rounded-full bg-faint" style={{ width: `${(d.planned / max) * 100}%` }} /></span>
                    <span className="block h-1.5 rounded-full bg-line"><span className="block h-full rounded-full bg-accent" style={{ width: `${(d.tracked / max) * 100}%` }} /></span>
                  </span>
                  <span className="text-end tabular-nums text-muted">{hm(d.tracked)} / {hm(d.planned)}</span>
                </li>
              );
            })}
          </ul>
          <p className="mt-2 flex gap-3 text-[11px] text-faint"><span className="flex items-center gap-1"><span className="size-2 rounded-full bg-faint" />مخطط</span><span className="flex items-center gap-1"><span className="size-2 rounded-full bg-accent" />مسجل</span></p>
        </Card>
        <Card>
          <CardHeader title="آخر 4 أسابيع (ساعات مسجلة)" icon="trend" />
          <BarChart ariaLabel="الساعات المسجلة في آخر أربعة أسابيع" data={weeks.map((w) => ({ label: w.label, value: w.value, display: `${w.value} س` }))} />
        </Card>
        <Distribution title="حسب مجالات الحياة" rows={byArea.map(([k, v]) => [k ? areaOf(k)?.name ?? "مجال محذوف" : "بلا مجال", v])} total={tracked} />
        <Distribution title="حسب نوع النشاط" rows={byCategory.map(([k, v]) => [CATEGORY_LABEL[k as Category] ?? k, v])} total={tracked} />
        {byItem.length > 0 && <Distribution title="حسب المشروع أو المهمة المرتبطة" rows={byItem.map(([k, v]) => [titles?.get(k) ?? "…", v])} total={tracked} />}
        {recurring.size > 0 && (
          <Card>
            <CardHeader title="متوسط الوقت الفعلي للأنشطة المتكررة" icon="history" />
            <ul className="space-y-1 text-sm">{[...recurring].map(([t, list]) => <li key={t} className="flex justify-between"><span>{t}</span><span className="tabular-nums text-muted">{hm(list.reduce((a, b) => a + b, 0) / list.length)} · {list.length} مرات</span></li>)}</ul>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader title="سجل الأسبوع" icon="list" />
        {weekEntries.length === 0 ? <EmptyState icon="clock" title="لا وقت مسجل هذا الأسبوع" hint="شغّل المؤقت عند بدء نشاط، أو سجّل وقتاً مضى يدوياً." /> : (
          <ul className="divide-y divide-line/60">
            {[...weekEntries].reverse().map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="w-28 shrink-0 text-xs text-muted">{dayFmt(e.date, { weekday: "short", day: "numeric" })} {new Date(e.segments[0]!.start).toTimeString().slice(0, 5)}</span>
                <span className="min-w-0 flex-1 truncate">{e.title}{e.ref && <span className="ms-1 text-[11px] text-faint">· {titles?.get(`${e.ref.type}:${e.ref.id}`)}</span>}</span>
                <span className="text-xs text-muted">{CATEGORY_LABEL[e.category]}{e.areaId ? ` · ${areaOf(e.areaId)?.name ?? ""}` : ""}</span>
                <span className={cn("w-20 text-end tabular-nums", isRunning(e) && "text-accent")}>{hm(entryMinutes(e, now))}</span>
                <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف ${e.title}`} onClick={() => service.removeEntry(e.id)}><Icon name="trash" className="size-3.5" /></Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {manual && <ManualEntryDialog onClose={() => setManual(false)} />}
    </div>
  );
}

function Distribution({ title, rows, total }: { title: string; rows: [string, number][]; total: number }) {
  return (
    <Card>
      <CardHeader title={title} icon="layers" />
      {rows.length === 0 ? <p className="text-xs text-muted">لا بيانات بعد.</p> : (
        <ul className="space-y-2 text-xs">
          {rows.map(([label, v]) => (
            <li key={label}>
              <span className="flex justify-between"><span>{label}</span><span className="tabular-nums text-muted">{hm(v)}{total ? ` · ${Math.round((v / total) * 100)}%` : ""}</span></span>
              <span className="mt-1 block h-1.5 rounded-full bg-track"><span className="block h-full rounded-full bg-accent/70" style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/** The running (or paused) timer, or a quick start. Lives in the database, so a reload keeps it. */
export function TimerCard({ entries, now, compact }: { entries: TimeEntry[]; now: Date; compact?: boolean }) {
  const { service } = useCalendarData(localDate(), localDate());
  const kernel = useKernel();
  const active = entries.filter((e) => !e.stopped && !e.deletedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<Category>("work");
  const [ref, setRef] = useState<(Ref & { title: string }) | null>(null);
  const [picking, setPicking] = useState(false);
  const [conflict, setConflict] = useState<TimeEntry | null>(null);
  const start = async (stopOthers = false) => {
    try {
      await service.startTimer({ title: title || ref?.title || CATEGORY_LABEL[category], category, ref: ref ? { type: ref.type, id: ref.id } : null }, { stopOthers });
      setTitle("");
      setRef(null);
      setConflict(null);
    } catch (e) {
      if (e instanceof TimerConflictError) setConflict(e.running);
    }
  };
  if (active) {
    const running = isRunning(active);
    return (
      <Card className={cn("flex flex-wrap items-center gap-3", compact && "p-4")}>
        <span className={cn("grid size-10 place-items-center rounded-2xl", running ? "bg-[image:var(--grad-accent)] text-on-grad" : "bg-surface-2 text-muted")}><Icon name="clock" /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{active.title}</p>
          <p className="text-xs text-muted">{running ? "يعمل" : "متوقف مؤقتاً"} · {CATEGORY_LABEL[active.category]}</p>
        </div>
        <span className="font-display text-2xl tabular-nums" aria-live="off">{clock(entryMinutesExact(active, now))}</span>
        <div className="flex gap-1.5">
          {running ? <Button size="sm" variant="subtle" onClick={() => service.pauseTimer(active.id)}>إيقاف مؤقت</Button> : <Button size="sm" variant="subtle" onClick={() => service.resumeTimer(active.id)}>استئناف</Button>}
          <Button size="sm" onClick={() => service.stopTimer(active.id)}><Icon name="stop" className="size-3.5" />إنهاء وحفظ</Button>
        </div>
      </Card>
    );
  }
  return (
    <Card className={cn("space-y-2", compact && "p-4")}>
      <div className="flex flex-wrap items-center gap-2">
        <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="ماذا ستفعل الآن؟" aria-label="عنوان النشاط" className="min-w-40 flex-1" onKeyDown={(e) => e.key === "Enter" && void start()} />
        {!compact && (
          <Select aria-label="نوع النشاط" value={category} onChange={(e) => setCategory(e.target.value as Category)} className="w-36">
            {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
        )}
        {ref ? (
          <span className="flex items-center gap-1 rounded-xl bg-accent/10 px-2 py-1 text-xs text-accent">{ref.title}<button type="button" aria-label="إزالة الربط" onClick={() => setRef(null)}><Icon name="close" className="size-3" /></button></span>
        ) : (
          <Button size="sm" variant="ghost" onClick={() => setPicking(true)}><Icon name="link" className="size-3.5" />ربط</Button>
        )}
        <Button onClick={() => start()}><Icon name="clock" className="size-4" />بدء المؤقت</Button>
      </div>
      {conflict && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-xl bg-warn/10 px-3 py-2 text-sm">
          مؤقت «{conflict.title}» ما زال مفتوحاً.
          <Button size="sm" variant="subtle" onClick={() => start(true)}>إنهاؤه وبدء الجديد</Button>
          <Button size="sm" variant="ghost" onClick={() => setConflict(null)}>إلغاء</Button>
        </div>
      )}
      {picking && (
        <EntityPicker
          title="ربط الوقت بعنصر"
          onClose={() => setPicking(false)}
          search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => ["task", "project", "goal", "learning-resource", "skill", "habit", "area"].includes(x.type))}
          onPick={(i) => { setRef({ type: i.type, id: i.id, title: i.title }); if (i.type === "learning-resource" || i.type === "skill") setCategory("learning"); }}
        />
      )}
    </Card>
  );
}

function entryMinutesExact(e: TimeEntry, now: Date): number {
  let ms = 0;
  for (const s of e.segments) ms += (s.end ? new Date(s.end).getTime() : now.getTime()) - new Date(s.start).getTime();
  return Math.max(0, ms / 1000);
}
const clock = (seconds: number) => {
  const s = Math.floor(seconds);
  return `${String(Math.floor(s / 3600)).padStart(2, "0")}:${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
};

function ManualEntryDialog({ onClose }: { onClose: () => void }) {
  const { service } = useCalendarData(localDate(), localDate());
  const kernel = useKernel();
  const [e, setE] = useState({ title: "", date: localDate(), start: 540, end: 600, category: "work" as Category, areaId: null as string | null, notes: "" });
  const [ref, setRef] = useState<(Ref & { title: string }) | null>(null);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState("");
  const set = (p: Partial<typeof e>) => setE((x) => ({ ...x, ...p }));
  return (
    <Dialog open onClose={onClose} title="تسجيل وقت" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { try { await service.addEntry({ ...e, title: e.title || ref?.title || CATEGORY_LABEL[e.category], ref: ref ? { type: ref.type, id: ref.id } : null }); onClose(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } }}>حفظ</Button></>}>
      <Field label="النشاط"><Input autoFocus value={e.title} onChange={(x) => set({ title: x.target.value })} placeholder={ref?.title ?? "ماذا فعلت؟"} /></Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label="اليوم"><Input type="date" value={e.date} onChange={(x) => x.target.value && set({ date: x.target.value })} /></Field>
        <Field label="من"><Input type="time" value={toTimeInput(e.start)} onChange={(x) => { const v = parseTime(x.target.value); if (v !== null) set({ start: v }); }} /></Field>
        <Field label="إلى"><Input type="time" value={toTimeInput(e.end)} onChange={(x) => { const v = parseTime(x.target.value); if (v !== null) set({ end: v }); }} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="النوع"><Select value={e.category} onChange={(x) => set({ category: x.target.value as Category })}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</Select></Field>
        <Field label="المجال"><Select value={e.areaId ?? ""} onChange={(x) => set({ areaId: x.target.value || null })}><option value="">بدون</option><AreaOptions value={e.areaId} /></Select></Field>
      </div>
      {ref ? <p className="text-sm text-accent">مرتبط بـ: {ref.title} <button type="button" className="text-faint" onClick={() => setRef(null)}>إزالة</button></p> : <Button size="sm" variant="subtle" onClick={() => setPicking(true)}><Icon name="link" className="size-3.5" />ربط بمهمة أو مشروع</Button>}
      <Field label="ملاحظات"><Input value={e.notes} onChange={(x) => set({ notes: x.target.value })} /></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {picking && <EntityPicker title="ربط" onClose={() => setPicking(false)} search={async (q) => (await kernel.entities.search(q, 40)).filter((x) => ["task", "project", "goal", "learning-resource", "skill", "habit"].includes(x.type))} onPick={(i) => setRef({ type: i.type, id: i.id, title: i.title })} />}
    </Dialog>
  );
}
