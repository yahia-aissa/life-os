import { AREA_COLORS, formatTime, localDate, WEEKDAY_NAMES } from "@life-os/kernel";
import { useAreas } from "@life-os/kernel/react";
import { Button, Card, Icon, Select, SwitchField } from "@life-os/ui";
import { useEffect, useState } from "react";
import { useSettings } from "./hooks";
import { cityOf } from "./service";
import type { ScheduleTemplate, TemplateBlock } from "./types";
import { useTone } from "./ui";
import { anchorLabel, resolveBlock, timetable, type Timetable } from "./weekly";

/** Saturday → Friday (or the week start chosen in the calendar settings). */
export const weekOrder = (weekStart: number) => [0, 1, 2, 3, 4, 5, 6].map((i) => (weekStart + i) % 7);

/** A block's colour: its own, else its life area's (ADR-0024). */
export function useBlockColor() {
  const tone = useTone();
  return (b: Pick<TemplateBlock, "color" | "areaId">) => (b.color && AREA_COLORS[b.color] ? AREA_COLORS[b.color]!.hex : tone(b.areaId));
}

function useTable(template: ScheduleTemplate, merge: boolean): { table: Timetable; days: number[] } {
  const settings = useSettings();
  const city = cityOf(settings);
  const today = localDate();
  const days = weekOrder(settings.weekStart);
  // prayer-tied times as they fall today; the printed sheet says so
  const blocks = template.blocks.map((b) => ({ ...b, ...resolveBlock(b, today, city) }));
  return { table: timetable(blocks, days, merge), days };
}

function TableGrid({ template, merge, print, size }: { template: ScheduleTemplate; merge: boolean; print?: boolean; size?: "A4" | "A3" }) {
  const { table, days } = useTable(template, merge);
  const color = useBlockColor();
  const { areaOf } = useAreas({ includeArchived: true });
  const byKey = new Map(table.cells.map((c) => [c.key, c]));
  const font = print ? (size === "A3" ? "11pt" : "8pt") : undefined;
  if (!table.rows.length) return <p className="p-4 text-sm text-muted">البرنامج فارغ: أضف أنشطة من «تعديل».</p>;
  return (
    <table className={print ? "ws-print-table" : "w-full table-fixed border-collapse text-xs"} style={print ? { fontSize: font } : undefined} aria-label={`جدول ${template.name}`}>
      <thead>
        <tr>
          <th className={print ? "ws-time" : "w-20 border border-line bg-surface-2 p-1.5 text-[11px] font-semibold text-muted"}>الوقت</th>
          {days.map((d) => <th key={d} className={print ? "" : "border border-line bg-surface-2 p-1.5 font-semibold"}>{WEEKDAY_NAMES[d]}</th>)}
        </tr>
      </thead>
      <tbody>
        {table.rows.map((r, ri) => (
          <tr key={ri}>
            <th scope="row" className={print ? "ws-time" : "border border-line p-1 text-center text-[11px] font-normal tabular-nums text-muted"}><bdi dir="ltr">{formatTime(r.start)}–{formatTime(r.end)}</bdi></th>
            {days.map((_, di) => {
              const k = table.grid[ri]![di];
              if (!k) return <td key={di} className={print ? "ws-empty" : "border border-line"} />;
              const c = byKey.get(k)!;
              if (c.row !== ri || c.day !== di) return null;
              const main = c.blocks[0]!;
              const hex = color(main);
              return (
                <td key={di} rowSpan={c.rowSpan} colSpan={c.colSpan} className={print ? "ws-cell" : "border border-line p-1 align-top"} style={print ? { background: `color-mix(in srgb, ${hex} 22%, white)`, borderInlineStart: `4px solid ${hex}` } : undefined}>
                  <div className={print ? "" : "h-full rounded-lg p-1.5"} style={print ? undefined : { background: `color-mix(in oklab, ${hex} 22%, transparent)`, borderInlineStart: `3px solid ${hex}` }}>
                    {c.blocks.map((b) => (
                      <div key={b.id} className={print ? "ws-block" : "mb-0.5 last:mb-0"}>
                        <b>{b.title}</b>
                        <span className={print ? "ws-sub" : "block text-[10px] text-muted"}>
                          <bdi dir="ltr">{formatTime(b.start)}–{formatTime(b.end)}</bdi>
                          {b.anchor?.start ? ` · ${anchorLabel(b.anchor.start)}` : ""}
                          {b.areaId && areaOf(b.areaId) ? ` · ${areaOf(b.areaId)!.name}` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** The wall sheet (print only): A4 or A3 landscape, light colours, the program's name and date. */
function PrintSheet({ template, merge, size, onDone }: { template: ScheduleTemplate; merge: boolean; size: "A4" | "A3"; onDone: () => void }) {
  const settings = useSettings();
  const anchored = template.blocks.some((b) => b.anchor?.start || b.anchor?.end);
  useEffect(() => {
    const after = () => onDone();
    window.addEventListener("afterprint", after);
    const t = setTimeout(() => window.print(), 150);
    return () => { clearTimeout(t); window.removeEventListener("afterprint", after); };
  }, [onDone]);
  // rendered in place; the print rules show only this sheet (no portal, no extra dependency)
  return (
    <div id="lifeos-print" dir="rtl">
      <style>{`
        @media screen { #lifeos-print { display: none; } }
        @media print {
          @page { size: ${size} landscape; margin: 0; }
          :root, html, body { background: #fff !important; background-image: none !important; }
          body * { visibility: hidden !important; }
          #lifeos-print, #lifeos-print * { visibility: visible !important; }
          #lifeos-print { display: flex; flex-direction: column; position: fixed; inset: 0; padding: 9mm; box-sizing: border-box; background: #fff; color: #1f2430; font-family: inherit; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          #lifeos-print h1 { margin: 0 0 1mm; font-size: ${size === "A3" ? "22pt" : "15pt"}; }
          #lifeos-print .ws-meta { margin: 0 0 3mm; font-size: ${size === "A3" ? "10pt" : "8pt"}; color: #5b6170; }
          #lifeos-print .ws-wrap { flex: 1; min-height: 0; }
          .ws-print-table { width: 100%; height: 100%; border-collapse: collapse; table-layout: fixed; }
          .ws-print-table th, .ws-print-table td { border: 0.6pt solid #c9ccd4; padding: 1.2mm 1.4mm; vertical-align: top; }
          .ws-print-table thead th { background: #eef0f4; font-weight: 700; text-align: center; }
          .ws-print-table .ws-time { width: ${size === "A3" ? "24mm" : "19mm"}; text-align: center; font-weight: 400; color: #5b6170; white-space: nowrap; }
          .ws-print-table .ws-block + .ws-block { margin-top: 1mm; }
          .ws-print-table .ws-sub { display: block; font-size: 0.82em; color: #4a5060; }
          .ws-print-table tr { break-inside: avoid; }
        }
      `}</style>
      <h1>{template.name}</h1>
      <p className="ws-meta">{[template.description, merge ? "الأنشطة المتطابقة في الأيام المتتالية مدمجة" : "", anchored ? `الأوقات المرتبطة بالصلاة حسب يوم ${localDate()} (${cityOf(settings).name})` : ""].filter(Boolean).join(" · ")}</p>
      <div className="ws-wrap"><TableGrid template={template} merge={merge} print size={size} /></div>
    </div>
  );
}

/** The program as a timetable: merged cells, print / PDF for the wall. */
export function WeeklyTableView({ template, onBack, onEdit }: { template: ScheduleTemplate; onBack: () => void; onEdit: () => void }) {
  const [merge, setMerge] = useState(true);
  const [size, setSize] = useState<"A4" | "A3">("A4");
  const [printing, setPrinting] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />البرامج</Button>
        <h2 className="text-lg font-semibold">{template.name}</h2>
        <div className="ms-auto flex flex-wrap items-center gap-2">
          <SwitchField checked={merge} onChange={setMerge} label="دمج الأنشطة المتطابقة بين الأيام" />
          <Select aria-label="مقاس الورق" value={size} onChange={(e) => setSize(e.target.value as "A4" | "A3")} className="h-9 w-32"><option value="A4">A4 أفقي</option><option value="A3">A3 أفقي</option></Select>
          <Button size="sm" variant="subtle" onClick={onEdit}><Icon name="edit" className="size-3.5" />تعديل</Button>
          <Button size="sm" onClick={() => setPrinting(true)}><Icon name="file" className="size-3.5" />طباعة / PDF</Button>
        </div>
      </div>
      <p className="text-xs text-muted">للحصول على PDF اختر «حفظ كـ PDF» في نافذة الطباعة. الأوقات المرتبطة بالصلاة محسوبة حسب أوقات اليوم.</p>
      <Card className="overflow-x-auto p-2"><TableGrid template={template} merge={merge} /></Card>
      {printing && <PrintSheet template={template} merge={merge} size={size} onDone={() => setPrinting(false)} />}
    </div>
  );
}
