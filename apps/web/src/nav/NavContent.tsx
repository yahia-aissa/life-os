import { findActive, groupNav, type NavEntry } from "@life-os/kernel";
import { AppLink, useKernel, useLocationHref } from "@life-os/kernel/react";
import { cn, Icon } from "@life-os/ui";
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { useNavPrefs } from "./prefs";
import { QuickAccess } from "./QuickAccess";

/** Shared by the desktop sidebar and the phone menu: one registry, one markup. */
export interface TipApi {
  show: (label: string, el: HTMLElement) => void;
  hide: () => void;
}

const LINK = "group/link relative flex items-center gap-3 rounded-2xl px-3 py-2 text-[13.5px] text-muted outline-none transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50";
const ACTIVE = "!bg-[image:var(--grad-accent)] !text-on-grad font-semibold shadow-[0_10px_28px_-12px_rgb(238_131_80/0.85)]";

export function NavLinkItem({ to, icon, label, active, compact, tip, onNavigate, className, children }: { to: string; icon: string; label: string; active: boolean; compact: boolean; tip?: TipApi; onNavigate?: () => void; className?: string; children?: ReactNode }) {
  return (
    <AppLink
      to={to}
      data-nav-item=""
      aria-current={active ? "page" : undefined}
      aria-label={compact ? label : undefined}
      onClick={onNavigate}
      onMouseEnter={compact && tip ? (e) => tip.show(label, e.currentTarget) : undefined}
      onMouseLeave={compact ? tip?.hide : undefined}
      onFocus={compact && tip ? (e) => tip.show(label, e.currentTarget) : undefined}
      onBlur={compact ? tip?.hide : undefined}
      className={cn(LINK, compact && "justify-center px-0", active && ACTIVE, className)}
    >
      <Icon name={icon} className="size-[19px]" />
      {!compact && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!compact && children}
    </AppLink>
  );
}

/** Arrow keys move between links (Home/End to the ends); Tab keeps its usual order. */
function onNavKeys(e: KeyboardEvent<HTMLElement>) {
  const target = e.target as HTMLElement;
  if (!target.hasAttribute("data-nav-item") && !target.hasAttribute("data-nav-group")) return;
  const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
  if (!keys.includes(e.key)) return;
  const all = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-nav-item],[data-nav-group]")].filter((el) => el.offsetParent !== null);
  const i = all.indexOf(target);
  const next = e.key === "Home" ? all[0] : e.key === "End" ? all.at(-1) : all[i + (e.key === "ArrowDown" ? 1 : -1)];
  if (next) {
    e.preventDefault();
    next.focus();
  }
}

export function NavContent({ compact, onNavigate, onSearch, top, footer, tip }: { compact: boolean; onNavigate?: () => void; onSearch: () => void; top: ReactNode; footer?: ReactNode; tip?: TipApi }) {
  const kernel = useKernel();
  const href = useLocationHref();
  const [prefs, setPrefs] = useNavPrefs();
  const { entry: activeEntry, child: activeChild } = findActive([...kernel.nav], href);
  const groups = groupNav([...kernel.nav]);
  const home = groups.find((g) => g.id === "home")?.entries ?? [];
  const system = groups.find((g) => g.id === "system")?.entries ?? [];
  const middle = groups.filter((g) => g.id !== "home" && g.id !== "system");

  const toggleGroup = (id: string) => {
    const closed = prefs.closedGroups.includes(id);
    setPrefs({ closedGroups: closed ? prefs.closedGroups.filter((g) => g !== id) : [...prefs.closedGroups, id] });
  };

  const entryLink = (e: NavEntry) => {
    const active = activeEntry?.id === e.id;
    return (
      <li key={e.id}>
        <NavLinkItem to={e.path} icon={e.icon} label={e.label} active={active} compact={compact} tip={tip} onNavigate={onNavigate} />
        {/* sections of the open page, so the person sees where they are inside it */}
        {active && !compact && e.children.length > 1 && (
          <ul className="mb-1 mt-0.5 space-y-px border-s border-line/70 pb-0.5 ms-[22px] ps-2" aria-label={`أقسام ${e.label}`}>
            {e.children.map((c) => {
              const on = activeChild?.id === c.id;
              return (
                <li key={c.id}>
                  <AppLink
                    to={c.path}
                    data-nav-item=""
                    aria-current={on ? "page" : undefined}
                    onClick={onNavigate}
                    className={cn("block truncate rounded-xl px-2.5 py-1.5 text-[12.5px] outline-none transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50", on ? "bg-accent/12 font-semibold text-accent" : "text-muted")}
                  >
                    {c.label}
                  </AppLink>
                </li>
              );
            })}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={onNavKeys}>
      {/* top: fixed */}
      <div className="shrink-0 space-y-1 pb-2">
        {top}
        <button
          type="button"
          onClick={onSearch}
          data-nav-item=""
          aria-label="بحث أو انتقال (Ctrl K)"
          onMouseEnter={compact && tip ? (e) => tip.show("بحث أو انتقال · Ctrl K", e.currentTarget) : undefined}
          onMouseLeave={compact ? tip?.hide : undefined}
          className={cn("mb-2 flex h-10 w-full items-center gap-2 rounded-2xl border border-line bg-field px-3 text-xs text-faint outline-none transition-colors hover:border-accent/40 focus-visible:ring-2 focus-visible:ring-accent/50", compact && "justify-center px-0")}
        >
          <Icon name="search" className="size-4" />
          {!compact && (
            <>
              <span className="flex-1 text-start">بحث أو انتقال…</span>
              <kbd className="rounded bg-surface-2 px-1.5 text-[10px]">Ctrl K</kbd>
            </>
          )}
        </button>
        <ul>{home.map(entryLink)}</ul>
      </div>

      {/* middle: scrolls */}
      <nav className="-mx-2 min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-2 [scrollbar-width:thin]" aria-label="التنقل الرئيسي">
        <QuickAccess compact={compact} tip={tip} onNavigate={onNavigate} activeHref={href} />
        {middle.map((g) => {
          const closed = !compact && prefs.closedGroups.includes(g.id);
          const hasActive = g.entries.some((e) => e.id === activeEntry?.id);
          return (
            <section key={g.id} className="mt-3 first:mt-1" aria-labelledby={`nav-group-${g.id}`}>
              {compact ? (
                <div className="mx-3 mb-2 mt-1 h-px bg-line" role="separator" aria-hidden id={`nav-group-${g.id}`} />
              ) : (
                <button
                  type="button"
                  id={`nav-group-${g.id}`}
                  data-nav-group=""
                  aria-expanded={!closed}
                  aria-controls={`nav-list-${g.id}`}
                  onClick={() => toggleGroup(g.id)}
                  className="group/g flex w-full items-center gap-2 rounded-lg px-3 py-1 text-[11px] font-semibold tracking-wide text-faint outline-none transition-colors hover:text-muted focus-visible:ring-2 focus-visible:ring-accent/50"
                >
                  <span className={cn("flex-1 text-start", closed && hasActive && "text-accent")}>{g.label}</span>
                  {closed && hasActive && <span className="size-1.5 rounded-full bg-accent" aria-label="الصفحة الحالية هنا" />}
                  <Icon name="chevron-down" className={cn("size-3.5 opacity-0 transition-[transform,opacity] duration-200 group-hover/g:opacity-100 group-focus-visible/g:opacity-100", closed && "rotate-90 opacity-100")} />
                </button>
              )}
              {/* a closed group still shows the page you are on, once */}
              <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none", closed && !hasActive ? "grid-rows-[0fr]" : "grid-rows-[1fr]")}>
                <ul id={`nav-list-${g.id}`} className="min-h-0 space-y-0.5 overflow-hidden" aria-label={g.label} inert={(closed && !hasActive) || undefined}>
                  {(closed ? g.entries.filter((e) => e.id === activeEntry?.id) : g.entries).map(entryLink)}
                </ul>
              </div>
            </section>
          );
        })}
      </nav>

      {/* bottom: fixed */}
      <div className="shrink-0 space-y-0.5 border-t border-line/70 pt-2">
        {footer}
        <ul className="space-y-0.5">{system.map(entryLink)}</ul>
      </div>
    </div>
  );
}

/** A small label next to the compact sidebar, following the hovered/focused link. */
export function useTip(): [TipApi, ReactNode] {
  const [tip, setTip] = useState<{ label: string; top: number; start: number } | null>(null);
  const api: TipApi = {
    show: (label, el) => {
      const r = el.getBoundingClientRect();
      const rtl = document.documentElement.dir !== "ltr";
      setTip({ label, top: r.top + r.height / 2, start: rtl ? window.innerWidth - r.left + 10 : r.right + 10 });
    },
    hide: () => setTip(null),
  };
  const node = tip ? (
    <div role="tooltip" className="glass pointer-events-none fixed z-50 -translate-y-1/2 whitespace-nowrap rounded-xl border border-line px-2.5 py-1.5 text-xs text-ink shadow-lg" style={{ top: tip.top, insetInlineStart: tip.start }}>
      {tip.label}
    </div>
  ) : null;
  return [api, node];
}
