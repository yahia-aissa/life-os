import { AREA_COLORS, localDate, WEEKDAY_NAMES } from "@life-os/kernel";
import { useAreas, useLiveQuery } from "@life-os/kernel/react";
import { Button, Card, Icon, Select, SwitchField } from "@life-os/ui";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useCalendarService, useSettings } from "./hooks";
import { PRAYER_LABEL } from "./prayer";
import { cityOf } from "./service";
import type { PrayerAnchor, ScheduleTemplate, TemplateBlock } from "./types";
import { dayFmt, useTone } from "./ui";
import { clock, clockRange, isWholeMonth, middleDay, prayerSpan, resolveBlock, settle, sheetPeriod, timeScale, weekCards, whenLabel, type SheetPeriod } from "./weekly";

/** Saturday → Friday (or the week start chosen in the calendar settings). */
const weekOrder = (weekStart: number) => [0, 1, 2, 3, 4, 5, 6].map((i) => (weekStart + i) % 7);

/** A block's colour: its own, else its life area's (ADR-0024). */
export function useBlockColor() {
  const tone = useTone();
  return (b: Pick<TemplateBlock, "color" | "areaId">) => (b.color && AREA_COLORS[b.color] ? AREA_COLORS[b.color]!.hex : tone(b.areaId));
}

/* ---------------------------------------------------------------------------
 * The wall sheet. One drawing for the screen and for paper, so what is seen is
 * what is printed. It is laid out in A4-landscape millimetres; A3 is the same
 * drawing √2 larger (`--u` = one unit).
 * ------------------------------------------------------------------------- */

type Paper = "A4" | "A3";
const UNIT: Record<Paper, number> = { A4: 1, A3: 1.4141 };
const SHEET = { w: 297, h: 210, side: 8, days: 21.2, body: 32, bottom: 7, axis: 11 };
const COLUMN = (SHEET.w - 2 * SHEET.side - SHEET.axis) / 7;
const BODY = SHEET.h - SHEET.body - SHEET.bottom;
const PX_PER_MM = 96 / 25.4;
const SMALLEST = 2.3; // text never gets smaller than this (6.5pt on A4)…
const EASY = 3; // …and is easy to read from here up

const u = (n: number) => `calc(var(--u) * ${n.toFixed(2)})`;
const box = (x: number, y: number, w: number, h: number): CSSProperties => ({ insetInlineStart: u(x), top: u(y), width: u(w), height: u(h) });
const dayX = (day: number) => SHEET.side + SHEET.axis + day * COLUMN;

/** Lines break after "+" or "&", never before it. */
const tidy = (title: string) => title.trim().replace(/\s+/g, " ").replace(/ ([+&]) /g, "\u00A0$1 ");
/** Room an activity's text needs to be read easily: its title lines, the time, and the area. `width` in day columns. */
const roomFor = (title: string, width: number, area: boolean) => 4.9 + 4 * Math.min(3, Math.ceil(title.length / (26 * width))) + (area ? 3.2 : 0);

const css = (paper: Paper) => `
.ws-sheet { --u: ${UNIT[paper]}mm; --ink: #211a29; --muted: #6d6377; --line: #e2dce8; --color-accent: #eda34f;
  position: relative; box-sizing: border-box; width: ${u(SHEET.w)}; height: ${u(SHEET.h)}; overflow: hidden; background: #fff; color: var(--ink); color-scheme: light;
  font-family: var(--font-sans); line-height: 1.25; transform-origin: 100% 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
.ws-sheet > *, .ws-cards > * { position: absolute; box-sizing: border-box; }
.ws-sheet > .ws-cards { position: static; margin: 0; padding: 0; list-style: none; }
.ws-head { inset-inline: ${u(SHEET.side)}; top: ${u(7)}; height: ${u(12.4)}; display: flex; align-items: center; gap: ${u(3)}; }
.ws-head > i { flex: none; width: ${u(1.8)}; height: ${u(9)}; border-radius: ${u(1)}; background: linear-gradient(#f0a35c, #e2708f 50%, #7c63d8); }
.ws-name { min-width: 0; flex: 1; }
.ws-name > * { margin: -0.3em 0; padding: 0.3em 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } /* room for the dots under ي and ج */
.ws-name h2 { font-family: var(--font-display); font-weight: 700; line-height: 1.25; }
.ws-name p { font-size: ${u(3)}; line-height: 1.4; color: var(--muted); }
.ws-prayers { flex: none; text-align: end; font-size: ${u(3)}; line-height: 1.5; color: var(--muted); }
.ws-prayers b { font-size: ${u(3.3)}; font-weight: 600; color: var(--ink); }
.ws-prayers b + b { margin-inline-start: ${u(3)}; }
.ws-day { display: grid; place-items: center; border-radius: ${u(1.6)}; background: #2f2639; color: #fff; font: 600 ${u(4)}/1 var(--font-display); }
.ws-column { border-radius: ${u(1.6)}; background: #f8f6fa; }
.ws-line { height: 0; border-top: ${u(0.2)} solid var(--line); }
.ws-hour { transform: translateY(-50%); text-align: center; font-size: ${u(2.8)}; font-weight: 500; font-variant-numeric: tabular-nums; color: #7d7387; }
.ws-card { --fs: ${SMALLEST}; contain: strict; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 0 ${u(1.3)}; text-align: center;
  font-size: calc(var(--u) * var(--fs)); border-radius: ${u(1.4)}; border-inline-start: ${u(1.2)} solid var(--c); background: color-mix(in srgb, var(--c) 30%, white); }
.ws-text { min-width: 0; max-width: 100%; }
.ws-text b { display: block; font-weight: 600; line-height: 1.25; text-wrap: balance; color: color-mix(in srgb, var(--c) 22%, #17101f); }
.ws-text span { display: block; font-size: 0.76em; font-weight: 500; line-height: 1.3; white-space: nowrap; font-variant-numeric: tabular-nums; color: color-mix(in srgb, var(--c) 35%, #352a40); }
.ws-card:not([data-fit="area"]) .ws-area { display: none; }
.ws-card[data-fit="line"] .ws-text { display: flex; align-items: baseline; gap: 0.5em; white-space: nowrap; }
.ws-card:is([data-fit="title"], [data-fit="cut"]) .ws-when { display: none; }
.ws-card[data-fit="cut"] b { padding: 0.3em 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
@media print {
  @page { size: ${paper} landscape; margin: 0; }
  :root, body { height: 100% !important; overflow: hidden !important; background: #fff !important; color-scheme: light !important; }
  body * { visibility: hidden !important; }
  .ws-sheet, .ws-sheet * { visibility: visible !important; }
  .ws-sheet { position: fixed !important; top: 0; inset-inline-start: 0; transform: none !important; }
  .ws-card { padding: 0 ${u(0.8)}; }
}`;

/**
 * The largest text that fits a card whole: the title with its time below (the
 * same everywhere), on one line when the card is too low for that, else the
 * title alone.
 */
function fitCard(card: HTMLElement, unit: number) {
  const text = card.firstElementChild as HTMLElement;
  const room = { area: card.clientHeight - unit, full: card.clientHeight - unit, line: card.clientHeight, title: card.clientHeight }; // one line carries its own margin
  const write = (how: keyof typeof room | "cut", size: number) => { card.dataset.fit = how; card.style.setProperty("--fs", size.toFixed(2)); };
  const largest = (how: keyof typeof room) => {
    for (let size = Number(card.dataset.size); size >= SMALLEST; size -= 0.1) {
      write(how, size);
      if (text.offsetHeight <= room[how] && text.scrollWidth <= text.clientWidth + 1) return size;
    }
    return 0;
  };
  if (card.querySelector(".ws-area") && largest("area") >= EASY) return;
  const below = largest("full");
  const beside = below >= EASY && below * 1.5 >= Number(card.dataset.size) ? 0 : largest("line");
  if (beside > below) write("line", beside);
  else if (below) write("full", below);
  else if (!largest("title")) write("cut", SMALLEST); // a very long name in a very small card ends with "…"
}

function WeekSheet({ template, period, merge, areas, paper, style }: { template: ScheduleTemplate; period: SheetPeriod; merge: boolean; areas: boolean; paper: Paper; style?: CSSProperties }) {
  const settings = useSettings();
  const color = useBlockColor();
  const { areaOf } = useAreas({ includeArchived: true });
  const ref = useRef<HTMLDivElement>(null);

  const city = cityOf(settings);
  const days = weekOrder(settings.weekStart);
  // prayer-tied times as they fall in the middle of the sheet's own period
  const blocks = settle(template.blocks.map((b) => ({ ...b, ...resolveBlock(b, middleDay(period), city) })));
  const areaName = (b: TemplateBlock) => (areas ? areaOf(b.areaId)?.name : undefined);
  const cards = weekCards(blocks, days, merge ? (b) => [tidy(b.title), whenLabel(b), color(b), areaName(b)].join("|") : null).map((c) => ({ ...c, width: c.span / c.lanes }));
  const from = Math.floor(Math.min(...blocks.map((b) => b.start)) / 60) * 60;
  const to = Math.ceil(Math.max(...blocks.map((b) => b.end)) / 60) * 60;
  const y = timeScale(cards.map((c) => ({ start: c.block.start, end: c.block.end, need: roomFor(c.block.title, c.width, !!areaName(c.block)) })), from, to, BODY);
  const hours: number[] = [];
  for (let t = from; t <= to; t += 60) if (!hours.length || y(t) - y(hours.at(-1)!) >= 3.6) hours.push(t);

  const drawn = cards.map((c) => [c.key, c.day, c.width, y(c.block.start), y(c.block.end), c.block.title, whenLabel(c.block), areaName(c.block)].join()).join("\n") + paper;
  useLayoutEffect(() => {
    const sheet = ref.current!;
    const fit = () => sheet.querySelectorAll<HTMLElement>(".ws-card").forEach((card) => fitCard(card, sheet.offsetWidth / SHEET.w));
    fit();
    document.fonts.addEventListener("loadingdone", fit); // text measured before its font arrived
    return () => document.fonts.removeEventListener("loadingdone", fit);
  }, [drawn]);

  return (
    <div ref={ref} className="ws-sheet" dir="rtl" style={style} data-paper={paper}>
      <style>{css(paper)}</style>
      <header className="ws-head">
        <i aria-hidden />
        <div className="ws-name">
          <h2 style={{ fontSize: u(Math.min(template.description ? 6.6 : 7.4, 330 / template.name.length)) }}>{template.name}</h2>
          {template.description && <p>{template.description}</p>}
        </div>
        <PrayerNote template={template} period={period} />
      </header>
      {days.map((wd, i) => <div key={wd} className="ws-day" style={box(dayX(i) + 0.5, SHEET.days, COLUMN - 1, 8)}>{WEEKDAY_NAMES[wd]}</div>)}
      {days.map((wd, i) => <div key={wd} className="ws-column" style={box(dayX(i) + 0.5, SHEET.body, COLUMN - 1, BODY)} />)}
      {hours.map((t) => <div key={t} className="ws-line" style={{ insetInline: `${u(SHEET.side + SHEET.axis)} ${u(SHEET.side)}`, top: u(SHEET.body + y(t)) }} />)}
      {hours.map((t) => <div key={t} className="ws-hour" style={{ insetInlineStart: u(SHEET.side), top: u(SHEET.body + y(t)), width: u(SHEET.axis - 1.4) }}><bdi dir="ltr">{clock(t)}</bdi></div>)}
      <ul className="ws-cards" aria-label={`جدول ${template.name}`}>
        {cards.map((c) => {
          const b = c.block;
          const on = c.span > 1 ? `${WEEKDAY_NAMES[days[c.day]!]} إلى ${WEEKDAY_NAMES[days[c.day + c.span - 1]!]}` : WEEKDAY_NAMES[days[c.day]!];
          const label = [b.title, on, whenLabel(b), areaOf(b.areaId)?.name].filter(Boolean).join(" · ");
          const top = y(b.start);
          return (
            <li key={c.key} className="ws-card" aria-label={label} title={label} data-size={c.width >= 3 ? 5.6 : c.width >= 2 ? 4.6 : 3.8} style={{ ...box(dayX(c.day) + c.lane * c.width * COLUMN + 0.5, SHEET.body + top + 0.35, c.width * COLUMN - 1, y(b.end) - top - 0.7), "--c": color(b) } as CSSProperties}>
              <div className="ws-text">
                <b>{tidy(b.title)}</b>
                <span className="ws-when">{whenLabel(b)}</span>
                {areaName(b) && <span className="ws-area">{areaName(b)}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const usesPrayers = (t: ScheduleTemplate) => t.blocks.some((b) => b.anchor?.start || b.anchor?.end);
const periodLabel = (p: SheetPeriod) => (isWholeMonth(p) ? dayFmt(p.start, { month: "long", year: "numeric" }) : `${dayFmt(p.start, { day: "numeric", month: "long" })} – ${dayFmt(p.end, { day: "numeric", month: "long", year: "numeric" })}`);

/** When the prayers named on the sheet fall during its period. */
function PrayerNote({ template, period }: { template: ScheduleTemplate; period: SheetPeriod }) {
  const city = cityOf(useSettings());
  if (!usesPrayers(template)) return null;
  const used = (Object.keys(PRAYER_LABEL) as PrayerAnchor["prayer"][]).filter((p) => template.blocks.some((b) => b.anchor?.start?.prayer === p || b.anchor?.end?.prayer === p));
  return (
    <div className="ws-prayers">
      {used.map((p) => { const { min, max } = prayerSpan(p, period, city); return <b key={p}>{PRAYER_LABEL[p]} {min === max ? clock(min) : clockRange(min, max)}</b>; })}
      <div>{periodLabel(period)} · {city.name}</div>
    </div>
  );
}

const PERIOD_FROM: Record<SheetPeriod["from"], string> = { season: "فترته في «البرامج الموسمية»", name: "الشهر المذكور في اسمه", today: "الشهر الحالي" };

/** The program as a wall sheet: seen here exactly as it will be printed or saved as PDF. */
export function WeeklyTableView({ template, onBack, onEdit }: { template: ScheduleTemplate; onBack: () => void; onEdit: () => void }) {
  const service = useCalendarService();
  const programs = useLiveQuery(() => service.listPrograms(), [service]);
  const [merge, setMerge] = useState(true);
  const [areas, setAreas] = useState(false);
  const [paper, setPaper] = useState<Paper>("A4");
  const stage = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const ro = new ResizeObserver(([entry]) => setRoom(entry!.contentRect.width));
    ro.observe(stage.current!);
    return () => ro.disconnect();
  }, []);
  // the PDF is offered under the program's name
  useEffect(() => {
    const title = document.title;
    const before = () => { document.title = template.name; };
    const after = () => { document.title = title; };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => { after(); window.removeEventListener("beforeprint", before); window.removeEventListener("afterprint", after); };
  }, [template.name]);

  const period = programs && sheetPeriod(template, programs, localDate());
  const width = Math.min(1360, Math.max(860, room)); // on a phone it scrolls sideways instead of shrinking to nothing
  const empty = !template.blocks.length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />البرامج</Button>
        <div className="ms-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <SwitchField checked={merge} onChange={setMerge} label="دمج الأنشطة المتطابقة بين الأيام" />
          <SwitchField checked={areas} onChange={setAreas} label="أسماء المجالات" />
          <Select aria-label="مقاس الورق" value={paper} onChange={(e) => setPaper(e.target.value as Paper)} className="h-9 w-32"><option value="A4">A4 أفقي</option><option value="A3">A3 أفقي</option></Select>
          <div className="flex gap-2">
            <Button size="sm" variant="subtle" onClick={onEdit}><Icon name="edit" className="size-3.5" />تعديل</Button>
            <Button size="sm" disabled={empty} onClick={() => window.print()}><Icon name="file" className="size-3.5" />طباعة / PDF</Button>
          </div>
        </div>
      </div>
      <p className="text-xs text-muted">
        هذه هي الورقة كما ستُطبع. للحصول على ملف PDF اختر «حفظ كـ PDF» في نافذة الطباعة.
        {period && usesPrayers(template) && ` أوقات الصلاة محسوبة لـ${periodLabel(period)} (${PERIOD_FROM[period.from]}).`}
      </p>
      <div ref={stage} className="overflow-x-auto pb-2">
        {empty && <Card><p className="text-sm text-muted">البرنامج فارغ: أضف أنشطة من «تعديل».</p></Card>}
        {!empty && period && (
          <div className="mx-auto overflow-hidden rounded-xl shadow-[var(--card-shadow)]" style={{ width, height: (width * SHEET.h) / SHEET.w }}>
            <WeekSheet template={template} period={period} merge={merge} areas={areas} paper={paper} style={{ transform: `scale(${width / (SHEET.w * UNIT[paper] * PX_PER_MM)})` }} />
          </div>
        )}
      </div>
    </div>
  );
}
