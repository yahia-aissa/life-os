import { useKernel } from "@life-os/kernel/react";
import { cn, Icon } from "@life-os/ui";
import { Link, Outlet } from "@tanstack/react-router";

function useNavItems() {
  const kernel = useKernel();
  return [
    { label: "اليوم", icon: "home", path: "/", moduleId: "core" },
    ...kernel.nav,
    { label: "الإعدادات", icon: "settings", path: "/settings", moduleId: "core" },
  ];
}

export function Shell() {
  const items = useNavItems();

  return (
    <div className="flex min-h-dvh">
      {/* Sidebar — sits on the start (right) side in RTL */}
      <aside className="sticky top-0 hidden h-dvh w-64 shrink-0 flex-col border-e border-line bg-surface/60 px-4 py-6 md:flex">
        <div className="mb-8 flex items-center gap-3 px-2">
          <div className="grid size-9 place-items-center rounded-xl bg-accent text-on-accent">
            <Icon name="sparkles" className="size-5" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">نظام حياتي</p>
            <p className="text-[11px] text-muted">Life OS</p>
          </div>
        </div>
        <nav className="flex flex-col gap-1" aria-label="التنقل الرئيسي">
          {items.map((item) => (
            <Link
              key={item.path}
              to={item.path}
              activeOptions={{ exact: item.path === "/" }}
              className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-muted transition-colors hover:bg-surface-2 hover:text-ink"
              activeProps={{ className: "!bg-accent/10 !text-accent font-semibold" }}
            >
              <Icon name={item.icon} />
              {item.label}
            </Link>
          ))}
        </nav>
        <p className="mt-auto px-2 text-[11px] leading-relaxed text-faint">
          بياناتك محفوظة على هذا الجهاز وتعمل دون اتصال.
        </p>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-28 pt-6 md:px-10 md:pb-10 md:pt-10">
        <Outlet />
      </main>

      {/* Bottom navigation on phones */}
      <nav
        className="fixed inset-x-0 bottom-0 z-10 flex justify-around border-t border-line bg-surface/90 px-2 pb-[max(env(safe-area-inset-bottom),0.5rem)] pt-2 backdrop-blur md:hidden"
        aria-label="التنقل السفلي"
      >
        {items.map((item) => (
          <Link
            key={item.path}
            to={item.path}
            activeOptions={{ exact: item.path === "/" }}
            className={cn("flex min-w-16 flex-col items-center gap-1 rounded-xl px-3 py-1 text-[11px] text-muted")}
            activeProps={{ className: "!text-accent font-semibold" }}
          >
            <Icon name={item.icon} />
            {item.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
