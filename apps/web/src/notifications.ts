import { addDays, dueReminders, localDate, reminderMessage, type Kernel, type ReminderPrefs } from "@life-os/kernel";
import { useSyncExternalStore } from "react";
import { getDesktop, type DesktopPermissionState } from "./desktop";
import { HOSTED } from "./platform";

/**
 * Reminders → notifications. Modules say *what* is due (kernel.reminders);
 * this file decides *how* it reaches the person:
 *  - installed desktop app: system notification (needs the "notifications" permission)
 *  - plain web build: the browser's Notification API
 *  - otherwise, or when not allowed: an in-app toast while the app is open.
 * Settings are per device (localStorage): a laptop and a phone can differ.
 */

/* ---------------- small external stores ---------------- */
function store<T>(initial: T) {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set(next: T) {
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

const storage = {
  read<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  write(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage unavailable: keep in memory only */
    }
  },
};

/* ---------------- preferences ---------------- */
const PREFS_KEY = "lifeos.reminders.prefs";
const PREFS_AT_KEY = "lifeos.reminders.prefsAt";
const prefsStore = store<ReminderPrefs>(storage.read(PREFS_KEY, { enabled: true, groups: {} }));
let prefsAt: string = storage.read(PREFS_AT_KEY, "1970-01-01T00:00:00.000Z");

function savePrefs(next: ReminderPrefs, at: string) {
  prefsAt = at;
  prefsStore.set(next);
  storage.write(PREFS_KEY, next);
  storage.write(PREFS_AT_KEY, at);
}

export function useReminderPrefs(): [ReminderPrefs, (next: ReminderPrefs) => void] {
  const prefs = useSyncExternalStore(prefsStore.subscribe, prefsStore.get, prefsStore.get);
  return [prefs, (next) => savePrefs(next, new Date().toISOString())];
}

export const getReminderPrefs = () => prefsStore.get();
export const onReminderPrefsChange = (l: () => void) => { prefsStore.subscribe(l); };

/** The reminder settings follow the person across devices when cloud sync is on. */
export const reminderPrefsSetting = {
  id: "reminders",
  read: () => ({ value: prefsStore.get() as unknown, updatedAt: prefsAt }),
  write: (value: unknown, updatedAt: string) => savePrefs(value as ReminderPrefs, updatedAt),
  subscribe: (l: () => void) => prefsStore.subscribe(l),
};

/* ---------------- in-app toasts ---------------- */
export interface Toast { id: number; text: string; path?: string }
const toastStore = store<Toast[]>([]);
let toastId = 0;

export function showToast(text: string, path?: string) {
  const toast = { id: ++toastId, text, path };
  toastStore.set([...toastStore.get().slice(-2), toast]);
  setTimeout(() => dismissToast(toast.id), 20_000);
}
export function dismissToast(id: number) {
  toastStore.set(toastStore.get().filter((t) => t.id !== id));
}
export const useToasts = () => useSyncExternalStore(toastStore.subscribe, toastStore.get, toastStore.get);

/* ---------------- system notifications ---------------- */
export type OsChannel = "desktop" | "web" | "push" | "none";
export interface OsStatus { channel: OsChannel; state: DesktopPermissionState | "needs-install" }

/**
 * Server push (standalone build): reminders come from the server to every
 * device, even closed. Registered by the cloud layer; `delivering()` is true
 * when the server is sending this device's reminders (then the local timer stays quiet).
 */
export interface PushChannel {
  state(): Promise<"unsupported" | "needs-install" | "denied" | "off" | "on">;
  enable(): Promise<unknown>;
  test(): Promise<void>;
  delivering(): boolean;
}
let pushChannel: PushChannel | null = null;
export function registerPushChannel(c: PushChannel) {
  pushChannel = c;
  void refreshOsStatus();
}

async function channel(): Promise<OsChannel> {
  if (pushChannel && (await pushChannel.state()) !== "unsupported") return "push";
  const d = await getDesktop();
  if (d?.notification && d.permissions) return "desktop";
  if (!HOSTED && typeof Notification !== "undefined") return "web";
  return "none";
}

export async function osStatus(): Promise<OsStatus> {
  const c = await channel();
  if (c === "desktop") {
    const d = (await getDesktop())!;
    return { channel: c, state: await d.permissions!.state("notifications").catch(() => "unavailable" as const) };
  }
  if (c === "web") {
    const p = Notification.permission;
    return { channel: c, state: p === "default" ? "prompt" : p };
  }
  if (c === "push") {
    const p = await pushChannel!.state();
    return { channel: c, state: p === "on" ? "granted" : p === "off" ? "prompt" : p === "denied" ? "denied" : p === "needs-install" ? "needs-install" : "unavailable" };
  }
  return { channel: c, state: "unavailable" };
}

const statusStore = store<OsStatus | null>(null);
export async function refreshOsStatus() {
  statusStore.set(await osStatus());
}
export function useOsStatus() {
  return useSyncExternalStore(statusStore.subscribe, statusStore.get, statusStore.get);
}

/** Call from a click: asks the system for permission. */
export async function requestOsPermission() {
  const c = await channel();
  if (c === "push") await pushChannel!.enable().catch((e) => console.warn("[reminders] push", e));
  else if (c === "desktop") await (await getDesktop())!.permissions!.request(["notifications"]).catch(() => undefined);
  else if (c === "web") await Notification.requestPermission().catch(() => undefined);
  await refreshOsStatus();
}

/** Call from a click: opens the desktop app's permissions dialog. */
export async function manageOsPermission() {
  await (await getDesktop())?.permissions?.manage().catch(() => undefined);
  await refreshOsStatus();
}

let navigateTo: (path: string) => void = () => {};

/** "أرسل تذكيراً تجريبياً": through the server when it delivers here, else right away. */
export async function sendTestReminder(): Promise<"server" | "local"> {
  if (pushChannel?.delivering()) {
    await pushChannel.test();
    return "server";
  }
  await deliver("هذا تذكير تجريبي من نظام حياتي ✓", "/settings");
  return "local";
}

/** System notification when allowed, otherwise an in-app toast. */
export async function deliver(text: string, path?: string) {
  const s = await osStatus();
  if (s.state === "granted") {
    try {
      if (s.channel === "desktop") {
        await (await getDesktop())!.notification!.show({ body: text.slice(0, 300) });
        return;
      }
      if (s.channel === "web") {
        const n = new Notification("نظام حياتي", { body: text, lang: "ar", dir: "rtl" });
        n.onclick = () => { window.focus(); if (path) navigateTo(path); };
        return;
      }
    } catch (error) {
      console.warn("[reminders] system notification failed", error);
    }
  }
  showToast(text, path);
}

/* ---------------- scheduler ---------------- */
const DELIVERED_KEY = "lifeos.reminders.delivered";
const TICK = 20_000;
/** after sleep, don't flood: only catch up on the last few minutes */
const MAX_CATCH_UP = 10 * 60_000;

let started = false;

export function startReminders(kernel: Kernel, navigate: (path: string) => void) {
  if (started) return;
  started = true;
  navigateTo = navigate;
  void refreshOsStatus();

  const delivered = new Set<string>(storage.read<string[]>(DELIVERED_KEY, []));
  let last = Date.now() - 60_000;
  let cache: { at: number; items: Awaited<ReturnType<Kernel["reminders"]>> } | null = null;

  const tick = async () => {
    const now = Date.now();
    if (!cache || now - cache.at > 60_000) {
      const today = localDate();
      const [a, b] = await Promise.all([kernel.reminders(today), kernel.reminders(addDays(today, 1))]);
      cache = { at: now, items: [...a, ...b] };
    }
    const groups = kernel.reminderGroups();
    const due = pushChannel?.delivering()
      ? []
      : dueReminders(cache.items, prefsStore.get(), groups, new Date(Math.max(last, now - MAX_CATCH_UP)), new Date(now), delivered);
    last = now;
    for (const { reminder, lead } of due) {
      delivered.add(reminder.key);
      await deliver(reminderMessage(reminder, lead), reminder.path);
    }
    if (due.length) {
      // keep only recent keys (they embed their date)
      const keep = [localDate(), addDays(localDate(), 1)];
      for (const k of delivered) if (!keep.some((d) => k.endsWith(d))) delivered.delete(k);
      storage.write(DELIVERED_KEY, [...delivered]);
    }
  };

  const run = () => void tick().catch((error) => console.warn("[reminders] tick failed", error));
  run();
  setInterval(run, TICK);
  // re-check permission when the person comes back to the window
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void refreshOsStatus());
}
