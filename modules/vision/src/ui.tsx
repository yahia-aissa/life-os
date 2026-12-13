import { AREA_COLORS, AREA_ICONS, areaColor, type EntityRef } from "@life-os/kernel";
import { AppLink, useAreas, useKernel } from "@life-os/kernel/react";
import { AutoSaveTextarea, Button, Card, cn, EntityPicker, Icon, Input, type PickableItem } from "@life-os/ui";
import { useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { useServedBy, useVisionService } from "./hooks";
import type { SheetDef } from "./types";

/* ------------------------------ color & icon ------------------------------ */

/** Sets `--tone` to a palette color (same palette as life areas) for the subtree. */
export const toneStyle = (color: string | undefined): CSSProperties => ({ "--tone": areaColor({ color: color ?? "gold" }) }) as CSSProperties;
export const toneMix = (pct: number) => `color-mix(in srgb, var(--tone) ${pct}%, transparent)`;

export const PICKER_ICONS = [...new Set([...AREA_ICONS, "shield", "mountain", "telescope", "hourglass", "quote", "clock", "learning"])];

export function ToneIcon({ icon, color, size = "md" }: { icon: string; color?: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      className={cn("grid shrink-0 place-items-center", size === "sm" ? "size-7 rounded-lg" : size === "lg" ? "size-12 rounded-2xl" : "size-10 rounded-xl")}
      style={{ ...toneStyle(color), background: toneMix(16), color: "var(--tone)", boxShadow: `inset 0 0 0 1px ${toneMix(24)}` }}
    >
      <Icon name={icon} className={size === "sm" ? "size-3.5" : size === "lg" ? "size-6" : "size-5"} />
    </span>
  );
}

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="اللون">
      {Object.entries(AREA_COLORS).map(([key, c]) => (
        <button key={key} type="button" role="radio" aria-checked={value === key} aria-label={c.label} title={c.label} onClick={() => onChange(key)}
          className={cn("size-7 rounded-full transition-transform hover:scale-110", value === key && "ring-2 ring-ink ring-offset-2 ring-offset-[color:var(--canvas)]")}
          style={{ background: c.hex }} />
      ))}
    </div>
  );
}

export function IconPicker({ value, onChange, color }: { value: string; onChange: (i: string) => void; color: string }) {
  return (
    <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="الأيقونة" style={toneStyle(color)}>
      {PICKER_ICONS.map((name) => (
        <button key={name} type="button" role="radio" aria-checked={value === name} aria-label={name} onClick={() => onChange(name)}
          className={cn("grid size-9 place-items-center rounded-xl border transition-colors", value === name ? "border-[color:var(--tone)] text-[color:var(--tone)]" : "border-line text-muted hover:text-ink")}
          style={value === name ? { background: toneMix(14) } : undefined}>
          <Icon name={name} className="size-4" />
        </button>
      ))}
    </div>
  );
}

/**
 * A labelled group of several controls (chips, swatches, list rows). Unlike
 * `Field`, it is not a <label>: a label around several buttons would click the
 * first one whenever the label text is tapped.
 */
export function Group({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="space-y-1.5">
      <span className="block text-xs font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted">{hint}</span>}
    </div>
  );
}

/* --------------------------------- lists ---------------------------------- */

/** A short list of lines (ambitions, behaviors, responsibilities): add with Enter, remove with ×. */
export function ListEditor({ label, items, onChange, placeholder }: { label: string; items: string[]; onChange: (items: string[]) => void; placeholder: string }) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (v && !items.includes(v)) onChange([...items, v]);
    setDraft("");
  };
  return (
    <div>
      {items.length > 0 && (
        <ul className="mb-2 space-y-1.5">
          {items.map((item, i) => (
            <li key={item} className="group flex items-start gap-2 rounded-xl bg-surface-2 py-2 pe-1.5 ps-3 text-sm">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-accent" aria-hidden />
              <span className="min-w-0 flex-1 leading-6">{item}</span>
              <button type="button" aria-label={`حذف «${item}»`} onClick={() => onChange(items.filter((_, j) => j !== i))} className="grid size-7 shrink-0 place-items-center rounded-lg text-faint hover:bg-line hover:text-ink">
                <Icon name="close" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input aria-label={label} value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e: KeyboardEvent<HTMLInputElement>) => { if (e.key === "Enter") { e.preventDefault(); add(); } }}
          onBlur={() => { if (draft.trim()) add(); }} />
        <Button type="button" variant="subtle" onClick={add} disabled={!draft.trim()} aria-label={`إضافة إلى ${label}`}><Icon name="plus" className="size-4" /></Button>
      </div>
    </div>
  );
}

/** Pick any number of life areas (sub-areas included), shown as colored chips. */
export function AreaChips({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { areas } = useAreas();
  const visible = areas.filter((a) => !a.hidden || value.includes(a.id));
  return (
    <div className="flex flex-wrap gap-1.5">
      {visible.map((a) => {
        const on = value.includes(a.id);
        return (
          <button key={a.id} type="button" aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== a.id) : [...value, a.id])}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors", on ? "text-ink" : "border-line text-muted hover:text-ink")}
            style={{ "--tone": areaColor(a), ...(on ? { background: toneMix(18), borderColor: toneMix(45) } : {}) } as CSSProperties}>
            <Icon name={a.icon} className="size-3.5 text-[color:var(--tone)]" />
            {a.parentId ? <span className="text-faint">↳</span> : null}
            {a.name}
          </button>
        );
      })}
    </div>
  );
}

/** Small colored links to life areas. */
export function AreaTags({ ids, className }: { ids: (string | null)[]; className?: string }) {
  const { areaOf } = useAreas({ includeArchived: true });
  const list = ids.map((id) => areaOf(id)).filter((a) => !!a);
  if (!list.length) return null;
  return (
    <span className={cn("flex flex-wrap gap-1", className)}>
      {list.map((a) => (
        <AppLink key={a.id} to={`/areas?id=${a.id}`} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-muted hover:text-ink" style={{ "--tone": areaColor(a), background: toneMix(12) } as CSSProperties}>
          <Icon name={a.icon} className="size-3 text-[color:var(--tone)]" />{a.name}
        </AppLink>
      ))}
    </span>
  );
}

/* --------------------------------- sheets --------------------------------- */

export function GuideQuestions({ questions }: { questions: string[] }) {
  if (!questions.length) return null;
  return (
    <details className="group mt-2">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[11px] text-faint hover:text-muted">
        <Icon name="idea" className="size-3.5" />أسئلة قد تساعدك (اختيارية)
      </summary>
      <ul className="mt-2 space-y-1 border-s border-line ps-3 text-xs leading-6 text-muted">
        {questions.map((q) => <li key={q}>{q}</li>)}
      </ul>
    </details>
  );
}

/** One card per field of a sheet, saved on leaving the field. */
export function SheetEditor({ def, data, onSave, lead }: { def: SheetDef; data: Record<string, string>; onSave: (key: string, text: string) => unknown; lead?: string }) {
  return (
    <div>
      {lead && <p className="mb-4 max-w-2xl text-sm leading-7 text-muted">{lead}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {def.fields.map((field, i) => (
          <Card key={field.key} className={cn("transition-shadow focus-within:shadow-[0_0_0_1px_var(--accent)]", i === 0 && def.fields.length % 2 === 1 && "md:col-span-2")}>
            <div className="mb-2 flex items-center gap-2">
              <Icon name={field.icon} className="size-4 text-accent" />
              <h3 className="text-sm font-semibold">{field.label}</h3>
              {data[field.key]?.trim() ? <Icon name="check" className="ms-auto size-3.5 text-faint" /> : null}
            </div>
            <AutoSaveTextarea aria-label={field.label} rows={i === 0 ? 4 : 3} value={data[field.key] ?? ""} placeholder={field.placeholder} onSave={(t) => onSave(field.key, t)} />
            <GuideQuestions questions={field.questions} />
          </Card>
        ))}
      </div>
      <p className="mt-3 text-[11px] text-faint">يُحفظ ما تكتبه تلقائياً عند مغادرة الحقل، وتبقى النسخ السابقة في «المراجعة والسجل».</p>
    </div>
  );
}

/* ------------------------------- section head ------------------------------ */

export function SectionHead({ eyebrow, title, action, className }: { eyebrow?: string; title: string; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3 flex items-end justify-between gap-3", className)}>
      <div>
        {eyebrow && <p className="mb-0.5 text-[11px] font-medium tracking-wide text-accent">{eyebrow}</p>}
        <h2 className="font-display text-lg font-semibold">{title}</h2>
      </div>
      {action}
    </div>
  );
}

/* ------------------------- what serves this target ------------------------- */

const SERVING_TYPES = ["goal", "project", "habit", "routine"];

/** Goals, projects and habits that serve a vision, a value or a role; link and unlink here. */
export function ServedBy({ target, name }: { target: EntityRef; name: string }) {
  const kernel = useKernel();
  const service = useVisionService();
  const items = useServedBy(target);
  const [picking, setPicking] = useState(false);
  const search = async (q: string): Promise<PickableItem[]> => (await kernel.entities.search(q, 60)).filter((e) => SERVING_TYPES.includes(e.type));
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">ما الذي يخدم «{name}»؟</h3>
        <Button type="button" size="sm" variant="subtle" onClick={() => setPicking(true)}><Icon name="link" className="size-3.5" />ربط هدف أو مشروع أو عادة</Button>
      </div>
      {!items?.length ? (
        <p className="rounded-xl bg-surface-2 p-3 text-xs leading-6 text-muted">لم تربط شيئاً بعد. اربط الأهداف والمشاريع والعادات التي تخدم هذا، لتعرف لاحقاً لماذا تعمل على كل منها.</p>
      ) : (
        <ul className="space-y-1">
          {items.map(({ linkId, info }) => (
            <li key={linkId} className="flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-surface-2">
              <Icon name={info.icon} className="size-4 text-muted" />
              <AppLink to={info.path} className="min-w-0 flex-1 truncate text-sm">{info.title}</AppLink>
              {info.subtitle && <span className="text-[11px] text-faint">{info.subtitle}</span>}
              <button type="button" aria-label={`فك ربط «${info.title}»`} onClick={() => void service.unlink(linkId)} className="grid size-7 place-items-center rounded-lg text-faint hover:bg-line hover:text-ink">
                <Icon name="close" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {picking && <EntityPicker title={`ما الذي يخدم «${name}»؟`} search={search} onClose={() => setPicking(false)} onPick={(e) => void service.link({ type: e.type, id: e.id }, target)} />}
    </div>
  );
}
