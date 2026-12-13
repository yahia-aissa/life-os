import { areaColor } from "@life-os/kernel";
import { AppLink, useAreas } from "@life-os/kernel/react";
import { Button, Card, CardHeader, cn, Icon, Input, PageHeader, Textarea } from "@life-os/ui";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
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

/** Summary of the person's vision per area; editing lives in the Life Areas page. */
function AreasSection() {
  const { areas } = useAreas();
  const roots = areas.filter((a) => !a.hidden && !a.parentId);
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">رؤيتي في كل مجال</h2>
          <p className="text-xs text-muted">ما تطمح إليه في كل جانب من حياتك. التفاصيل والإدارة في صفحة «مجالات الحياة».</p>
        </div>
        <AppLink to="/areas" className="shrink-0 whitespace-nowrap rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs hover:bg-line">مجالات الحياة</AppLink>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {roots.map((a) => (
          <AppLink key={a.id} to={`/areas?id=${a.id}&tab=vision`} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 transition-colors hover:border-[color:var(--area)]" style={{ "--area": areaColor(a) } as CSSProperties}>
            <span className="grid size-9 shrink-0 place-items-center rounded-xl" style={{ background: "color-mix(in srgb, var(--area) 16%, transparent)", color: "var(--area)" }}>
              <Icon name={a.icon} className="size-[18px]" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold">{a.name}</span>
              <span className={cn("mt-1 block text-xs leading-relaxed", a.vision ? "text-muted" : "text-faint")}>{a.vision || "اكتب رؤيتك في هذا المجال ←"}</span>
            </span>
          </AppLink>
        ))}
      </div>
    </section>
  );
}
