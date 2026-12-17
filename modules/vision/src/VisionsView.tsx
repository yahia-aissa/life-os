import { areaColor, formatDay, localDate } from "@life-os/kernel";
import { AppLink, useAreas, useQueryParam } from "@life-os/kernel/react";
import { Button, ChoiceChips, cn, Dialog, EmptyState, Field, Icon, Input, SwitchField, Textarea } from "@life-os/ui";
import { useState, type CSSProperties } from "react";
import type { VisionData } from "./hooks";
import { useVisionService } from "./hooks";
import { addYears, horizonLabel, horizonYears, sortVisions, yearsUntil } from "./service";
import { HORIZONS, VISION_ENTITY, type Horizon, type Vision } from "./types";
import { AreaChips, AreaTags, ListEditor, SectionHead, ServedBy, toneMix, Group } from "./ui";

export function VisionsView({ data }: { data: VisionData }) {
  const [id, setId] = useQueryParam("id");
  const [creating, setCreating] = useState<Horizon | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const active = data.visions.filter((v) => !v.archivedAt);
  const archived = data.visions.filter((v) => v.archivedAt);
  const open = id ? data.visions.find((v) => v.id === id) : undefined;
  const hasLife = active.some((v) => v.horizon === "life");
  const missing = HORIZONS.filter((h) => !active.some((v) => v.horizon === h.value));

  return (
    <div className="space-y-8">
      <section>
        <SectionHead eyebrow="الخط الزمني" title="إلى أين أمضي" action={<Button size="sm" onClick={() => setCreating(hasLife ? "5y" : "life")}><Icon name="plus" className="size-4" />رؤية جديدة</Button>} />
        {active.length === 0 ? (
          <EmptyState icon="telescope" title="لم تكتب رؤية بعد" hint="ابدأ برؤية حياتك الشاملة: كيف تريد أن تكون حياتك في مجملها؟ ثم أضف ما تراه بعد 5 و10 و20 سنة." />
        ) : (
          <Timeline visions={active} onOpen={(v) => setId(v.id)} />
        )}
        {missing.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>أضف أفقاً:</span>
            {missing.map((h) => (
              <button key={h.value} type="button" onClick={() => setCreating(h.value)} className="rounded-full border border-dashed border-line px-3 py-1 hover:border-accent hover:text-ink">+ {h.label}</button>
            ))}
            <button type="button" onClick={() => setCreating("custom")} className="rounded-full border border-dashed border-line px-3 py-1 hover:border-accent hover:text-ink">+ أفق مخصص</button>
          </div>
        )}
      </section>

      {active.length > 0 && (
        <section className="grid gap-4 md:grid-cols-2">
          {sortVisions(active).map((v) => <VisionCard key={v.id} vision={v} onOpen={() => setId(v.id)} />)}
        </section>
      )}

      <AreasVisions visions={active} />

      {archived.length > 0 && (
        <section>
          <SwitchField checked={showArchived} onChange={setShowArchived} label={`الرؤى المؤرشفة (${archived.length})`} />
          {showArchived && (
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              {archived.map((v) => <VisionCard key={v.id} vision={v} onOpen={() => setId(v.id)} />)}
            </div>
          )}
        </section>
      )}

      {(open || creating) && (
        <VisionDialog key={open?.id ?? creating} vision={open} horizon={creating ?? "5y"} hasLife={hasLife} onClose={() => { setId(null); setCreating(null); }} />
      )}
    </div>
  );
}

/* -------------------------------- timeline -------------------------------- */

/** Today on the start side, then each vision by its target date; the lifetime vision closes the line. */
export function Timeline({ visions, onOpen, compact }: { visions: Vision[]; onOpen: (v: Vision) => void; compact?: boolean }) {
  const today = localDate();
  const list = sortVisions(visions);
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2 md:mx-0 md:px-0">
      <ol className="relative flex min-w-max flex-col gap-0 sm:flex-row sm:gap-3" aria-label="الخط الزمني للرؤى">
        <li className="relative flex items-start gap-3 pb-5 sm:w-28 sm:flex-col sm:gap-2 sm:pb-0">
          <span aria-hidden className="absolute bottom-0 start-[11px] top-6 w-px bg-line sm:start-6 sm:end-[-12px] sm:top-[11px] sm:bottom-auto sm:h-px sm:w-auto" />
          <span className="relative z-10 grid size-6 place-items-center rounded-full bg-accent text-on-accent shadow-[0_0_0_4px_var(--canvas)]"><Icon name="sun" className="size-3.5" /></span>
          <span>
            <span className="block text-xs font-semibold">اليوم</span>
            <span className="block text-[11px] text-faint">{formatDay(today, { year: true })}</span>
          </span>
        </li>
        {list.map((v, i) => {
          const years = v.targetDate ? yearsUntil(v.targetDate, today) : null;
          const last = i === list.length - 1;
          return (
            <li key={v.id} className={cn("relative flex items-start gap-3 sm:flex-col sm:gap-2", !last && "pb-5 sm:pb-0", compact ? "sm:w-44" : "sm:w-56")}>
              {!last && <span aria-hidden className="absolute bottom-0 start-[11px] top-6 w-px bg-line sm:start-6 sm:end-[-12px] sm:top-[11px] sm:bottom-auto sm:h-px sm:w-auto" />}
              <span className={cn("relative z-10 grid size-6 place-items-center rounded-full border shadow-[0_0_0_4px_var(--canvas)]", v.horizon === "life" ? "border-accent bg-canvas text-accent" : "border-line bg-surface-2 text-muted")}>
                <Icon name={v.horizon === "life" ? "telescope" : "flag"} className="size-3" />
              </span>
              <button type="button" onClick={() => onOpen(v)}
                className="group w-full min-w-0 rounded-2xl border border-line bg-surface p-3 text-start transition-all hover:-translate-y-0.5 hover:border-accent/60 hover:bg-surface-2 motion-reduce:hover:translate-y-0 sm:w-full">
                <span className="flex items-center gap-2 text-[11px] text-accent">
                  <span className="font-semibold">{v.targetDate ? v.targetDate.slice(0, 4) : "مدى الحياة"}</span>
                  <span className="text-faint">·</span>
                  <span className="truncate text-muted">{horizonLabel(v)}</span>
                </span>
                <span className="mt-1 block truncate text-sm font-semibold">{v.title}</span>
                {!compact && v.description && <span className="mt-1 line-clamp-2 block text-xs leading-5 text-muted">{v.description}</span>}
                {years !== null && <span className="mt-1.5 block text-[11px] text-faint">{yearsText(years)}</span>}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function yearsText(years: number): string {
  if (years < 0) return "مضى تاريخها — راجعها";
  if (years === 0) return "خلال هذه السنة";
  if (years === 1) return "بعد سنة";
  if (years === 2) return "بعد سنتين";
  return `بعد ${years} ${years <= 10 ? "سنوات" : "سنة"}`;
}

/* ---------------------------------- card ---------------------------------- */

function VisionCard({ vision, onOpen }: { vision: Vision; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className={cn("group relative overflow-hidden rounded-3xl border border-line bg-[image:var(--card)] p-5 text-start shadow-[var(--card-shadow)] transition-all hover:border-accent/50", vision.archivedAt && "opacity-60")}>
      <span aria-hidden className="pointer-events-none absolute -top-16 end-[-4rem] size-40 rounded-full bg-accent/10 blur-3xl transition-opacity group-hover:opacity-100 sm:opacity-60" />
      <span className="flex items-center gap-2 text-[11px] text-accent">
        <Icon name={vision.horizon === "life" ? "telescope" : "flag"} className="size-3.5" />
        {horizonLabel(vision)}
        {vision.targetDate && <span className="text-faint">· {formatDay(vision.targetDate, { year: true })}</span>}
        {vision.archivedAt && <span className="text-faint">· مؤرشفة</span>}
      </span>
      <span className="mt-2 block font-display text-lg font-semibold leading-snug">{vision.title}</span>
      {vision.description && <span className="mt-2 line-clamp-4 block whitespace-pre-line text-sm leading-7 text-muted">{vision.description}</span>}
      {vision.ambitions.length > 0 && (
        <span className="mt-3 flex flex-wrap gap-1.5">
          {vision.ambitions.slice(0, 4).map((a) => <span key={a} className="rounded-full bg-surface-2 px-2.5 py-1 text-[11px]">{a}</span>)}
          {vision.ambitions.length > 4 && <span className="px-1 text-[11px] text-faint">+{vision.ambitions.length - 4}</span>}
        </span>
      )}
      <AreaTags ids={vision.areaIds} className="mt-3" />
    </button>
  );
}

/* --------------------------------- dialog --------------------------------- */

function VisionDialog({ vision, horizon: initial, hasLife, onClose }: { vision?: Vision; horizon: Horizon; hasLife: boolean; onClose: () => void }) {
  const service = useVisionService();
  const today = localDate();
  const [horizon, setHorizon] = useState<Horizon>(vision?.horizon ?? initial);
  const [label, setLabel] = useState(vision?.label ?? "");
  const [title, setTitle] = useState(vision?.title ?? "");
  const [description, setDescription] = useState(vision?.description ?? "");
  const [targetDate, setTargetDate] = useState(vision?.targetDate ?? (horizonYears(initial) ? addYears(today, horizonYears(initial)!) : ""));
  const [ambitions, setAmbitions] = useState(vision?.ambitions ?? []);
  const [areaIds, setAreaIds] = useState(vision?.areaIds ?? []);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const horizons = HORIZONS.filter((h) => h.value !== "life" || !hasLife || vision?.horizon === "life");
  const pickHorizon = (h: Horizon) => {
    setHorizon(h);
    const years = horizonYears(h);
    if (years) setTargetDate(addYears(today, years));
  };

  const save = async () => {
    try {
      await service.saveVision({ id: vision?.id, horizon, label, title, description, targetDate: targetDate || null, ambitions, areaIds });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog open onClose={onClose} wide title={vision ? "الرؤية" : "رؤية جديدة"}
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {vision && (
            <>
              <Button variant="ghost" size="sm" onClick={() => void service.archiveVision(vision.id, !vision.archivedAt).then(onClose)}>
                <Icon name={vision.archivedAt ? "restore" : "archive"} className="size-4" />{vision.archivedAt ? "استعادة" : "أرشفة"}
              </Button>
              {confirmDelete
                ? <Button variant="danger" size="sm" onClick={() => void service.removeVision(vision.id).then(onClose)}>تأكيد الحذف</Button>
                : <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}><Icon name="trash" className="size-4" />حذف</Button>}
            </>
          )}
          <span className="flex-1" />
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button onClick={() => void save()} disabled={!title.trim()}>حفظ</Button>
        </div>
      }>
      <div className="space-y-4">
        <Group label="الأفق الزمني">
          <ChoiceChips value={horizon} onChange={pickHorizon} items={[...horizons.map((h) => ({ value: h.value as Horizon, label: h.label })), { value: "custom" as Horizon, label: "مخصص" }]} />
        </Group>
        {horizon === "custom" && (
          <Field label="اسم الأفق"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="مثال: بعد 3 سنوات، عند التقاعد، قبل الأربعين…" /></Field>
        )}
        <Field label="عنوان الرؤية"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="جملة قصيرة تلخّص الصورة" autoFocus={!vision} /></Field>
        <Field label="الوصف التفصيلي" hint="اكتبها بصيغة الحاضر كأنها تحققت: أين تعيش؟ مع من؟ ماذا تعمل؟ كيف تشعر؟">
          <Textarea rows={6} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        {horizon !== "life" && (
          <Field label="التاريخ المستهدف"><Input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} min={today} /></Field>
        )}
        <Group label="الطموحات الرئيسية">
          <ListEditor label="الطموحات" items={ambitions} onChange={setAmbitions} placeholder="طموح واحد، ثم Enter" />
        </Group>
        <Group label="مجالات الحياة المرتبطة">
          <AreaChips value={areaIds} onChange={setAreaIds} />
        </Group>
        {error && <p className="text-sm text-danger" role="alert">{error}</p>}
        {vision && (
          <div className="border-t border-line pt-4">
            <ServedBy target={{ type: VISION_ENTITY, id: vision.id }} name={vision.title} />
          </div>
        )}
      </div>
    </Dialog>
  );
}

/* --------------------------- visions of life areas -------------------------- */

/** Read from the life areas (no copy here); edited in each area's page. */
export function AreasVisions({ visions, limit }: { visions: Vision[]; limit?: number }) {
  const { areas } = useAreas();
  const roots = areas.filter((a) => !a.hidden && !a.parentId);
  const shown = limit ? roots.slice(0, limit) : roots;
  if (!roots.length) return null;
  return (
    <section>
      <SectionHead eyebrow="مجالات الحياة" title="رؤيتي في كل مجال" action={<AppLink to="/areas" className="whitespace-nowrap text-xs text-accent">إدارة المجالات</AppLink>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((a) => {
          const linked = visions.filter((v) => v.areaIds.includes(a.id) || areas.some((s) => s.parentId === a.id && v.areaIds.includes(s.id)));
          return (
            <AppLink key={a.id} to={`/areas?id=${a.id}&tab=vision`} className="group flex flex-col gap-2 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-[color:var(--tone)]" style={{ "--tone": areaColor(a) } as CSSProperties}>
              <span className="flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-xl" style={{ background: toneMix(16), color: "var(--tone)" }}><Icon name={a.icon} className="size-4" /></span>
                <span className="text-sm font-semibold">{a.name}</span>
              </span>
              <span className={cn("line-clamp-3 text-xs leading-6", a.vision ? "text-muted" : "text-faint")}>{a.vision || "لم تكتب رؤيتك في هذا المجال بعد ←"}</span>
              {linked.length > 0 && (
                <span className="mt-auto flex flex-wrap gap-1 pt-1">
                  {linked.map((v) => <span key={v.id} className="rounded-full bg-surface-2 px-2 py-0.5 text-[10px] text-muted">{horizonLabel(v)}</span>)}
                </span>
              )}
            </AppLink>
          );
        })}
      </div>
      {limit && roots.length > limit && <p className="mt-2 text-xs text-faint">و{roots.length - limit} مجالات أخرى في تبويب «الرؤى».</p>}
    </section>
  );
}
