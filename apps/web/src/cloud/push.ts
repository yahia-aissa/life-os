import { addDays, fireTime, groupSetting, inQuietHours, localDate, reminderMessage, type Kernel, type ReminderPrefs } from "@life-os/kernel";
import { supabase, watchAccount, type Account } from "./client";
import { VAPID_PUBLIC_KEY } from "./config";

/**
 * Server push (standalone build): this device subscribes to Web Push, and
 * the user's upcoming reminders are sent to the server, which delivers them
 * on time to every subscribed device — even when the app is closed.
 * On iPhone this works only once the app is added to the Home Screen.
 */

export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () =>
  window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return (await navigator.serviceWorker.getRegistration()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (!VAPID_PUBLIC_KEY || !("serviceWorker" in navigator)) return "unsupported";
  if (isIos() && !standalone()) return "needs-install";
  if (!("PushManager" in window) || typeof Notification === "undefined") return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

function vapidKey(base64url: string): Uint8Array {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** From a tap: ask permission, subscribe this device and register it with the server. */
export async function enablePush(): Promise<PushState> {
  const state = await pushState();
  if (state === "unsupported" || state === "needs-install") return state;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = (await registration()) ?? (await navigator.serviceWorker.ready);
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: vapidKey(VAPID_PUBLIC_KEY!) as BufferSource }));
  const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
  const sb = await supabase();
  const { error } = await sb.from("push_subscriptions").upsert({
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    user_agent: navigator.userAgent.slice(0, 200),
  });
  if (error) throw error;
  return "on";
}

export async function disablePush() {
  const sub = await (await registration())?.pushManager.getSubscription();
  if (!sub) return;
  const sb = await supabase();
  await sb.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

/** A real reminder through the server, to check the whole path. */
export async function sendTestPush() {
  const sb = await supabase();
  const { error } = await sb.rpc("queue_test_push", { body: "هذا تذكير تجريبي من نظام حياتي ✓" });
  if (error) throw error;
}

/* ---------------- the schedule the server sends from ---------------- */
const DAYS_AHEAD = 3;

/** The next few days of reminders, with the person's settings applied. */
export async function buildSchedule(kernel: Kernel, prefs: ReminderPrefs, now = new Date()) {
  if (!prefs.enabled) return [];
  const groups = kernel.reminderGroups();
  const today = localDate(now);
  const out: { key: string; fire_at: string; body: string; path: string }[] = [];
  for (let d = 0; d < DAYS_AHEAD; d++) {
    for (const r of await kernel.reminders(addDays(today, d))) {
      const g = groups.find((x) => x.key === r.groupKey);
      if (!g) continue;
      const { on, lead } = groupSetting(prefs, g);
      if (!on) continue;
      const at = fireTime(r, lead);
      if (at <= now || inQuietHours(prefs, at)) continue;
      out.push({ key: r.key, fire_at: at.toISOString(), body: reminderMessage(r, lead), path: r.path ?? "/" });
    }
  }
  return out;
}

/** Keeps the server's copy of the schedule current while signed in. */
export function startScheduleUpload(kernel: Kernel, getPrefs: () => ReminderPrefs, onPrefsChange: (l: () => void) => void) {
  let account: Account | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last = "";

  const upload = async () => {
    if (!account || !navigator.onLine) return;
    try {
      const items = await buildSchedule(kernel, getPrefs());
      const json = JSON.stringify(items);
      if (json === last) return;
      const sb = await supabase();
      const { error } = await sb.rpc("replace_schedule", { items });
      if (error) throw error;
      last = json;
    } catch (error) {
      console.warn("[push] schedule upload failed", error);
    }
  };
  const soon = () => { clearTimeout(timer); timer = setTimeout(() => void upload(), 5_000); };

  void watchAccount((a) => { account = a; last = ""; if (a) soon(); });
  onPrefsChange(soon);
  for (const table of kernel.db.tables) {
    table.hook("creating", soon);
    table.hook("updating", soon);
  }
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && soon());
  setInterval(() => void upload(), 30 * 60_000);
}
