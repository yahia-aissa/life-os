import { localDate } from "@life-os/kernel";
import { AppLink } from "@life-os/kernel/react";
import { Badge, Button, Card, cn, GeometricPattern, Icon, Progress } from "@life-os/ui";
import { useCallback, useEffect, useState } from "react";
import { entriesFor, setById, type Entry } from "./catalog";
import { useAdhkarData } from "./hooks";

const SIZE_KEY = "lifeos.adhkar.size";
const SIZES = ["text-lg", "text-xl", "text-2xl", "text-3xl"];
/** Counts in progress are a convenience on this device only (not a practice record). */
const progressKey = (read: string) => `lifeos.adhkar.progress.${localDate()}.${read}`;
const loadProgress = (read: string): Record<string, number> => { try { return JSON.parse(localStorage.getItem(progressKey(read)) ?? "{}"); } catch { return {}; } };

/**
 * Reading mode: one text at a time, large and calm, a tap counter that moves on
 * by itself when the count is reached, and the source under every text.
 */
export function Reader({ read, onExit }: { read: string; onExit: () => void }) {
  const { data, service } = useAdhkarData();
  const [i, setI] = useState(0);
  const [done, setDone] = useState<Record<string, number>>(() => loadProgress(read));
  const [size, setSize] = useState(() => Math.min(3, Math.max(0, Number(localStorage.getItem(SIZE_KEY) ?? 1))));
  const [finished, setFinished] = useState<{ habit: boolean; error?: string } | null>(null);
  const [showSource, setShowSource] = useState(false);
  const list = data ? entriesFor(read, data.duas, data.favorites) : null;
  const entries = list?.entries ?? [];
  const e: Entry | undefined = entries[i];
  const count = (x: Entry) => Math.max(1, x.count);
  const left = e ? count(e) - (done[e.id] ?? 0) : 0;

  useEffect(() => { try { localStorage.setItem(progressKey(read), JSON.stringify(done)); } catch { /* memory only */ } }, [done, read]);
  useEffect(() => { try { localStorage.setItem(SIZE_KEY, String(size)); } catch { /* memory only */ } }, [size]);

  const finish = useCallback(async () => {
    const set = setById(read);
    setFinished(set ? await service.completeSet(read).then((r) => ({ habit: r.habitLogged, error: r.error })) : { habit: false });
  }, [read, service]);

  const tap = useCallback(() => {
    if (!e) return;
    const n = (done[e.id] ?? 0) + 1;
    if (n > count(e)) return;
    setDone((d) => ({ ...d, [e.id]: n }));
    if (n === count(e)) setTimeout(() => (i + 1 < entries.length ? setI(i + 1) : void finish()), 250);
  }, [e, done, i, entries.length, finish]);

  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement)?.closest("input, textarea, select")) return;
      if (ev.key === " " || ev.key === "Enter") { ev.preventDefault(); tap(); }
      else if (ev.key === "ArrowLeft") setI((x) => Math.min(entries.length - 1, x + 1)); // RTL: left = next
      else if (ev.key === "ArrowRight") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [tap, entries.length]);

  if (!data) return null;
  if (!list || !entries.length) return <Card><p className="mb-3 text-sm">لا نصوص هنا.</p><Button size="sm" variant="ghost" onClick={onExit}>العودة</Button></Card>;
  const read_ = entries.filter((x) => (done[x.id] ?? 0) >= count(x)).length;
  const fav = e ? data.favorites.includes(e.id) : false;

  if (finished) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card className="relative overflow-hidden text-center">
          <GeometricPattern className="text-accent" />
          <div className="relative space-y-3 py-6">
            <Icon name="check" className="mx-auto size-8 text-accent" />
            <p className="text-lg font-semibold">أتممت {list.title}</p>
            {finished.habit && <p className="text-sm text-muted">سُجّلت ممارسة العادة المرتبطة لهذا اليوم.</p>}
            {finished.error && <p className="text-sm text-danger">تعذّر تسجيل العادة المرتبطة: {finished.error}</p>}
            <div className="flex justify-center gap-2">
              <Button onClick={onExit}>العودة</Button>
              <Button variant="ghost" onClick={() => { setDone({}); setI(0); setFinished(null); }}>من جديد</Button>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onExit}><Icon name="chevron-start" className="size-4" />خروج</Button>
        <h2 className="flex-1 text-center text-lg font-semibold">{list.title}</h2>
        <span className="text-xs tabular-nums text-muted">{i + 1} / {entries.length}</span>
      </div>
      <Progress value={(read_ / entries.length) * 100} />
      {e && (
        <Card className="relative overflow-hidden">
          <GeometricPattern className="text-accent" opacity={0.05} />
          <div className="relative space-y-4">
            <div className="flex items-start gap-2">
              {e.personal ? <Badge tone="neutral">دعاء شخصي</Badge> : <Badge tone="accent">مأثور</Badge>}
              <span className="flex-1" />
              <Button variant="ghost" size="icon" className="size-8" aria-label="تصغير الخط" disabled={size === 0} onClick={() => setSize(size - 1)}>ع-</Button>
              <Button variant="ghost" size="icon" className="size-8" aria-label="تكبير الخط" disabled={size === 3} onClick={() => setSize(size + 1)}>ع+</Button>
              <Button variant="ghost" size="icon" className="size-8" aria-label={fav ? "إزالة من المفضلة" : "إضافة إلى المفضلة"} aria-pressed={fav} onClick={() => service.toggleFavorite(e.id)}>
                <Icon name="star" className={cn("size-4", fav && "text-accent")} />
              </Button>
            </div>
            {!e.personal && e.quran ? (
              <div className="rounded-2xl border border-line bg-surface-2/60 p-4 text-center">
                <p className="text-xs text-muted">قراءة من القرآن الكريم</p>
                <p className="mt-1 text-xl font-semibold">{e.quran}</p>
                <p className="mt-2 text-xs text-muted">اقرأها من مصحفك (برواية ورش).</p>
                <AppLink to="/quran" className="mt-1 inline-block text-xs text-accent">وحدة القرآن الكريم</AppLink>
              </div>
            ) : (
              <>
                {e.personal && <p className="text-sm font-semibold">{e.title}</p>}
                <p className={cn("whitespace-pre-wrap leading-[2.1]", SIZES[size])} lang="ar">{e.text}</p>
              </>
            )}
            {!e.personal && e.note && !e.text.includes(e.note) && <p className="text-sm text-accent">{e.note}</p>}
            {e.personal && e.note && <p className="text-xs text-muted">{e.note}</p>}
            <div className="flex flex-col items-center gap-2 pt-2">
              <button type="button" onClick={tap} disabled={left <= 0} aria-label={`عدّاد التكرار: بقي ${left} من ${count(e)}`} className={cn("grid size-24 place-items-center rounded-full border-4 text-2xl font-semibold tabular-nums transition-transform active:scale-95", left > 0 ? "border-accent text-accent hover:bg-accent/10" : "border-line text-muted")}>
                {left > 0 ? left : <Icon name="check" className="size-8" />}
              </button>
              <span className="text-[11px] text-muted">{count(e) > 1 ? `اضغط مع كل تكرار (${count(e)} مرات) — أو المسافة` : "اضغط عند الانتهاء — أو المسافة"}</span>
            </div>
            <div className="border-t border-line/60 pt-3 text-xs text-muted">
              <button type="button" className="flex items-center gap-1 text-accent" aria-expanded={showSource} onClick={() => setShowSource((v) => !v)}><Icon name="book" className="size-3.5" />المصدر</button>
              {showSource && (
                <div className="mt-2 space-y-1.5 leading-relaxed">
                  <p>{e.source}</p>
                  {!e.personal && e.takhrij && <p><span className="font-semibold">التخريج: </span>{e.takhrij}</p>}
                  {!e.personal && e.fadl && <p><span className="font-semibold">الفضل: </span>{e.fadl}</p>}
                  {e.personal && <p>هذا دعاء كتبته أنت، وليس من الأدعية المأثورة.</p>}
                </div>
              )}
            </div>
          </div>
        </Card>
      )}
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="chevron-start" className="size-4" />السابق</Button>
        {i + 1 < entries.length ? <Button variant="subtle" onClick={() => setI(i + 1)}>التالي<Icon name="chevron-end" className="size-4" /></Button> : <Button onClick={finish}><Icon name="check" className="size-4" />إنهاء</Button>}
      </div>
    </div>
  );
}
