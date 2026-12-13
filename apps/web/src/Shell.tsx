import { findActive } from "@life-os/kernel";
import { AppLink, useKernel, useLocationHref } from "@life-os/kernel/react";
import { cn, Icon } from "@life-os/ui";
import { Link, Outlet } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMirrorStatus } from "./cloudMirror";
import { CommandPalette } from "./CommandPalette";
import { useDesktopInstall } from "./desktop";
import { CLOUD } from "./cloud/config";
import { useSyncStatus } from "./cloud/sync";
import { NavContent, useTip } from "./nav/NavContent";
import { setNavPrefs, useNavPrefs, useWideScreen } from "./nav/prefs";
import { dismissToast, requestOsPermission, useOsStatus, useReminderPrefs, useToasts } from "./notifications";

/** Pages kept in the phone's bottom bar (registry ids); everything else is in the menu. */
const MOBILE_PRIMARY = ["today", "tasks", "habits", "journal"];

export function Shell() {
  const kernel = useKernel();
  const href = useLocationHref();
  const [palette, setPalette] = useState(false);
  const [menu, setMenu] = useState(false);
  const [prefs, setPrefs] = useNavPrefs();
  const wide = useWideScreen();
  const compact = prefs.compact ?? !wide;
  const [tip, tipNode] = useTip();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        setNavPrefs({ compact: !compact });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [compact]);

  // leaving a page closes the phone menu
  useEffect(() => {
    setMenu(false);
  }, [href]);

  const primary = MOBILE_PRIMARY.map((id) => kernel.nav.find((e) => e.id === id)).filter((e) => !!e);
  const { entry: active } = findActive([...kernel.nav], href);
  const extras = (
    <>
      <NotificationNudge />
      <DesktopInstall />
    </>
  );

  return (
    <div className="flex min-h-dvh">
      {/* Sidebar — on the start (right) side in RTL */}
      <aside
        className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-line bg-[var(--sidebar)] py-5 backdrop-blur-2xl transition-[width] duration-200 ease-out motion-reduce:transition-none md:flex", compact ? "w-[76px] px-3" : "w-64 px-4")}
        aria-label="الشريط الجانبي"
      >
        <NavContent
          compact={compact}
          tip={tip}
          onSearch={() => setPalette(true)}
          top={
            <div className={cn("mb-4 flex items-center gap-3 px-1", compact && "flex-col gap-2 px-0")}>
              <div className="grid size-10 shrink-0 place-items-center rounded-2xl bg-[image:var(--grad-accent)] text-on-grad shadow-[0_10px_30px_-10px_rgb(238_131_80/0.9)]">
                <Icon name="sparkles" className="size-5" />
              </div>
              {!compact && (
                <div className="min-w-0 flex-1">
                  <p className="font-display text-[15px] font-semibold leading-tight">نظام حياتي</p>
                  <p className="text-[11px] text-faint">Life OS</p>
                </div>
              )}
              <button
                type="button"
                onClick={() => setPrefs({ compact: !compact })}
                aria-label={compact ? "توسيع الشريط الجانبي" : "تصغير الشريط الجانبي"}
                aria-expanded={!compact}
                title={`${compact ? "توسيع" : "تصغير"} الشريط الجانبي (Ctrl \\)`}
                className="grid size-8 place-items-center rounded-xl text-faint outline-none transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50"
              >
                <Icon name={compact ? "sidebar-expand" : "sidebar-collapse"} className="size-[18px]" />
              </button>
            </div>
          }
          footer={
            <>
              {!compact && extras}
            </>
          }
        />
        {!compact && <StorageStatus />}
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-32 pt-6 md:px-10 md:pb-12 md:pt-9">
        <Outlet />
      </main>

      {/* Phones: bottom bar for the daily pages + a side menu with everything */}
      <nav
        className="glass fixed inset-x-3 bottom-[max(env(safe-area-inset-bottom),0.75rem)] z-20 flex justify-around rounded-[26px] border border-line px-2 py-2 shadow-[0_20px_50px_-20px_rgb(0_0_0/0.9)] md:hidden"
        aria-label="التنقل السفلي"
      >
        {primary.map((item) => (
          <AppLink
            key={item.id}
            to={item.path}
            aria-current={active?.id === item.id ? "page" : undefined}
            className={cn("flex min-w-14 flex-col items-center gap-1 rounded-2xl px-2 py-1.5 text-[11px] text-muted", active?.id === item.id && "bg-accent/15 font-semibold text-accent")}
          >
            <Icon name={item.icon} />
            {item.label}
          </AppLink>
        ))}
        <button
          type="button"
          onClick={() => setMenu(true)}
          aria-expanded={menu}
          aria-controls="mobile-menu"
          className={cn("flex min-w-14 flex-col items-center gap-1 rounded-2xl px-2 py-1.5 text-[11px]", menu || (active && !MOBILE_PRIMARY.includes(active.id)) ? "bg-accent/15 text-accent" : "text-muted")}
        >
          <Icon name="menu" />
          القائمة
        </button>
      </nav>
      {menu && <MobileMenu onClose={() => setMenu(false)} onSearch={() => { setMenu(false); setPalette(true); }} extras={extras} />}
      {tipNode}
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Toasts />
    </div>
  );
}

/** The phone's side menu: the same navigation content as the sidebar. */
function MobileMenu({ onClose, onSearch, extras }: { onClose: () => void; onSearch: () => void; extras: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    panel.current?.querySelector<HTMLElement>("[data-nav-item]")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-30 bg-black/45 backdrop-blur-[2px] md:hidden" onClick={onClose}>
      <div
        ref={panel}
        id="mobile-menu"
        role="dialog"
        aria-modal="true"
        aria-label="القائمة"
        onClick={(e) => e.stopPropagation()}
        className="glass absolute inset-y-0 start-0 flex w-[86%] max-w-xs flex-col border-e border-line px-4 pb-[max(env(safe-area-inset-bottom),1rem)] pt-5 shadow-[0_30px_70px_-20px_rgb(0_0_0/0.9)] motion-safe:animate-[lifeos-slide-in_200ms_ease-out]"
      >
        <NavContent
          compact={false}
          onNavigate={onClose}
          onSearch={onSearch}
          top={
            <div className="mb-3 flex items-center gap-3 px-1">
              <div className="grid size-9 place-items-center rounded-2xl bg-[image:var(--grad-accent)] text-on-grad"><Icon name="sparkles" className="size-[18px]" /></div>
              <p className="flex-1 font-display text-[15px] font-semibold">نظام حياتي</p>
              <button type="button" onClick={onClose} aria-label="إغلاق القائمة" className="grid size-8 place-items-center rounded-xl text-muted hover:bg-surface-2 hover:text-ink"><Icon name="close" className="size-4" /></button>
            </div>
          }
          footer={extras}
        />
        <StorageStatus />
      </div>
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
