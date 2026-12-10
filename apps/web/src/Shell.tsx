import { useKernel } from "@life-os/kernel/react";
import { cn, Icon } from "@life-os/ui";
import { Link, Outlet } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMirrorStatus } from "./cloudMirror";
import { CommandPalette } from "./CommandPalette";
import { useDesktopInstall } from "./desktop";

function useNavItems() {
  const kernel = useKernel();
  return [
    { label: "اليوم", icon: "home", path: "/", moduleId: "core" },
    ...kernel.nav,
  ];
}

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
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-e border-line bg-surface/60 px-3 py-6 md:flex">
        <div className="mb-6 flex items-center gap-3 px-2">
          <div className="grid size-9 place-items-center rounded-xl bg-accent text-on-accent">
            <Icon name="sparkles" className="size-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">نظام حياتي</p>
            <p className="text-[11px] text-muted">Life OS</p>
          </div>
        </div>
        <button type="button" onClick={() => setPalette(true)} className="mb-4 flex h-9 items-center gap-2 rounded-xl border border-line bg-surface px-3 text-xs text-faint transition-colors hover:border-accent/40">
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
              className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              activeProps={{ className: "!bg-accent/10 !text-accent font-semibold" }}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          ))}
        </nav>
        <DesktopInstall />
        <Link
          to="/settings"
          className="flex items-center gap-3 rounded-xl px-3 py-2 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          activeProps={{ className: "!bg-accent/10 !text-accent font-semibold" }}
        >
          <Icon name="settings" />
          الإعدادات
        </Link>
        <StorageStatus />
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-6 md:px-8 md:pb-10 md:pt-8">
        <Outlet />
      </main>

      {/* Bottom navigation on phones */}
      <nav
        className="fixed inset-x-0 bottom-0 z-20 flex justify-around border-t border-line bg-surface/90 px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur md:hidden"
        aria-label="التنقل السفلي"
      >
        {primary.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            activeOptions={{ exact: item.path === "/" }}
            onClick={() => setMore(false)}
            className="flex min-w-14 flex-col items-center gap-1 rounded-xl px-2 py-1 text-[11px] text-muted"
            activeProps={{ className: "!text-accent font-semibold" }}
          >
            <Icon name={item.icon} />
            {item.label}
          </Link>
        ))}
        <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} className={cn("flex min-w-14 flex-col items-center gap-1 rounded-xl px-2 py-1 text-[11px]", more ? "text-accent" : "text-muted")}>
          <Icon name="more" />
          المزيد
        </button>
      </nav>
      {more && (
        <div className="fixed inset-0 z-10 bg-black/20 md:hidden" onClick={() => setMore(false)}>
          <div className="absolute inset-x-3 bottom-20 grid grid-cols-3 gap-2 rounded-3xl border border-line bg-surface p-3 shadow-xl" onClick={(e) => e.stopPropagation()}>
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
    </div>
  );
}

function StorageStatus() {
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
      <button type="button" onClick={install} className="mt-auto mb-2 flex items-center gap-3 rounded-xl border border-accent/30 bg-accent/5 px-3 py-2.5 text-start text-sm text-accent transition-colors hover:bg-accent/10">
        <Icon name="download" />
        <span><b className="block text-[13px]">ثبّت كتطبيق</b><span className="text-[11px] opacity-80">نافذة وأيقونة خاصة على سطح المكتب</span></span>
      </button>
    );
  }
  if (state === "installed" && canOpen) {
    return (
      <button type="button" onClick={open} className="mt-auto mb-2 flex items-center gap-3 rounded-xl px-3 py-2 text-start text-sm text-accent hover:bg-accent/10">
        <Icon name="arrow-out" />
        فتح تطبيق سطح المكتب
      </button>
    );
  }
  return <span className="mt-auto" />;
}
