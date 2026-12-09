import { addDays, dayToDate, formatArabicDate, formatDay, localDate, WEEK_START, WEEKDAY_SHORT } from "@life-os/kernel";
import { Button, Card, CardHeader, cn, Icon, PageHeader, Textarea } from "@life-os/ui";
import { useEffect, useRef, useState } from "react";
import { EnergyPicker, MoodChart, MoodPicker } from "./components";
import { useJournalEntries } from "./hooks";
import { hasContent, moodSeries, tagMoodEffect, writingStreak, type EntryPatch } from "./service";
import { PROMPTS, SUGGESTED_TAGS, type JournalEntry } from "./types";

export function JournalPage() {
  const { service, entries } = useJournalEntries();
  const today = localDate();
  const [date, setDate] = useState(today);
  if (!entries) return null;
  const entry = entries.find((e) => e.date === date);
  const save = (patch: EntryPatch) => service.save(date, patch);
  const effect = tagMoodEffect(entries);
  const allTags = [...new Set([...SUGGESTED_TAGS, ...entries.flatMap((e) => e.tags)])];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="اليوميات"
        subtitle={`${formatArabicDate(dayToDate(date))}${date === today ? "" : " · يوم سابق"}`}
        action={date !== today ? <Button variant="subtle" onClick={() => setDate(today)}>العودة لليوم</Button> : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Card>
            <div className="grid gap-6 sm:grid-cols-2">
              <div>
                <p className="mb-3 text-sm font-semibold">المزاج</p>
                <MoodPicker value={entry?.mood ?? null} onChange={(mood) => save({ mood })} />
              </div>
              <div>
                <p className="mb-3 text-sm font-semibold">الطاقة</p>
                <EnergyPicker value={entry?.energy ?? null} onChange={(energy) => save({ energy })} />
              </div>
            </div>
            <div className="mt-5 flex flex-wrap gap-1.5">
              {allTags.map((t) => {
                const on = entry?.tags.includes(t) ?? false;
                return (
                  <button key={t} type="button" aria-pressed={on} onClick={() => save({ tags: on ? entry!.tags.filter((x) => x !== t) : [...(entry?.tags ?? []), t] })} className={cn("rounded-full px-3 py-1 text-xs transition-colors", on ? "bg-accent/15 text-accent" : "border border-dashed border-line text-muted hover:text-ink")}>
                    {t}
                  </button>
                );
              })}
              <NewTag onAdd={(t) => save({ tags: [...new Set([...(entry?.tags ?? []), t])] })} />
            </div>
          </Card>

          {PROMPTS.map((p) => (
            <Card key={`${date}-${p.id}`}>
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Icon name="quote" className="size-4 text-accent" />{p.text}</p>
              <AutoSaveText value={entry?.answers[p.id] ?? ""} onSave={(v) => save({ answers: { ...(entry?.answers ?? {}), [p.id]: v } })} placeholder="اكتب هنا…" />
            </Card>
          ))}

          <Card key={`${date}-free`}>
            <p className="mb-2 text-sm font-semibold">كتابة حرة</p>
            <AutoSaveText value={entry?.text ?? ""} onSave={(text) => save({ text })} placeholder="ما الذي يدور في ذهنك؟" rows={6} />
          </Card>
        </div>

        <div className="space-y-4">
          <MonthCalendar entries={entries} selected={date} today={today} onSelect={setDate} />
          <Card>
            <CardHeader title="المزاج — آخر 14 يوماً" icon="trend" />
            <MoodChart series={moodSeries(entries, today, 14)} />
            <div className="mt-2 flex justify-between text-[10px] text-faint"><span>{formatDay(addDays(today, -13))}</span><span>اليوم</span></div>
          </Card>
          {effect && (
            <Card className="bg-accent/5">
              <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-accent"><Icon name="sparkles" className="size-4" />نمط في يومياتك</p>
              <p className="text-xs leading-relaxed text-muted">في الأيام التي وسمتها بـ «{effect.tag}» كان مزاجك أعلى بـ {effect.diff.toFixed(1)} نقطة في المتوسط.</p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function AutoSaveText({ value, onSave, placeholder, rows = 3 }: { value: string; onSave: (v: string) => void; placeholder: string; rows?: number }) {
  const [text, setText] = useState(value);
  const [status, setStatus] = useState<"idle" | "saving" | "saved">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastSaved = useRef(value);

  const flush = (v: string) => {
    clearTimeout(timer.current);
    if (v === lastSaved.current) return;
    lastSaved.current = v;
    onSave(v);
    setStatus("saved");
  };
  const pendingText = useRef(text);
  pendingText.current = text;
  // flush unsaved text when the card unmounts (e.g. switching days or pages)
  useEffect(() => () => flush(pendingText.current), []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative">
      <Textarea
        value={text}
        rows={rows}
        placeholder={placeholder}
        className="border-transparent bg-surface-2/50 text-[15px] leading-8 focus:bg-surface"
        onChange={(e) => {
          const v = e.target.value;
          setText(v);
          setStatus("saving");
          clearTimeout(timer.current);
          timer.current = setTimeout(() => flush(v), 800);
        }}
        onBlur={() => flush(text)}
      />
      {status !== "idle" && <span className="absolute bottom-2 end-3 text-[10px] text-faint">{status === "saving" ? "…" : "محفوظ"}</span>}
    </div>
  );
}

function NewTag({ onAdd }: { onAdd: (t: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [v, setV] = useState("");
  if (!editing) return <button type="button" onClick={() => setEditing(true)} className="rounded-full border border-dashed border-line px-3 py-1 text-xs text-muted">+ وسم</button>;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (v.trim()) onAdd(v.trim()); setV(""); setEditing(false); }}>
      <input autoFocus value={v} onChange={(e) => setV(e.target.value)} onBlur={() => setEditing(false)} placeholder="وسم جديد" className="h-7 w-28 rounded-full border border-accent bg-surface px-3 text-xs focus:outline-none" />
    </form>
  );
}

function MonthCalendar({ entries, selected, today, onSelect }: { entries: JournalEntry[]; selected: string; today: string; onSelect: (d: string) => void }) {
  const [month, setMonth] = useState(selected.slice(0, 7));
  const first = `${month}-01`;
  const lead = (dayToDate(first).getDay() - WEEK_START + 7) % 7;
  const daysInMonth = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const written = new Set(entries.filter(hasContent).map((e) => e.date));
  const count = [...written].filter((d) => d.startsWith(month)).length;
  const shift = (n: number) => setMonth(addDays(`${month}-15`, n * 30).slice(0, 7));

  return (
    <Card>
      <div className="mb-3 flex items-center justify-between">
        <Button variant="ghost" size="icon" className="size-8" onClick={() => shift(-1)} aria-label="الشهر السابق"><Icon name="chevron-start" className="size-4" /></Button>
        <p className="text-sm font-semibold">{new Intl.DateTimeFormat("ar-DZ-u-nu-latn", { month: "long", year: "numeric" }).format(dayToDate(first))}</p>
        <Button variant="ghost" size="icon" className="size-8" onClick={() => shift(1)} disabled={month >= today.slice(0, 7)} aria-label="الشهر التالي"><Icon name="chevron-end" className="size-4" /></Button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-faint">
        {[6, 0, 1, 2, 3, 4, 5].map((d) => <span key={d}>{WEEKDAY_SHORT[d]}</span>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1 text-center text-xs">
        {Array.from({ length: lead }, (_, i) => <span key={`l${i}`} />)}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, "0")}`;
          const future = d > today;
          return (
            <button
              key={d}
              type="button"
              disabled={future}
              onClick={() => onSelect(d)}
              aria-label={formatDay(d)}
              aria-pressed={d === selected}
              className={cn(
                "grid aspect-square place-items-center rounded-lg transition-colors disabled:opacity-30",
                d === selected ? "bg-accent font-semibold text-on-accent" : written.has(d) ? "bg-accent/15 text-accent" : "hover:bg-surface-2",
                d === today && d !== selected && "ring-1 ring-accent",
              )}
            >
              {i + 1}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-muted">{count} أيام كتابة هذا الشهر · سلسلة {writingStreak(entries, today)} أيام</p>
    </Card>
  );
}
