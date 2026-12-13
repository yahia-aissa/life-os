import { navPages, type EntityInfo, type Pin } from "@life-os/kernel";
import { AppLink, useKernel, useLiveQuery } from "@life-os/kernel/react";
import { cn, EntityPicker, Icon, useSortable, type PickableItem } from "@life-os/ui";
import { useState } from "react";
import type { TipApi } from "./NavContent";
import { useNavPrefs } from "./prefs";

/** How many shortcuts show before "عرض الكل". */
export const QUICK_VISIBLE = 5;

type Resolved = { pin: Pin; info: EntityInfo | undefined };

/**
 * Personal shortcuts. Each one points at the original item (resolved live by
 * the kernel's entity registry); removing a shortcut never touches the item.
 */
export function QuickAccess({ compact, tip, onNavigate, activeHref }: { compact: boolean; tip?: TipApi; onNavigate?: () => void; activeHref: string }) {
  const kernel = useKernel();
  const [prefs, setPrefs] = useNavPrefs();
  const [picking, setPicking] = useState(false);
  const items = useLiveQuery(async (): Promise<Resolved[]> => {
    const pins = await kernel.pins.list();
    return Promise.all(pins.map(async (pin) => ({ pin, info: await kernel.entities.resolve({ type: pin.type, id: pin.refId }).catch(() => undefined) })));
  }, [kernel]);
  const sort = useSortable((items ?? []).map((x) => x.pin.id), (ids) => void kernel.pins.reorder(ids), "quick-access");
  if (prefs.quickHidden || !items) return null;

  const byId = new Map(items.map((x) => [x.pin.id, x]));
  const ordered = sort.order.map((id) => byId.get(id)).filter((x): x is Resolved => !!x);
  const shown = prefs.quickAll || sort.draggingId ? ordered : ordered.slice(0, QUICK_VISIBLE);
  const search = async (q: string): Promise<PickableItem[]> => {
    const pinned = new Set(items.map((x) => `${x.pin.type}:${x.pin.refId}`));
    const results = q.trim() ? await kernel.entities.search(q, 40) : navPages(kernel.nav.filter((e) => e.pinnable));
    return results.filter((r) => !pinned.has(`${r.type}:${r.id}`));
  };

  return (
    <section aria-labelledby="nav-quick" className="mb-1">
      {compact ? (
        <div className="mx-3 mb-2 mt-1 h-px bg-line" role="separator" aria-hidden id="nav-quick" />
      ) : (
        <div className="group/q flex items-center gap-1 px-3 py-1">
          <h2 id="nav-quick" className="flex-1 text-[11px] font-semibold tracking-wide text-faint">الوصول السريع</h2>
          <button type="button" onClick={() => setPicking(true)} aria-label="إضافة اختصار" title="إضافة اختصار" className="grid size-6 place-items-center rounded-md text-faint outline-none hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50">
            <Icon name="plus" className="size-3.5" />
          </button>
          <button type="button" onClick={() => setPrefs({ quickHidden: true })} aria-label="إخفاء الوصول السريع" title="إخفاء الوصول السريع (يمكن إظهاره من الإعدادات)" className="grid size-6 place-items-center rounded-md text-faint opacity-0 outline-none hover:bg-surface-2 hover:text-ink focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-accent/50 group-hover/q:opacity-100">
            <Icon name="eye-off" className="size-3.5" />
          </button>
        </div>
      )}

      {ordered.length === 0 ? (
        !compact && (
          <button type="button" onClick={() => setPicking(true)} className="mx-1 mb-1 block w-[calc(100%-0.5rem)] rounded-xl border border-dashed border-line px-3 py-2 text-start text-[11.5px] leading-relaxed text-faint hover:border-accent/40 hover:text-muted">
            ثبّت هنا ما تزوره كثيراً: صفحة، مجالاً، هدفاً أو مشروعاً.
          </button>
        )
      ) : (
        <ul className="space-y-0.5" aria-label="الاختصارات">
          {shown.map(({ pin, info }) => {
            const active = !!info && activeHref === info.path;
            const label = info?.title ?? "عنصر غير متاح";
            return (
              <li key={pin.id} {...sort.item(pin.id)} className={cn("group/pin relative", sort.draggingId === pin.id && "opacity-50")}>
                {info ? (
                  <AppLink
                    to={info.path}
                    data-nav-item=""
                    aria-current={active ? "page" : undefined}
                    aria-label={compact ? label : undefined}
                    onClick={onNavigate}
                    onMouseEnter={compact && tip ? (e) => tip.show(label, e.currentTarget) : undefined}
                    onMouseLeave={compact ? tip?.hide : undefined}
                    onFocus={compact && tip ? (e) => tip.show(label, e.currentTarget) : undefined}
                    onBlur={compact ? tip?.hide : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl px-3 py-1.5 text-[13px] text-muted outline-none transition-colors hover:bg-surface-2 hover:text-ink focus-visible:ring-2 focus-visible:ring-accent/50",
                      compact && "justify-center px-0 py-2",
                      active && "bg-accent/12 font-semibold text-accent",
                    )}
                  >
                    <Icon name={info.icon} className="size-[17px]" />
                    {!compact && <span className="min-w-0 flex-1 truncate">{info.title}</span>}
                  </AppLink>
                ) : (
                  !compact && (
                    <span className="flex items-center gap-3 rounded-2xl px-3 py-1.5 text-[12.5px] text-faint" title="حُذف العنصر أو لم يعد متاحاً">
                      <Icon name="eye-off" className="size-[17px]" />
                      <span className="flex-1 truncate">عنصر غير متاح</span>
                    </span>
                  )
                )}
                {!compact && (
                  <span className={cn("absolute end-1 top-1/2 flex -translate-y-1/2 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover/pin:opacity-100", !info && "opacity-100")}>
                    {ordered.length > 1 && (
                      <span {...sort.handle(pin.id, `إعادة ترتيب ${label}`)} className="grid size-6 cursor-grab place-items-center rounded-md text-faint hover:text-ink focus-visible:outline-2 focus-visible:outline-accent">
                        <Icon name="grip" className="size-3.5" />
                      </span>
                    )}
                    <button type="button" aria-label={`إزالة اختصار ${label}`} title="إزالة الاختصار (لا يحذف العنصر)" onClick={() => void kernel.pins.remove(pin.id)} className="grid size-6 place-items-center rounded-md text-faint hover:bg-surface-2 hover:text-danger">
                      <Icon name="close" className="size-3.5" />
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!compact && ordered.length > QUICK_VISIBLE && (
        <button type="button" onClick={() => setPrefs({ quickAll: !prefs.quickAll })} className="mt-0.5 px-3 text-[11.5px] text-faint hover:text-accent" aria-expanded={prefs.quickAll}>
          {prefs.quickAll ? "عرض أقل" : `عرض الكل (${ordered.length})`}
        </button>
      )}
      {picking && (
        <EntityPicker
          title="إضافة اختصار"
          search={search}
          onClose={() => setPicking(false)}
          onPick={(e) => void kernel.pins.pin({ type: e.type, id: e.id })}
        />
      )}
    </section>
  );
}
