import { AREA_ICONS, type LifeArea } from "@life-os/kernel";
import { useAreas, useKernel } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, cn, Dialog, Field, Icon, IconBubble, Input, PageHeader, Textarea } from "@life-os/ui";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useStatement } from "./hooks";
import type { VisionService } from "./service";
import type { LifeValue } from "./types";

export function VisionPage() {
  const { service, statement } = useStatement();
  if (!statement) return null;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader title="رؤيتي" subtitle="من هنا يبدأ كل شيء: رسالتك، ثم رؤيتك، ثم مجالات حياتك التي تتفرع منها الأهداف والمهام." />
      <div className="grid gap-4 lg:grid-cols-2">
        <StatementCard
          title="رسالتي"
          icon="compass"
          hint="لماذا تعيش؟ وماذا تريد أن تقدّم؟ جملة أو جملتان تعودان إليهما كلما احترت."
          placeholder="مثال: أن أعيش عبداً لله، نافعاً لأهلي ومجتمعي، وأتقن ما أعمل."
          value={statement.mission}
          onSave={(mission) => service.save({ mission })}
          rows={3}
        />
        <StatementCard
          title="رؤيتي للحياة"
          icon="sun"
          hint="صف حياتك كما تريدها بعد 5 أو 10 سنوات، كأنها تحققت."
          placeholder="مثال: أعيش مع أسرتي في بيت هادئ، أعمل فيما أحب، وصحتي ممتازة…"
          value={statement.vision}
          onSave={(vision) => service.save({ vision })}
          rows={3}
        />
      </div>
      <ValuesCard values={statement.values} service={service} />
      <AreasSection />
    </div>
  );
}

/** A text the person writes once and revisits: saved when leaving the field or the page. */
function StatementCard({ title, icon, hint, placeholder, value, onSave, rows }: { title: string; icon: string; hint: string; placeholder: string; value: string; onSave: (v: string) => unknown; rows: number }) {
  const [text, setText] = useState(value);
  const latest = useRef({ text, value, onSave });
  latest.current = { text, value, onSave };
  // pick up edits from another device while not typing here
  const focused = useRef(false);
  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);
  // flush on unmount (navigating away)
  useEffect(() => () => {
    const { text: t, value: v, onSave: save } = latest.current;
    if (t.trim() !== v) void save(t);
  }, []);

  return (
    <Card>
      <CardHeader title={title} icon={icon} />
      <Textarea
        aria-label={title}
        value={text}
        rows={rows}
        placeholder={placeholder}
        onFocus={() => { focused.current = true; }}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          focused.current = false;
          if (text.trim() !== value) void onSave(text);
        }}
      />
      <p className="mt-2 text-[11px] text-muted">{hint}</p>
    </Card>
  );
}

function ValuesCard({ values, service }: { values: LifeValue[]; service: VisionService }) {
  const [name, setName] = useState("");
  const [meaning, setMeaning] = useState("");
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await service.addValue(name, meaning);
    setName("");
    setMeaning("");
  };
  return (
    <Card className="mt-4">
      <CardHeader title="قيمي" icon="star" />
      <p className="mb-3 text-xs text-muted">المبادئ التي تحكم قراراتك. اختر قليلاً منها، فالقيم الكثيرة لا تُوجّه.</p>
      {values.length > 0 && (
        <ul className="mb-4 flex flex-wrap gap-2">
          {values.map((v) => (
            <li key={v.id} className="flex items-center gap-2 rounded-xl border border-line bg-surface-2 py-1.5 pe-1.5 ps-3 text-sm">
              <span className="font-medium">{v.name}</span>
              {v.meaning && <span className="text-xs text-muted">— {v.meaning}</span>}
              <button type="button" aria-label={`حذف ${v.name}`} onClick={() => void service.removeValue(v.id)} className="grid size-6 place-items-center rounded-lg text-faint hover:bg-line hover:text-ink">
                <Icon name="close" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={add} className="grid gap-2 sm:grid-cols-[1fr_2fr_auto]">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="القيمة (مثال: الصدق)" aria-label="القيمة" />
        <Input value={meaning} onChange={(e) => setMeaning(e.target.value)} placeholder="ماذا تعني لك؟ (اختياري)" aria-label="معناها" />
        <Button type="submit" variant="subtle" disabled={!name.trim()}><Icon name="plus" className="size-4" />إضافة</Button>
      </form>
    </Card>
  );
}

function AreasSection() {
  const kernel = useKernel();
  const { areas } = useAreas({ includeHidden: true });
  const [editing, setEditing] = useState<LifeArea | "new" | null>(null);
  const visible = areas.filter((a) => !a.hidden);
  const hidden = areas.filter((a) => a.hidden);

  const move = (area: LifeArea, step: -1 | 1) => {
    const ids = visible.map((a) => a.id);
    const i = ids.indexOf(area.id);
    const j = i + step;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    void kernel.areas.reorder([...ids, ...hidden.map((a) => a.id)]);
  };

  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">مجالات حياتي</h2>
          <p className="text-xs text-muted">كل هدف وعادة يمكن ربطها بمجال. اكتب رؤيتك في كل مجال، وعدّل الأسماء كما تحب.</p>
        </div>
        <Button variant="subtle" size="sm" className="shrink-0 whitespace-nowrap" onClick={() => setEditing("new")}><Icon name="plus" className="size-4" />مجال جديد</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((a, i) => (
          <Card key={a.id} className="flex flex-col">
            <div className="flex items-start gap-3">
              <IconBubble icon={a.icon} />
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{a.name}</p>
                <p className={cn("mt-1 text-xs leading-relaxed", a.description ? "text-muted" : "text-faint")}>{a.description || "لم تكتب رؤيتك في هذا المجال بعد."}</p>
              </div>
            </div>
            <div className="mt-3 flex items-center gap-1 border-t border-line pt-2">
              <Button variant="ghost" size="sm" onClick={() => setEditing(a)}><Icon name="edit" className="size-3.5" />تعديل</Button>
              <span className="flex-1" />
              <Button variant="ghost" size="icon" aria-label={`تقديم ${a.name}`} disabled={i === 0} onClick={() => move(a, -1)}><Icon name="arrow-up" className="size-4" /></Button>
              <Button variant="ghost" size="icon" aria-label={`تأخير ${a.name}`} disabled={i === visible.length - 1} onClick={() => move(a, 1)}><Icon name="arrow-down" className="size-4" /></Button>
            </div>
          </Card>
        ))}
      </div>
      {hidden.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>مجالات مخفية:</span>
          {hidden.map((a) => (
            <button key={a.id} type="button" onClick={() => void kernel.areas.save({ id: a.id, hidden: false })} className="flex items-center gap-1.5 rounded-xl border border-line px-2.5 py-1 hover:text-ink" title="إظهار">
              <Icon name="eye" className="size-3.5" />{a.name}
            </button>
          ))}
        </div>
      )}
      {editing && <AreaDialog key={editing === "new" ? "new" : editing.id} area={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function AreaDialog({ area, onClose }: { area?: LifeArea; onClose: () => void }) {
  const kernel = useKernel();
  const [name, setName] = useState(area?.name ?? "");
  const [icon, setIcon] = useState(area?.icon ?? "star");
  const [description, setDescription] = useState(area?.description ?? "");
  const [error, setError] = useState<string | null>(null);

  const run = async (action: () => Promise<unknown>) => {
    try {
      await action();
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={area ? "تعديل المجال" : "مجال جديد"}
      footer={
        <>
          {area && (area.builtIn
            ? <Button variant="danger" className="me-auto" onClick={() => run(() => kernel.areas.save({ id: area.id, hidden: true }))}><Icon name="eye-off" className="size-4" />إخفاء</Button>
            : <Button variant="danger" className="me-auto" onClick={() => run(() => kernel.areas.remove(area.id))}><Icon name="trash" className="size-4" />حذف</Button>)}
          <Button variant="ghost" onClick={onClose}>إلغاء</Button>
          <Button disabled={!name.trim()} onClick={() => run(() => kernel.areas.save({ id: area?.id, name, icon, description }))}>حفظ</Button>
        </>
      }
    >
      <Field label="اسم المجال"><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="مثال: التطوع" /></Field>
      <Field label="الأيقونة">
        <div className="flex flex-wrap gap-1.5">
          {AREA_ICONS.map((i) => (
            <button key={i} type="button" aria-label={i} aria-pressed={icon === i} onClick={() => setIcon(i)} className={cn("grid size-9 place-items-center rounded-xl", icon === i ? "bg-accent text-on-accent" : "bg-surface-2 text-muted")}>
              <Icon name={i} className="size-4" />
            </button>
          ))}
        </div>
      </Field>
      <Field label="رؤيتي في هذا المجال" hint="كيف تريد أن يكون هذا الجانب من حياتك؟">
        <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} />
      </Field>
      {area?.builtIn && <p className="text-[11px] text-muted"><Badge>مجال أساسي</Badge> يمكن إخفاؤه ولا يُحذف؛ الأهداف والعادات المرتبطة به تبقى كما هي.</p>}
      {area && !area.builtIn && <p className="text-[11px] text-muted">حذف المجال لا يحذف أهدافه أو عاداته، لكنها تصبح «بدون مجال».</p>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </Dialog>
  );
}
