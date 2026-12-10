import { useSyncExternalStore } from "react";
import { useCapability } from "./platform";

/**
 * Desktop app support (claude.ai `desktop` capability).
 * - In the Claude desktop app, the page can offer "Install as app".
 * - Inside the installed app's own window, it sets its icon and window size.
 * Everywhere else (browser, phone) nothing shows.
 */
type InstallState = "available" | "installed" | "unavailable";

export interface DesktopApi {
  install: {
    state(): Promise<InstallState>;
    request(): Promise<"installed" | "cancelled" | "unavailable" | "failed">;
    open?(): Promise<"opened" | "cancelled" | "unavailable" | "failed">;
  };
  /** present only inside the installed app's window */
  window?: {
    setOptions(o: Record<string, unknown>): Promise<unknown>;
    getOptions(): Promise<{ options: Record<string, unknown> }>;
  };
  app?: { dock: { setIcon(pngDataUrl: string): Promise<unknown> } };
  permissions?: {
    state(name: "notifications"): Promise<DesktopPermissionState>;
    request(names: "notifications"[]): Promise<Record<string, DesktopPermissionState>>;
    manage(): Promise<void>;
  };
  notification?: { show(options: { body: string }): Promise<void> };
}

export type DesktopPermissionState = "granted" | "prompt" | "denied" | "unavailable";

let desktopPromise: Promise<DesktopApi | null> | null = null;
export const getDesktop = () => (desktopPromise ??= useCapability<DesktopApi>("desktop"));

/** The app icon: a rounded amber tile with the Life OS spark (same as the PWA icons), drawn at 256 px. */
export function drawAppIcon(size = 256): string {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const s = size / 256;
  // tile with its own rounded corners (the platform does not round them)
  const r = 56 * s, m = 8 * s, w = size - 2 * m;
  g.beginPath();
  g.roundRect(m, m, w, w, r);
  const bg = g.createLinearGradient(m, m, m + w, m + w);
  bg.addColorStop(0, "#f9c07c");
  bg.addColorStop(1, "#ee8350");
  g.fillStyle = bg;
  g.fill();
  // four-point spark
  const cx = size / 2, cy = size / 2;
  const spark = (x: number, y: number, R: number, k: number) => {
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI / 4) * i - Math.PI / 2;
      const rr = i % 2 === 0 ? R : R * k;
      g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
  };
  g.fillStyle = "#2b1404";
  g.shadowColor = "rgba(120,50,10,0.25)";
  g.shadowBlur = 10 * s;
  g.shadowOffsetY = 4 * s;
  spark(cx - 8 * s, cy + 6 * s, 78 * s, 0.24);
  g.shadowColor = "transparent";
  g.fillStyle = "#fff6e8";
  spark(cx + 58 * s, cy - 60 * s, 26 * s, 0.3);
  return c.toDataURL("image/png");
}

/** Window limits for the installed app. Changing options reloads the window, so they are set only when they differ. */
const WINDOW_OPTIONS = { minWidth: 380, minHeight: 560 };

/** Inside the installed app: give it its own icon and sensible window limits. */
export async function setupDesktopWindow() {
  const desktop = await getDesktop();
  if (!desktop?.window || !desktop.app) return;
  desktop.app.dock.setIcon(drawAppIcon()).catch((e) => console.warn("[desktop] icon", e));
  try {
    const { options } = await desktop.window.getOptions();
    const same = Object.entries(WINDOW_OPTIONS).every(([k, v]) => options?.[k] === v);
    if (!same) await desktop.window.setOptions(WINDOW_OPTIONS);
  } catch (e) {
    console.warn("[desktop] window", e);
  }
}

/** Shared install state, so the sidebar and Settings agree after an install. */
let installState: InstallState | "inside" | null = null;
let api: DesktopApi | null = null;
let started = false;
const listeners = new Set<() => void>();
const setInstallState = (s: typeof installState) => {
  installState = s;
  listeners.forEach((l) => l());
};
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!started) {
    started = true;
    void getDesktop().then(async (d) => {
      if (!d) return;
      api = d;
      if (d.window) return setInstallState("inside");
      setInstallState(await d.install.state().catch(() => "unavailable" as const));
    });
  }
  return () => listeners.delete(listener);
}

/** For the install button: null while unknown or when not on claude.ai. */
export function useDesktopInstall() {
  const state = useSyncExternalStore(subscribe, () => installState, () => null);
  const install = async () => {
    if (!api) return;
    const r = await api.install.request().catch(() => "failed" as const);
    if (r === "installed") setInstallState("installed");
  };
  const open = async () => {
    await api?.install.open?.().catch(() => undefined);
  };
  return { state, install, open, canOpen: !!api?.install.open };
}
