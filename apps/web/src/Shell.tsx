import { useKernel } from "@life-os/kernel/react";
import { cn, Icon } from "@life-os/ui";
import { Link, Outlet } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMirrorStatus } from "./cloudMirror";
import { CommandPalette } from "./CommandPalette";
import { useDesktopInstall } from "./desktop";
import { CLOUD } from "./cloud/config";
import { useSyncStatus } from "./cloud/sync";
import { dismissToast, requestOsPermission, useOsStatus, useReminderPrefs, useToasts } from "./notifications";

function useNavItems() {
  const kernel = useKernel();
  return [
    { label: "اليوم", icon: "home", path: "/", moduleId: "core" },
    ...kernel.nav,
  ];
}

const NAV_LINK = "flex items-center gap-3 rounded-2xl px-3 py-2.5 text-[13.5px] text-muted transition-colors hover:bg-surface-2 hover:text-ink";
const NAV_ACTIVE = "!bg-[image:var(--grad-accent)] !text-on-grad font-semibold shadow-[0_10px_28px_-12px_rgb(238_131_80/0.85)]";

/** Items shown in the phone's bottom bar (the rest live under "المزيد"). */
const MOBILE_PRIMARY = ["/", "/tasks", "/habits", "/journal"];

export function Shell() {
  const items = useNavItems();
  const [palette, setPalette] = useState(false);
  const [more, setMore] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const primary = items.filter((i) => MOBILE_PRIMARY.includes(i.path));
  const secondary = [...items.filter((i) => !MOBILE_PRIMARY.includes(i.path)), { label: "الإعدادات", icon: "settings", path: "/settings", moduleId: "core" }];

  return (
    <div className="flex min-h-dvh">
      {/* Sidebar — sits on the start (right) side in RTL */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-line bg-[var(--sidebar)] px-4 py-6 backdrop-blur-2xl md:flex">
        <div className="mb-7 flex items-center gap-3 px-1">
          <div className="grid size-10 place-items-center rounded-2xl bg-[image:var(--grad-accent)] text-on-grad shadow-[0_10px_30px_-10px_rgb(238_131_80/0.9)]">
            <Icon name="sparkles" className="size-5" />
          </div>
          <div>
            <p className="font-display text-[15px] font-semibold leading-tight">نظام حياتي</p>
            <p className="text-[11px] text-faint">Life OS</p>
          </div>
        </div>
        <button type="button" onClick={() => setPalette(true)} className="mb-5 flex h-10 items-center gap-2 rounded-2xl border border-line bg-field px-3 text-xs text-faint transition-colors hover:border-accent/40">
          <Icon name="search" className="size-4" />
          <span className="flex-1 text-start">بحث أو انتقال…</span>
          <kbd className="rounded bg-surface-2 px-1.5 text-[10px]">Ctrl K</kbd>
        </button>
        <nav className="flex flex-col gap-0.5 overflow-y-auto" aria-label="التنقل الرئيسي">
          {items.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              activeOptions={{ exact: item.path === "/" }}
              className={NAV_LINK}
              activeProps={{ className: NAV_ACTIVE }}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="mt-auto space-y-2 pb-2 pt-4">
          <NotificationNudge />
          <DesktopInstall />
        </div>
        <Link
          to="/settings"
          className={NAV_LINK}
          activeProps={{ className: NAV_ACTIVE }}
        >
          <Icon name="settings" />
          الإعدادات
        </Link>
        <StorageStatus />
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-32 pt-6 md:px-10 md:pb-12 md:pt-9">
        <Outlet />
      </main>

      {/* Bottom navigation on phones */}
      <nav
        className="glass fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-20 flex justify-around rounded-[26px] border border-line px-2 py-2 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.9)] md:hidden"
        aria-label="التنقل السفلي"
      >
        {primary.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            activeOptions={{ exact: item.path === "/" }}
            onClick={() => setMore(false)}
            className="flex min-w-14 flex-col items-center gap-1 rounded-2xl px-2 py-1.5 text-[11px] text-muted"
            activeProps={{ className: "!bg-accent/15 !text-accent font-semibold" }}
          >
            <Icon name={item.icon} />
            {item.label}
          </Link>
        ))}
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className={cn("flex min-w-14 flex-col items-center gap-1 rounded-2xl px-2 py-1.5 text-[11px]", more ? "bg-accent/15 text-accent" : "text-muted")}>
          <Icon name="more" />
          المزيد
        </button>
      </nav>
      {more && (
        <div className="fixed inset-0 z-10 bg-black/40 backdrop-blur-[2px] md:hidden" onClick={() => setMore(false)}>
          <div className="glass absolute inset-x-3 bottom-24 grid grid-cols-3 gap-2 rounded-3xl border border-line p-3 shadow-[0_30px_70px_-20px_rgb(0_0_0/0.9)]" onClick={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => { setMore(false); setPalette(true); }} className="flex flex-col items-center gap-1.5 rounded-2xl p-3 text-xs text-muted hover:bg-surface-2">
              <Icon name="search" />بحث
            </button>
            {secondary.map((item) => (
              <Link key={item.path} to={item.path} onClick={() => setMore(false)} className="flex flex-col items-center gap-1.5 rounded-2xl p-3 text-xs text-muted hover:bg-surface-2" activeProps={{ className: "!text-accent !bg-accent/10" }}>
                <Icon name={item.icon} />
                {item.label}
              </Link>
            ))}
          </div>
        </div>
      )}
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Toasts />
    </div>
  );
}

function StorageStatus() {
  return CLOUD ? <CloudStatus /> : <MirrorStatus />;
}

function CloudStatus() {
  const { status } = useSyncStatus();
  const text = {
    off: "بياناتك على هذا الجهاز وتعمل دون اتصال.",
    "signed-out": "على هذا الجهاز فقط. سجّل الدخول من الإعدادات للمزامنة.",
    syncing: "يزامن…",
    synced: "متزامن مع أجهزتك ✓",
    offline: "دون اتصال — تُزامَن التغييرات لاحقاً",
    error: "تعذّرت المزامنة — ستُعاد المحاولة",
  }[status];
  return <p className={cn("mt-2 px-3 text-[11px] leading-relaxed", status === "error" ? "text-warn" : "text-faint")} role="status">{text}</p>;
}

function MirrorStatus() {
  const [status] = useMirrorStatus();
  const text = {
    off: "بياناتك على هذا الجهاز وتعمل دون اتصال.",
    connecting: "يتصل بحسابك…",
    synced: "محفوظ على الجهاز وفي حسابك ✓",
    saving: "يحفظ في حسابك…",
    error: "محفوظ على الجهاز فقط — تعذّر الحفظ في الحساب",
  }[status];
  return <p className={cn("mt-2 px-3 text-[11px] leading-relaxed", status === "error" ? "text-warn" : "text-faint")} role="status">{text}</p>;
}

/** "Install as desktop app" — shown only where the Claude desktop app offers it. */
function DesktopInstall() {
  const { state, install, open, canOpen } = useDesktopInstall();
  if (state === "available") {
    return (
      <button type="button" onClick={install} className="flex w-full items-center gap-3 rounded-2xl border border-accent/30 bg-accent/5 px-3 py-2.5 text-start text-sm text-accent transition-colors hover:bg-accent/10">
        <Icon name="download" />
        <span><b className="block text-[13px]">ثبّت كتطبيق</b><span className="text-[11px] opacity-80">نافذة وأيقونة خاصة على سطح المكتب</span></span>
      </button>
    );
  }
  if (state === "installed" && canOpen) {
    return (
      <button type="button" onClick={open} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2 text-start text-sm text-accent hover:bg-accent/10">
        <Icon name="arrow-out" />
        فتح تطبيق سطح المكتب
      </button>
    );
  }
  return null;
}

/** Reminders that arrive while the app is open and system notifications aren't allowed. */
function Toasts() {
  const toasts = useToasts();
  if (toasts.length === 0) return null;
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-28 z-40 flex flex-col items-end gap-2 md:inset-x-auto md:bottom-6 md:end-6 md:w-96" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} role="status" className="glass pointer-events-auto flex w-full items-start gap-3 rounded-2xl border border-line p-3.5 shadow-[0_24px_60px_-20px_rgb(0_0_0/0.7)]">
          <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-[image:var(--grad-accent)] text-on-grad"><Icon name="bell" className="size-[18px]" /></span>
          <p className="min-w-0 flex-1 pt-1.5 text-sm leading-relaxed">{t.text}</p>
          <div className="flex shrink-0 items-center gap-1">
            {t.path && (
              <Link to={t.path} onClick={() => dismissToast(t.id)} className="rounded-lg px-2 py-1 text-xs font-medium text-accent hover:bg-surface-2">فتح</Link>
            )}
            <button type="button" onClick={() => dismissToast(t.id)} aria-label="إغلاق التذكير" className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-ink"><Icon name="close" className="size-4" /></button>
          </div>
        </div>
      ))}
    </div>
  );
}

/** In the desktop app, after an update the system asks again: offer the one click here. */
function NotificationNudge() {
  const os = useOsStatus();
  const [prefs] = useReminderPrefs();
  if (!prefs.enabled || os?.channel !== "desktop" || os.state !== "prompt") return null;
  return (
    <button type="button" onClick={() => void requestOsPermission()} className="flex w-full items-center gap-3 rounded-2xl border border-accent/30 bg-accent/10 px-3 py-2.5 text-start text-sm text-accent transition-colors hover:bg-accent/15">
      <Icon name="bell" />
      <span><b className="block text-[13px]">فعّل إشعارات التذكير</b><span className="text-[11px] opacity-80">للصلاة والمواعيد وملخص المهام</span></span>
    </button>
  );
}
