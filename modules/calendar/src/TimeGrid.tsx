import { formatTime } from "@life-os/kernel";
import { cn, Icon } from "@life-os/ui";
import { useEffect, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { DAY, layoutDay } from "./schedule";
import type { BlockStatus, Flex } from "./types";
import { blockStyle } from "./ui";

export interface GridItem {
  key: string;
  date: string;
  start: number;
  /** may pass 1440 (shown up to midnight; the next day shows the continued part) */
  end: number;
  title: string;
  sub?: string;
  icon?: string;
  color: string;
  flex: Flex;
  status: BlockStatus | null;
  continued?: boolean;
  conflict?: boolean;
  /** can be moved/resized by dragging */
  movable: boolean;
}

export interface AllDayItem {
  key: string;
  date: string;
  title: string;
  icon: string;
  done?: boolean;
  onClick: () => void;
}

/** Payload of items dragged onto the grid from a side list (a task, a project…). */
export const DRAG_MIME = "application/x-lifeos-ref";
export interface DragPayload {
  type: string;
  id: string;
  title: string;
  minutes?: number;
  areaId?: string | null;
}

const SNAP = 15;
const snap = (m: number) => Math.round(m / SNAP) * SNAP;

type Drag = { key: string; mode: "move" | "resize"; x0: number; y0: number; date: string; start: number; end: number; moved: boolean };

/**
 * Day/week grid. Every action has a non-drag path too: clicking a block opens
 * its form (times, day, repeat), clicking an empty slot creates one there.
 */
export function TimeGrid({
  days, items, allDay = [], dayStart, dayEnd, today, nowMin, marks, hourPx = 48, dayLabel, onCreate, onOpen, onChange, onDropRef, ariaLabel,
}: {
  days: string[];
  items: GridItem[];
  allDay?: AllDayItem[];
  dayStart: number;
  dayEnd: number;
  today?: string;
  nowMin?: number;
  /** thin lines with a label (prayer times, sleep…) */
  marks?: (day: string) => { at: number; label: string; tone: "warn" | "muted" }[];
  hourPx?: number;
  dayLabel: (day: string) => ReactNode;
  onCreate?: (date: string, start: number) => void;
  onOpen: (key: string) => void;
  onChange?: (key: string, date: string, start: number, end: number) => void;
  onDropRef?: (payload: DragPayload, date: string, start: number) => void;
  ariaLabel: string;
}) {
  const shown = items.filter((i) => days.includes(i.date));
  const start = Math.floor(Math.min(dayStart, ...shown.map((i) => i.start)) / 60) * 60;
  const end = Math.ceil(Math.max(dayEnd, ...shown.map((i) => Math.min(i.end, DAY))) / 60) * 60;
  const hours = Array.from({ length: Math.max(1, (end - start) / 60) }, (_, i) => start + i * 60);
  const px = (m: number) => ((m - start) / 60) * hourPx;
  const [drag, setDrag] = useState<Drag | null>(null);
  const dragRef = useRef<Drag | null>(null);
  const [dropAt, setDropAt] = useState<{ date: string; start: number } | null>(null);
  const cols = `52px repeat(${days.length}, minmax(0,1fr))`;

  // follow the pointer on the window (the block re-renders while it moves)
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const item = items.find((i) => i.key === d.key)!;
      const dm = snap(((e.clientY - d.y0) / hourPx) * 60);
      const moved = d.moved || Math.abs(e.clientY - d.y0) > 4 || Math.abs(e.clientX - d.x0) > 4;
      let next: Drag;
      if (d.mode === "resize") {
        next = { ...d, moved, end: Math.max(item.start + SNAP, item.end + dm) };
      } else {
        const col = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-day]")?.dataset.day ?? d.date;
        const len = item.end - item.start;
        const s = Math.max(0, Math.min(DAY - SNAP, item.start + dm));
        next = { ...d, moved, date: col, start: s, end: s + len };
      }
      dragRef.current = next;
      setDrag(next);
    };
    const up = () => {
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      if (!d) return;
      const item = items.find((i) => i.key === d.key)!;
      if (!d.moved) onOpen(d.key);
      else if (d.date !== item.date || d.start !== item.start || d.end !== item.end) onChange?.(d.key, d.date, d.start, d.end);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    // the listeners are bound once per drag
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drag?.key]);

  const begin = (e: ReactPointerEvent, item: GridItem, mode: Drag["mode"]) => {
    if (e.button !== 0) return;
    if (!item.movable || !onChange) return;
    e.preventDefault();
    e.stopPropagation();
    const d: Drag = { key: item.key, mode, x0: e.clientX, y0: e.clientY, date: item.date, start: item.start, end: item.end, moved: false };
    dragRef.current = d;
    setDrag(d);
  };

  const minuteAt = (e: { clientY: number }, el: HTMLElement) => Math.max(0, Math.min(DAY - SNAP, snap(start + ((e.clientY - el.getBoundingClientRect().top) / hourPx) * 60)));

  return (
    <div className="overflow-x-auto" role="grid" aria-label={ariaLabel}>
      <div style={{ minWidth: days.length > 3 ? days.length * 92 + 52 : undefined }}>
        <div className="sticky top-0 z-20 grid border-b border-line bg-[var(--surface)]" style={{ gridTemplateColumns: cols }} role="row">
          <span />
          {days.map((d) => <div key={d} role="columnheader" className="py-2 text-center">{dayLabel(d)}</div>)}
        </div>

        {allDay.some((a) => days.includes(a.date)) && (
          <div className="grid border-b border-line bg-surface-2/50 text-[11px]" style={{ gridTemplateColumns: cols }}>
            <span className="py-1.5 text-center text-faint">اليوم كله</span>
            {days.map((d) => (
              <div key={d} className="min-h-8 space-y-1 border-s border-line p-1">
                {allDay.filter((a) => a.date === d).map((a) => (
                  <button key={a.key} type="button" onClick={a.onClick} className={cn("flex w-full items-center gap-1 truncate rounded-md bg-surface px-1.5 py-0.5 text-start hover:bg-line", a.done && "text-faint line-through")}>
                    <Icon name={a.icon} className="size-3 shrink-0 text-muted" />
                    <span className="truncate">{a.title}</span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}

        <div className="relative grid" style={{ gridTemplateColumns: cols, height: hours.length * hourPx }}>
          <div className="relative" aria-hidden>
            {hours.map((h, i) => i > 0 && <span key={h} className="absolute end-2 -translate-y-1/2 text-[10px] text-faint tabular-nums" style={{ top: i * hourPx }}>{formatTime(h)}</span>)}
          </div>
          {days.map((d) => {
            const dayItems = shown.filter((i) => i.date === d).map((i) => (drag && drag.key === i.key ? { ...i, date: drag.date, start: drag.start, end: drag.end } : i));
            if (drag && drag.date === d && !dayItems.some((i) => i.key === drag.key)) {
              const it = items.find((i) => i.key === drag.key);
              if (it) dayItems.push({ ...it, date: d, start: drag.start, end: drag.end });
            }
            const visible = dayItems.filter((i) => i.date === d);
            const layout = layoutDay(visible);
            return (
              <div
                key={d}
                data-day={d}
                role="gridcell"
                aria-label={typeof dayLabel(d) === "string" ? (dayLabel(d) as string) : d}
                className={cn("relative border-s border-line", d === today && "bg-accent/[0.035]")}
                onClick={(e) => {
                  if (e.target !== e.currentTarget || !onCreate) return;
                  onCreate(d, Math.floor(minuteAt(e, e.currentTarget) / 30) * 30);
                }}
                onDragOver={(e: DragEvent<HTMLDivElement>) => {
                  if (!onDropRef || !e.dataTransfer.types.includes(DRAG_MIME)) return;
                  e.preventDefault();
                  setDropAt({ date: d, start: minuteAt(e, e.currentTarget) });
                }}
                onDragLeave={() => setDropAt(null)}
                onDrop={(e) => {
                  setDropAt(null);
                  const raw = e.dataTransfer.getData(DRAG_MIME);
                  if (!raw || !onDropRef) return;
                  e.preventDefault();
                  onDropRef(JSON.parse(raw) as DragPayload, d, minuteAt(e, e.currentTarget));
                }}
              >
                {hours.map((h, i) => <span key={h} className="pointer-events-none absolute inset-x-0 border-t border-line/50" style={{ top: i * hourPx }} />)}
                {marks?.(d).filter((m) => m.at >= start && m.at <= end).map((m) => (
                  <span key={m.label} className={cn("pointer-events-none absolute inset-x-0 border-t border-dashed", m.tone === "warn" ? "border-warn/60" : "border-faint/50")} style={{ top: px(m.at) }}>
                    <span className={cn("absolute -top-2 end-1 rounded bg-surface px-1 text-[9px]", m.tone === "warn" ? "text-warn" : "text-faint")}>{m.label}</span>
                  </span>
                ))}
                {dropAt?.date === d && <span className="pointer-events-none absolute inset-x-1 z-10 rounded-md border-2 border-dashed border-accent bg-accent/10" style={{ top: px(dropAt.start), height: hourPx }} />}
                {visible.map((i) => {
                  const pos = layout.get(i) ?? { lane: 0, lanes: 1 };
                  const h = ((Math.min(i.end, DAY) - i.start) / 60) * hourPx;
                  const look = blockStyle(i.color, i.flex, i.status);
                  const dragging = drag?.key === i.key;
                  return (
                    <div
                      key={i.key}
                      className={cn("group absolute overflow-hidden rounded-lg text-[11px] leading-tight shadow-sm transition-shadow", look.className, dragging && "z-30 shadow-lg ring-2 ring-accent", i.conflict && "ring-2 ring-danger/70")}
                      style={{ ...look.style, top: px(i.start) + 1, height: Math.max(h - 2, 18), insetInlineStart: `calc(${(pos.lane / pos.lanes) * 100}% + 2px)`, width: `calc(${100 / pos.lanes}% - 4px)` }}
                    >
                      <button
                        type="button"
                        onPointerDown={(e) => begin(e, i, "move")}
                        // pointer clicks on movable blocks are handled by the drag (no move = open); keyboard clicks have detail 0
                        onClick={(e) => { e.stopPropagation(); if (e.detail === 0 || !i.movable || !onChange) onOpen(i.key); }}
                        aria-label={`${i.continued ? "تتمة " : ""}${i.title} ${formatTime(i.start)}–${formatTime(i.end % DAY)}${i.conflict ? " (تعارض)" : ""}`}
                        className={cn("block size-full px-1.5 py-1 text-start", i.movable && onChange && "cursor-grab touch-none active:cursor-grabbing")}
                      >
                        <span className="flex items-center gap-1 font-medium">
                          {i.icon && <Icon name={i.icon} className="size-3 shrink-0 opacity-80" />}
                          {i.status === "done" && <Icon name="check" className="size-3 shrink-0" />}
                          <span className="truncate">{i.continued ? `↩ ${i.title}` : i.title}</span>
                        </span>
                        {h >= 34 && <span className="block truncate opacity-75 tabular-nums"><bdi dir="ltr">{formatTime(i.start)} – {formatTime(i.end % DAY)}</bdi>{i.sub ? ` · ${i.sub}` : ""}</span>}
                      </button>
                      {i.movable && onChange && !i.continued && (
                        <span
                          onPointerDown={(e) => begin(e, i, "resize")}
                          aria-hidden
                          className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize touch-none opacity-0 group-hover:opacity-100"
                          style={{ background: "linear-gradient(transparent, rgb(0 0 0 / 0.25))" }}
                        />
                      )}
                    </div>
                  );
                })}
                {d === today && nowMin !== undefined && nowMin >= start && nowMin <= end && (
                  <span className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-danger" style={{ top: px(nowMin) }} aria-label="الآن">
                    <span className="absolute -start-1 -top-[5px] size-2 rounded-full bg-danger" />
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
