import type { BaseEntity } from "@life-os/kernel";

export const MODULE_ID = "calendar";
export const EVENT_ENTITY = "event";

export type Repeat = { type: "none" } | { type: "daily" } | { type: "weekly"; days: number[] };

export interface CalendarEvent extends BaseEntity {
  title: string;
  /** local day of the (first) occurrence */
  date: string;
  /** minutes since midnight; null = all-day */
  start: number | null;
  end: number | null;
  /** event = appointment; block = time reserved for focused work on something */
  kind: "event" | "block";
  notes: string;
  repeat: Repeat;
  /** last day a repeating event occurs (inclusive), null = forever */
  until: string | null;
}

export interface CalendarSettings extends BaseEntity {
  cityId: string;
  showPrayers: boolean;
  dayStart: number;
  dayEnd: number;
}

export interface Occurrence {
  event: CalendarEvent;
  date: string;
}

declare module "@life-os/kernel" {
  interface KernelEvents {
    "calendar.event.saved": { eventId: string; title: string; date: string };
  }
}
