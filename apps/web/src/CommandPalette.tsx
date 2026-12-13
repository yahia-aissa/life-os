import { matchesSearch, PAGE_ENTITY, type EntityInfo } from "@life-os/kernel";
import { useKernel, useLiveQuery, useNavigateTo } from "@life-os/kernel/react";
import { cn, Icon } from "@life-os/ui";
import { useEffect, useMemo, useRef, useState } from "react";

type Item = { key: string; title: string; subtitle?: string; icon: string; run: () => void | Promise<void> };
type Section = { id: string; label: string; items: Item[] };

/**
 * Global search, navigation and quick actions (Ctrl/⌘ + K).
 * One source: the kernel's entity registry (pages are entities too), the
 * navigation registry, the shortcuts, and the modules' commands.
 */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const kernel = useKernel();
  const navigate = useNavigateTo();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<EntityInfo[]>([]);
  const [active, setActive] = useState(0);
  const [error, setError] = useState<string | null>(null);
  // a quick action is running: ignore repeats (no double creation)
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const pins = useLiveQuery(async () => {
    if (!open) return [];
    const rows = await kernel.pins.list();
    return (await Promise.all(rows.map((p) => kernel.entities.resolve({ type: p.type, id: p.refId }).catch(() => undefined)))).filter((x): x is EntityInfo => !!x);
  }, [kernel, open]);

  const providers = useMemo(() => kernel.entities.providers(), [kernel]);
  const commands = useMemo(() => kernel.commands(), [kernel]);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setActive(0);
    setError(null);
    setBusy(false);
    setTimeout(() => input.current?.focus(), 0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(() => void kernel.entities.search(q, 40).then((r) => alive && setResults(r)), 80);
    return () => { alive = false; clearTimeout(t); };
  }, [q, open, kernel]);

  if (!open) return null;

  const go = (path: string) => {
    onClose();
    navigate(path);
  };
  const text = q.trim();
  const toItem = (r: EntityInfo, prefix = ""): Item => ({ key: `${prefix}${r.type}:${r.id}`, title: r.title, subtitle: r.subtitle, icon: r.icon, run: () => go(r.path) });

  const sections: Section[] = [];
  if (text) {
    // quick actions ("مهمة جديدة: …") come after the matching items
    const actions = commands
      .filter((c) => !c.needsText || text)
      .map((c) => ({
        key: `cmd:${c.moduleId}:${c.id}`,
        title: `${c.label}: «${text}»`,
        subtitle: "إجراء سريع",
        icon: c.icon,
        run: async () => {
          if (busy) return;
          setBusy(true);
          try {
            const path = await c.run({ text });
            onClose();
            if (path) navigate(path);
          } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
          } finally {
            setBusy(false);
          }
        },
      }));
    // a command whose name was typed comes first ("مهمة")
    actions.sort((a, b) => Number(matchesSearch(b.title, text.split(" ")[0] ?? "")) - Number(matchesSearch(a.title, text.split(" ")[0] ?? "")));
    for (const p of providers) {
      const items = results.filter((r) => r.type === p.type).map((r) => toItem(r));
      if (items.length) sections.push({ id: p.type, label: p.plural ?? p.label, items });
    }
    sections.push({ id: "actions", label: "إجراءات سريعة", items: actions });
  } else {
    if (pins?.length) sections.push({ id: "pins", label: "الوصول السريع", items: pins.map((p) => toItem(p, "pin:")) });
    sections.push({
      id: "pages",
      label: "الانتقال إلى",
      items: kernel.nav.map((e) => ({ key: `nav:${e.id}`, title: e.label, icon: e.icon, run: () => go(e.path) })),
    });
    sections.push({
      id: "hints",
      label: "إجراءات سريعة — اكتب العنوان أولاً",
      items: commands.map((c) => ({ key: `hint:${c.moduleId}:${c.id}`, title: `${c.label}…`, subtitle: "اكتب ثم اختر", icon: c.icon, run: () => input.current?.focus() })),
    });
  }
  const flat = sections.flatMap((s) => s.items);
  const current = Math.min(active, Math.max(0, flat.length - 1));
  const pageCount = results.filter((r) => r.type === PAGE_ENTITY).length;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 pt-[12vh] backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-label="بحث وأوامر" className="glass w-full max-w-xl overflow-hidden rounded-3xl border border-line shadow-[0_30px_80px_-20px_rgb(0_0_0/0.9)]">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Icon name="search" className="size-5 text-faint" />
          <input
            ref={input}
            value={q}
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={flat[current] ? `palette-${current}` : undefined}
            onChange={(e) => { setQ(e.target.value); setActive(0); setError(null); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") onClose();
              else if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(Math.min(a, flat.length - 1) + 1, flat.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(Math.min(a, flat.length - 1) - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); void flat[current]?.run(); }
            }}
            placeholder="ابحث في كل شيء أو اكتب عنواناً لإنشاء مهمة أو هدف…"
            aria-label="بحث شامل"
            className="h-14 flex-1 bg-transparent text-sm focus:outline-none"
          />
          <kbd className="rounded bg-surface-2 px-1.5 py-0.5 text-[10px] text-muted">Esc</kbd>
        </div>
        {error && <p role="alert" className="border-b border-line bg-danger/10 px-4 py-2 text-xs text-danger">{error}</p>}
        <ul ref={list} id="palette-list" className="max-h-[55vh] overflow-y-auto p-2" role="listbox" aria-label={text ? `نتائج «${text}»` : "انتقال سريع"}>
          {sections.map((s) => (
            <li key={s.id} role="presentation">
              <p className="px-3 pb-1 pt-2 text-[11px] font-semibold text-faint">{s.label}</p>
              <ul role="group" aria-label={s.label}>
                {s.items.map((item) => {
                  const i = flat.indexOf(item);
                  return (
                    <li key={item.key} id={`palette-${i}`} role="option" aria-selected={i === current}>
                      <button
                        type="button"
                        tabIndex={-1}
                        onMouseMove={() => i !== current && setActive(i)}
                        onClick={() => void item.run()}
                        className={cn("flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-start", i === current && "bg-accent/10")}
                      >
                        <Icon name={item.icon} className={cn("size-4", i === current ? "text-accent" : "text-muted")} />
                        <span className="flex-1 truncate text-sm">{item.title}</span>
                        {item.subtitle && <span className="max-w-[40%] truncate text-[11px] text-faint">{item.subtitle}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
          {text && results.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted">لا عناصر تطابق «{text}» — يمكنك إنشاؤها من الإجراءات أعلاه.</li>}
        </ul>
        <p className="flex justify-between border-t border-line px-4 py-2 text-[10.5px] text-faint">
          <span>↑↓ للتنقل · Enter للفتح</span>
          {busy ? <span role="status">جارٍ التنفيذ…</span> : text && <span>{results.length - pageCount} عنصر · {pageCount} صفحة</span>}
        </p>
      </div>
    </div>
  );
}
