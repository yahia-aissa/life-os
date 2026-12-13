import { formatDay, localDate } from "@life-os/kernel";
import { useQueryParam } from "@life-os/kernel/react";
import { cn, Icon, PageHeader } from "@life-os/ui";
import type { ReactNode } from "react";
import { BoardCard, BoardView } from "./BoardView";
import { useBoardImages, useVision, type VisionData } from "./hooks";
import { ReviewView } from "./ReviewView";
import { RolesView } from "./RolesView";
import { currentVision, FUTURE_SELF_SHEET, horizonLabel, LEGACY_SHEET, MISSION_SHEET, sheetProgress, yearsUntil } from "./service";
import { VISION_TABS, type VisionTab } from "./types";
import { AreaTags, SectionHead, SheetEditor, ToneIcon } from "./ui";
import { ValuesView } from "./ValuesView";
import { AreasVisions, Timeline, VisionsView, yearsText } from "./VisionsView";

export function VisionPage() {
  const { service, data } = useVision();
  const [tabParam, setTab] = useQueryParam("tab");
  const tab: VisionTab = VISION_TABS.some((t) => t.value === tabParam) ? (tabParam as VisionTab) : "home";
  if (!data) return null;
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="رؤيتي" subtitle="الرسالة والرؤية والقيم: المرجع الذي تعود إليه الأهداف والمشاريع والقرارات." />
      <nav className="-mx-4 mb-6 overflow-x-auto px-4 pb-1 md:mx-0 md:px-0" aria-label="أقسام رؤيتي">
        <div className="flex w-max gap-1 rounded-2xl border border-line bg-field p-1" role="tablist">
          {VISION_TABS.map((t) => (
            <button key={t.value} type="button" role="tab" aria-selected={tab === t.value} onClick={() => setTab(t.value === "home" ? null : t.value)}
              className={cn("inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition-colors", tab === t.value ? "bg-chip text-ink shadow-[var(--chip-shadow)]" : "text-muted hover:text-ink")}>
              <Icon name={t.icon} className="size-3.5" />{t.label}
            </button>
          ))}
        </div>
      </nav>
      <div key={tab} className="motion-safe:animate-[lifeos-rise_220ms_ease-out]">
        {tab === "home" && <Home data={data} go={(t) => setTab(t)} />}
        {tab === "mission" && (
          <SheetEditor def={MISSION_SHEET} data={data.mission} onSave={(k, t) => service.saveField(MISSION_SHEET, k, t)}
            lead="رسالتك هي لماذا تعيش وماذا تريد أن تقدّم. لا تحتاج إلى صياغة مثالية من أول مرة؛ اكتب ثم عُد وحسّن، فكل نسخة سابقة محفوظة." />
        )}
        {tab === "visions" && <VisionsView data={data} />}
        {tab === "self" && (
          <SheetEditor def={FUTURE_SELF_SHEET} data={data.futureSelf} onSave={(k, t) => service.saveField(FUTURE_SELF_SHEET, k, t)}
            lead="صف الشخص الذي تطمح أن تكون عليه، بالكلمات لا بالأرقام. هذه ليست درجة تقيس قيمتك، بل بوصلة تتجه إليها." />
        )}
        {tab === "values" && <ValuesView data={data} />}
        {tab === "roles" && <RolesView data={data} />}
        {tab === "board" && <BoardView data={data} />}
        {tab === "legacy" && (
          <SheetEditor def={LEGACY_SHEET} data={data.legacy} onSave={(k, t) => service.saveField(LEGACY_SHEET, k, t)}
            lead="ما الذي تريد أن يبقى بعدك؟ كل الحقول اختيارية؛ اكتب ما يحضرك الآن وعُد إليه مع الأيام." />
        )}
        {tab === "review" && <ReviewView data={data} />}
      </div>
    </div>
  );
}

/* ================================ dashboard ================================ */

function Home({ data, go }: { data: VisionData; go: (t: VisionTab) => void }) {
  const visions = data.visions.filter((v) => !v.archivedAt);
  const values = data.values.filter((v) => !v.archivedAt);
  const roles = data.roles.filter((r) => !r.archivedAt);
  const now = currentVision(data.visions);
  const lastReview = data.reviews[0];

  return (
    <div className="space-y-10">
      <MissionHero data={data} go={go} />

      <div className="grid gap-4 lg:grid-cols-3">
        {/* the vision that guides now */}
        <button type="button" onClick={() => go("visions")} className="group relative overflow-hidden rounded-3xl border border-line bg-[image:var(--card)] p-6 text-start shadow-[var(--card-shadow)] transition-colors hover:border-accent/50 lg:col-span-2">
          <span aria-hidden className="pointer-events-none absolute -bottom-20 start-[-3rem] size-56 rounded-full bg-[color:var(--sky)]/10 blur-3xl" />
          <span className="text-[11px] font-medium tracking-wide text-accent">الرؤية الحالية</span>
          {now ? (
            <>
              <span className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                <Icon name="telescope" className="size-3.5" />{horizonLabel(now)}
                {now.targetDate && <span className="text-faint">· {formatDay(now.targetDate, { year: true })} · {yearsText(yearsUntil(now.targetDate))}</span>}
              </span>
              <span className="mt-2 block font-display text-xl font-semibold leading-snug md:text-2xl">{now.title}</span>
              {now.description && <span className="mt-3 line-clamp-3 block max-w-2xl whitespace-pre-line text-sm leading-7 text-muted">{now.description}</span>}
              {now.ambitions.length > 0 && (
                <span className="mt-4 flex flex-wrap gap-1.5">{now.ambitions.slice(0, 5).map((a) => <span key={a} className="rounded-full bg-surface-2 px-2.5 py-1 text-[11px]">{a}</span>)}</span>
              )}
              <AreaTags ids={now.areaIds} className="mt-3" />
            </>
          ) : (
            <span className="mt-3 block text-sm leading-7 text-muted">لم تكتب رؤيتك بعد. كيف تريد أن تكون حياتك بعد 5 سنوات؟ وبعد 20؟ وفي مجملها؟ <span className="text-accent">ابدأ ←</span></span>
          )}
        </button>

        {/* last strategic review */}
        <button type="button" onClick={() => go("review")} className="flex flex-col rounded-3xl border border-line bg-surface p-6 text-start transition-colors hover:border-accent/50">
          <span className="text-[11px] font-medium tracking-wide text-accent">آخر مراجعة استراتيجية</span>
          {lastReview ? (
            <>
              <span className="mt-2 font-display text-lg font-semibold">{formatDay(lastReview.date, { year: true })}</span>
              <span className="text-xs text-muted">{daysAgo(lastReview.date)}</span>
              {lastReview.decisions.length > 0 && (
                <span className="mt-3 space-y-1 text-xs leading-6 text-muted">
                  {lastReview.decisions.slice(0, 3).map((d) => <span key={d} className="flex gap-1.5"><Icon name="check" className="mt-1 size-3 text-accent" />{d}</span>)}
                </span>
              )}
            </>
          ) : (
            <span className="mt-2 text-sm leading-7 text-muted">لم تراجع رؤيتك بعد. المراجعة السنوية تُبقي البوصلة صادقة.</span>
          )}
          <span className="mt-auto pt-4 text-xs text-accent">{lastReview ? "سجل المراجعات ←" : "ابدأ أول مراجعة ←"}</span>
        </button>
      </div>

      <section>
        <SectionHead eyebrow="الخط الزمني" title="رحلتي عبر السنين" action={<More onClick={() => go("visions")}>كل الرؤى</More>} />
        {visions.length ? <Timeline visions={visions} onOpen={() => go("visions")} compact /> : <Invite onClick={() => go("visions")}>أضف رؤية بعد 5 و10 و20 سنة لترى رحلتك على خط واحد.</Invite>}
      </section>

      <section>
        <SectionHead eyebrow="ما أؤمن به" title="قيمي ومبادئي" action={<More onClick={() => go("values")}>القيم</More>} />
        {values.length ? (
          <ul className="flex flex-wrap gap-2">
            {values.map((v, i) => (
              <li key={v.id}>
                <button type="button" onClick={() => go("values")} title={v.definition || undefined} className="flex items-center gap-2 rounded-2xl border border-line bg-surface py-1.5 pe-4 ps-1.5 transition-colors hover:bg-surface-2">
                  <ToneIcon icon={v.icon} color={v.color} size="sm" />
                  <span className="text-sm font-medium">{v.name}</span>
                  {i < 3 && <span className="text-[10px] text-faint">#{i + 1}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : <Invite onClick={() => go("values")}>اختر قيمك الأساسية ورتّبها حسب أولويتها.</Invite>}
        {data.mission.principles && <p className="mt-3 max-w-3xl whitespace-pre-line border-s-2 border-accent/50 ps-3 text-sm leading-7 text-muted">{data.mission.principles}</p>}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <SheetPreview title="الهوية المنشودة" eyebrow="من أطمح أن أكون" fields={FUTURE_SELF_SHEET.fields} data={data.futureSelf} onOpen={() => go("self")} empty="صف الشخص الذي تطمح أن تكونه: صفاته، وقدراته، ونمط حياته." />
        <section className="rounded-3xl border border-line bg-surface p-6">
          <SectionHead eyebrow="من أكون للآخرين" title="أدواري" action={<More onClick={() => go("roles")}>الأدوار</More>} className="mb-4" />
          {roles.length ? (
            <ul className="grid gap-2 sm:grid-cols-2">
              {roles.slice(0, 6).map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => go("roles")} className="flex w-full items-center gap-2.5 rounded-2xl px-2 py-1.5 text-start hover:bg-surface-2">
                    <ToneIcon icon={r.icon} color={r.color} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{r.name}</span>
                      {r.ambitions[0] && <span className="block truncate text-[11px] text-faint">{r.ambitions[0]}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : <Invite onClick={() => go("roles")}>حدّد أدوارك: ابن، زوج، أب، رائد أعمال…</Invite>}
        </section>
      </div>

      <AreasVisions visions={visions} limit={6} />

      <BoardPreview data={data} onOpen={() => go("board")} />

      <SheetPreview title="الإرث والأثر" eyebrow="ما يبقى بعدي" fields={LEGACY_SHEET.fields} data={data.legacy} onOpen={() => go("legacy")} empty="ما الأثر الذي تريد أن تتركه في عائلتك ومجتمعك وعملك؟" />
    </div>
  );
}

function MissionHero({ data, go }: { data: VisionData; go: (t: VisionTab) => void }) {
  const { mission, purpose } = data.mission;
  const progress = sheetProgress(MISSION_SHEET, data.mission);
  return (
    <section className="relative overflow-hidden rounded-[2rem] border border-line bg-[image:var(--card)] px-6 py-10 shadow-[var(--card-shadow)] md:px-12 md:py-14">
      <span aria-hidden className="pointer-events-none absolute -top-24 start-1/2 size-80 -translate-x-1/2 rounded-full bg-accent/15 blur-3xl rtl:translate-x-1/2" />
      <span aria-hidden className="pointer-events-none absolute -bottom-28 end-[-4rem] size-72 rounded-full bg-[color:var(--violet)]/10 blur-3xl" />
      <div className="relative mx-auto max-w-3xl text-center">
        <p className="text-[11px] font-medium tracking-[0.2em] text-accent">رسالتي في الحياة</p>
        {mission ? (
          <blockquote className="mt-4 font-display text-2xl font-semibold leading-[1.7] md:text-3xl md:leading-[1.7]">{mission}</blockquote>
        ) : (
          <button type="button" onClick={() => go("mission")} className="mt-4 font-display text-xl leading-relaxed text-muted hover:text-ink md:text-2xl">
            لماذا تعيش؟ وماذا تريد أن تقدّم؟<span className="mt-2 block text-sm text-accent">اكتب رسالتك ←</span>
          </button>
        )}
        {purpose && <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-muted">{purpose}</p>}
        <div className="mt-6 flex items-center justify-center gap-3 text-[11px] text-faint">
          <span>{progress.filled} من {progress.total} عناصر الرسالة مكتوبة</span>
          <span aria-hidden>·</span>
          <button type="button" onClick={() => go("mission")} className="text-accent hover:underline">{mission ? "تحرير الرسالة" : "ابدأ"}</button>
        </div>
      </div>
    </section>
  );
}

function SheetPreview({ title, eyebrow, fields, data, onOpen, empty }: { title: string; eyebrow: string; fields: typeof FUTURE_SELF_SHEET.fields; data: Record<string, string>; onOpen: () => void; empty: string }) {
  const filled = fields.filter((f) => data[f.key]?.trim());
  return (
    <section className="rounded-3xl border border-line bg-surface p-6">
      <SectionHead eyebrow={eyebrow} title={title} action={<More onClick={onOpen}>فتح</More>} className="mb-4" />
      {filled.length ? (
        <dl className="grid gap-4 sm:grid-cols-2">
          {filled.slice(0, 4).map((f) => (
            <div key={f.key}>
              <dt className="flex items-center gap-1.5 text-[11px] text-faint"><Icon name={f.icon} className="size-3.5 text-accent" />{f.label}</dt>
              <dd className="mt-1 line-clamp-3 whitespace-pre-line text-sm leading-7">{data[f.key]}</dd>
            </div>
          ))}
        </dl>
      ) : <Invite onClick={onOpen}>{empty}</Invite>}
    </section>
  );
}

function BoardPreview({ data, onOpen }: { data: VisionData; onOpen: () => void }) {
  const images = useBoardImages();
  const items = data.board.slice(0, 6);
  return (
    <section>
      <SectionHead eyebrow="ما أراه كل يوم" title="لوحة الرؤية" action={<More onClick={onOpen}>اللوحة كاملة</More>} />
      {items.length ? (
        <button type="button" onClick={onOpen} className="block w-full text-start" aria-label="فتح لوحة الرؤية">
          <span className="grid auto-rows-[110px] grid-flow-dense grid-cols-3 gap-2 md:auto-rows-[130px] md:grid-cols-6">
            {items.map((b) => (
              <span key={b.id} className={cn("min-h-0", b.size === "l" || b.size === "t" ? "row-span-2" : "", b.size === "l" || b.size === "w" ? "col-span-2" : "")}>
                <BoardCard item={b} image={b.imageId ? images?.get(b.imageId) : undefined} />
              </span>
            ))}
          </span>
        </button>
      ) : <Invite onClick={onOpen}>اجمع صوراً وعبارات تلهمك في لوحة واحدة.</Invite>}
    </section>
  );
}

function More({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return <button type="button" onClick={onClick} className="whitespace-nowrap text-xs text-accent hover:underline">{children} ←</button>;
}

function Invite({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="w-full rounded-2xl border border-dashed border-line p-4 text-start text-sm leading-7 text-muted transition-colors hover:border-accent hover:text-ink">
      {children}
    </button>
  );
}

function daysAgo(date: string) {
  const days = Math.round((Date.parse(localDate()) - Date.parse(date)) / 86_400_000);
  if (days <= 0) return "اليوم";
  if (days < 30) return `قبل ${days} يوماً`;
  if (days < 365) return `قبل ${Math.round(days / 30)} أشهر تقريباً`;
  return "قبل أكثر من سنة — حان وقت مراجعة جديدة";
}

