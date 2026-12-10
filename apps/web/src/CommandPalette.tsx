import { matchesSearch, type EntityInfo } from "@life-os/kernel";
import { useKernel, useNavigateTo } from "@life-os/kernel/react";
import { cn, Icon } from "@life-os/ui";
import { useEffect, useMemo, useRef, useState } from "react";

type Item = { key: string; title: string; subtitle?: string; icon: string; path: string };

/** Global search & navigation (Ctrl/⌘ + K). Searches every module through the kernel entity registry. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const kernel = useKernel();
  const navigate = useNavigateTo();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<EntityInfo[]>([]);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const pages: Item[] = useMemo(
    () => [
      { key: "p:/", title: "اليوم", icon: "home", path: "/" },
      ...kernel.nav.map((n) => ({ key: `p:${n.path}`, title: n.label, icon: n.icon, path: n.path })),
      { key: "p:/settings", title: "الإعدادات", icon: "settings", path: "/settings" },
    ],
    [kernel],
  );

  useEffect(() => {
    if (!open) return;
    setQ("");
    setActive(0);
    setTimeout(() => input.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(() => void kernel.entities.search(q, 12).then((r) => alive && setResults(r)), 80);
    return () => { alive = false; clearTimeout(t); };
  }, [q, open, kernel]);

  if (!open) return null;

  const items: Item[] = [
    ...pages.filter((p) => q && matchesSearch(p.title, q)).map((p) => ({ ...p, subtitle: "صفحة" })),
    ...results.map((r) => ({ key: `${r.type}:${r.id}`, title: r.title, subtitle: r.subtitle, icon: r.icon, path: r.path })),
    ...(q ? [] : pages.map((p) => ({ ...p, subtitle: "انتقال" }))),
  ];
  const go = (item: Item | undefined) => {
    if (!item) return;
    onClose();
    navigate(item.path);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="بحث" className="glass w-full max-w-xl overflow-hidden rounded-3xl border border-line shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon name="search" className="size-5 text-faint" />
          <input
            ref={input}
            value={q}
            onChange={(e) => { setQ(e.target.value); setActive(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, items.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
              else if (e.key === "Enter") go(items[active]);
            }}
            placeholder="ابحث في كل شيء: مهام، عادات، ملاحظات… أو اكتب اسم صفحة"
            aria-label="بحث شامل"
            className="h-14 flex-1 bg-transparent text-sm focus:outline-none"
          />
          <kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">Esc</kbd>
        </div>
        <ul className="max-h-[50vh] overflow-y-auto p-2" role="listbox">
          {items.map((item, i) => (
            <li key={item.key} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseEnter={() => setActive(i)}
                onClick={() => go(item)}
                className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start", i === active && "bg-accent/10")}
              >
                <Icon name={item.icon} className={cn("size-4", i === active ? "text-accent" : "text-muted")} />
                <span className="flex-1 truncate text-sm">{item.title}</span>
                {item.subtitle && <span className="truncate text-[11px] text-faint">{item.subtitle}</span>}
              </button>
            </li>
          ))}
          {items.length === 0 && <li className="py-8 text-center text-sm text-muted">لا نتائج لـ «{q}»</li>}
        </ul>
      </div>
    </div>
  );
}
