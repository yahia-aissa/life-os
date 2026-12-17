import { formatDay, localDate, matchesSearch } from "@life-os/kernel";
import { AppLink, AreaOptions, useKernel, useLiveQuery, useModuleContext, usePin, useQueryParam } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, ChoiceChips, cn, Dialog, EmptyState, EntityPicker, Field, Icon, Input, PageHeader, PinToggle, Select, Stat, SwitchField, Tabs, Textarea, type PickableItem } from "@life-os/ui";
import { useEffect, useMemo, useRef, useState } from "react";
import { createVocalService, overview, recordingTimeline } from "./service";
import { EXERCISE_CATEGORIES, EXERCISE_ENTITY, MAX_MEDIA_BYTES, MODULE_ID, PIECE_ENTITY, PIECE_STATUS_LABEL, PROGRAM_ENTITY, PROGRAM_ID, RECORDING_KIND_LABEL, type Exercise, type ExerciseCategory, type Piece, type PieceStatus, type Recording, type RecordingKind } from "./types";

export type VocalTab = "overview" | "program" | "library" | "log" | "recordings";
export const VOCAL_TABS: { value: VocalTab; label: string }[] = [
  { value: "overview", label: "لوحة القيادة" },
  { value: "program", label: "البرنامج التدريبي" },
  { value: "library", label: "المكتبة الإنشادية" },
  { value: "log", label: "سجل التدريبات" },
  { value: "recordings", label: "التسجيلات" },
];
const WEEKDAYS = ["الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
/** Suggestions only (free text): the common maqamat and characters. */
const MAQAMAT = ["بياتي", "رست", "صبا", "حجاز", "نهاوند", "سيكاه", "عجم", "كرد"];
const MOODS = ["حماسي", "وجداني", "مديح نبوي", "وطني", "تربوي", "ابتهال"];
const STATUS_ITEMS = (Object.keys(PIECE_STATUS_LABEL) as PieceStatus[]).map((s) => ({ value: s, label: PIECE_STATUS_LABEL[s] }));
const monthLabel = (m: string) => new Intl.DateTimeFormat("ar-u-nu-latn", { month: "long", year: "numeric" }).format(new Date(`${m}-15T12:00:00`));
const sizeLabel = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} م.ب` : `${Math.max(1, Math.round(b / 1024))} ك.ب`);
const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("تعذّرت قراءة الملف"));
    r.readAsDataURL(file);
  });
}

function useVocal() {
  const ctx = useModuleContext(MODULE_ID);
  const service = useMemo(() => createVocalService(ctx), [ctx]);
  const data = useLiveQuery(async () => {
    const [exercises, pieces, sessions, recordings, settings] = await Promise.all([service.listExercises(), service.listPieces(), service.listSessions(), service.listRecordings(), service.getSettings()]);
    return { exercises, pieces, sessions, recordings, settings };
  }, [service]);
  return { service, data };
}
type VocalData = NonNullable<ReturnType<typeof useVocal>["data"]>;
type Service = ReturnType<typeof createVocalService>;
type Open = { type: "session"; pieceId?: string } | { type: "recording"; pieceId?: string } | { type: "exercise"; exercise?: Exercise } | { type: "piece"; piece?: Piece } | { type: "schedule" } | { type: "settings" } | null;

export function VocalPage() {
  const { service, data } = useVocal();
  const kernel = useKernel();
  const [tabParam, setTab] = useQueryParam("tab");
  const [pieceId, setPieceId] = useQueryParam("piece");
  const [open, setOpen] = useState<Open>(null);
  const [msg, setMsg] = useState("");
  const pin = usePin({ type: "page", id: "vocal" });
  const tab: VocalTab = VOCAL_TABS.some((t) => t.value === tabParam) ? (tabParam as VocalTab) : "overview";
  if (!data) return <div className="mx-auto h-40 max-w-5xl animate-pulse rounded-3xl bg-surface-2" aria-label="يحمّل" />;
  const startTimer = async (refType: string, refId: string, title: string) => {
    setMsg("");
    try { await kernel.runTool("calendar_start_timer", { title, refType, refId, category: "personal" }); setMsg("بدأ المؤقت في «تتبع الوقت»؛ عند إيقافه تُسجَّل الحصة هنا."); } catch (e) { setMsg(e instanceof Error ? e.message : String(e)); }
  };
  const piece = pieceId ? data.pieces.find((p) => p.id === pieceId) : undefined;
  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        title="الإنشاد والتطوير الفني"
        subtitle="برنامجك التدريبي، أناشيدك، حصصك وتسجيلاتك."
        action={
          <div className="flex flex-wrap gap-2">
            <PinToggle pinned={pin.pinned} toggle={pin.toggle} label="الإنشاد والتطوير الفني" />
            <Button variant="ghost" onClick={() => setOpen({ type: "settings" })}><Icon name="settings" className="size-4" />الإعدادات</Button>
            <Button onClick={() => setOpen({ type: "session" })}><Icon name="plus" className="size-4" />حصة تدريب</Button>
          </div>
        }
      />
      <div className="mb-4 overflow-x-auto pb-1"><Tabs value={tab} onChange={(v) => { setPieceId(null); setTab(v === "overview" ? null : v); }} items={VOCAL_TABS} /></div>
      {msg && <p role="status" className="mb-3 text-xs text-muted">{msg}</p>}
      {tab === "overview" && <Overview data={data} service={service} setOpen={setOpen} setTab={setTab} startTimer={startTimer} />}
      {tab === "program" && <Program data={data} setOpen={setOpen} startTimer={startTimer} />}
      {tab === "library" && (pieceId ? (piece ? <PieceDetail data={data} piece={piece} service={service} setOpen={setOpen} onBack={() => setPieceId(null)} startTimer={startTimer} /> : <Card><p className="mb-3 text-sm">النشيد غير موجود أو حُذف.</p><Button size="sm" variant="ghost" onClick={() => setPieceId(null)}>المكتبة</Button></Card>) : <Library data={data} setOpen={setOpen} openPiece={setPieceId} />)}
      {tab === "log" && <Log data={data} service={service} setOpen={setOpen} />}
      {tab === "recordings" && <Recordings data={data} service={service} setOpen={setOpen} />}

      {open?.type === "session" && <SessionDialog data={data} service={service} pieceId={open.pieceId} onClose={() => setOpen(null)} />}
      {open?.type === "recording" && <RecordingDialog data={data} service={service} pieceId={open.pieceId} onClose={() => setOpen(null)} />}
      {open?.type === "exercise" && <ExerciseDialog data={data} service={service} exercise={open.exercise} onClose={() => setOpen(null)} />}
      {open?.type === "piece" && <PieceDialog data={data} service={service} piece={open.piece} onClose={() => setOpen(null)} onSaved={(id) => { setOpen(null); if (!open.piece) { setTab("library"); setPieceId(id); } }} />}
      {open?.type === "schedule" && <ScheduleDialog service={service} onClose={() => setOpen(null)} />}
      {open?.type === "settings" && <SettingsDialog data={data} service={service} onClose={() => setOpen(null)} />}
    </div>
  );
}

/* -------------------------------- overview ------------------------------- */
function Overview({ data, service, setOpen, setTab, startTimer }: { data: VocalData; service: Service; setOpen: (o: Open) => void; setTab: (t: string | null) => void; startTimer: (t: string, id: string, title: string) => void }) {
  const kernel = useKernel();
  const today = localDate();
  const o = overview(data.sessions, data.recordings, data.pieces, today);
  const upcoming = useLiveQuery(() => service.upcoming(7, today), [service, today]);
  const area = useLiveQuery(async () => (data.settings.areaId ? (await kernel.areas.list()).find((a) => a.id === data.settings.areaId) : undefined), [kernel, data.settings.areaId]);
  const pieceName = (id: string) => data.pieces.find((p) => p.id === id)?.title;
  const exName = (id: string) => data.exercises.find((e) => e.id === id)?.title;
  const empty = !data.exercises.length && !data.pieces.length && !data.sessions.length && !data.recordings.length;
  return (
    <div className="space-y-4">
      {empty && (
        <Card>
          <EmptyState icon="mic" title="ابدأ برنامجك الفني" hint="أضف تمارين الصوت والتنفس والصولفاج والمقامات والإيقاع إلى برنامجك، ونشيداً تتعلمه، ثم سجّل حصصك وتسجيلاتك لتتابع تطورك." />
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => setOpen({ type: "exercise" })}><Icon name="plus" className="size-4" />تمرين</Button>
            <Button variant="subtle" onClick={() => setOpen({ type: "piece" })}><Icon name="music" className="size-4" />نشيد</Button>
          </div>
        </Card>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat icon="clock" label="التدريب هذا الأسبوع" value={`${o.minutesWeek} د`} delta={`${o.sessionsWeek} حصة`} />
        <Stat icon="music" label="أناشيد قيد التعلم" value={o.learning.length} delta={`${o.mastered} متقن`} />
        <Stat icon="mic" label="تسجيلات هذا الشهر" value={o.recordingsMonth} delta={`${data.recordings.length} تسجيلاً في المجموع`} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="التدريبات القادمة" icon="calendar" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "schedule" })}><Icon name="plus" className="size-3.5" />جدولة</Button>} />
          {upcoming === undefined ? <p className="text-xs text-muted">…</p> : upcoming.length ? (
            <ul className="space-y-1.5 text-sm">{upcoming.slice(0, 6).map((b) => (
              <li key={`${b.eventId}-${b.date}`} className="flex items-center gap-2">
                <span className="w-28 text-xs text-muted">{b.date === today ? "اليوم" : formatDay(b.date, { weekday: true })}</span>
                <span className="w-20 text-xs tabular-nums">{b.start ?? "—"}{b.end ? `–${b.end}` : ""}</span>
                <span className="min-w-0 flex-1 truncate">{b.title}</span>
              </li>
            ))}</ul>
          ) : <p className="text-xs text-muted">لا تدريب مجدول في الأيام السبعة القادمة. «جدولة» تضيف وقتاً متكرراً للبرنامج في التقويم.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" variant="subtle" onClick={() => startTimer(PROGRAM_ENTITY, PROGRAM_ID, "التدريب الصوتي")}><Icon name="play" className="size-3.5" />ابدأ التدريب الآن</Button>
            <AppLink to="/calendar" className="self-center text-xs text-muted hover:text-accent">التقويم</AppLink>
          </div>
        </Card>
        <Card>
          <CardHeader title="أناشيد قيد التعلم" icon="music" action={<Button size="sm" variant="ghost" onClick={() => setTab("library")}>المكتبة</Button>} />
          {o.learning.length ? (
            <ul className="space-y-1.5">{o.learning.map((p) => (
              <li key={p.id} className="flex items-center gap-2 text-sm">
                <AppLink to={`/vocal?tab=library&piece=${p.id}`} className="min-w-0 flex-1 truncate hover:text-accent">{p.title}</AppLink>
                {p.maqam && <Badge>{p.maqam}</Badge>}
                <Button size="icon" variant="ghost" className="size-7" aria-label={`تدرب على ${p.title}`} onClick={() => setOpen({ type: "session", pieceId: p.id })}><Icon name="plus" className="size-3.5" /></Button>
              </li>
            ))}</ul>
          ) : <p className="text-xs text-muted">اجعل نشيداً «قيد التعلم» من المكتبة ليظهر هنا.</p>}
        </Card>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title="الأنشطة الأخيرة" icon="history" />
          {o.activity.length ? (
            <ul className="space-y-1.5 text-sm">{o.activity.slice(0, 8).map((a) => (
              <li key={a.id} className="flex items-start gap-2">
                <Icon name={a.kind === "session" ? "clock" : "mic"} className="mt-0.5 size-4 text-muted" />
                <span className="w-24 text-xs text-muted">{formatDay(a.date)}</span>
                <span className="min-w-0 flex-1">{a.kind === "session"
                  ? <>حصة {a.session.minutes} د{[...a.session.exerciseIds.map(exName), ...a.session.pieceIds.map(pieceName)].filter(Boolean).length ? <span className="text-xs text-muted"> · {[...a.session.exerciseIds.map(exName), ...a.session.pieceIds.map(pieceName)].filter(Boolean).join("، ")}</span> : null}</>
                  : <>تسجيل: {a.recording.title}</>}
                </span>
              </li>
            ))}</ul>
          ) : <p className="text-xs text-muted">ستظهر هنا حصصك وتسجيلاتك الأخيرة.</p>}
        </Card>
        <ArtSkills data={data} service={service} />
      </div>
      {!data.settings.areaId || area === null ? null : area === undefined && data.settings.areaId ? (
        <p className="text-center text-xs text-muted">المجال المرتبط غير موجود؛ اختر مجالاً من <button type="button" className="text-accent" onClick={() => setOpen({ type: "settings" })}>الإعدادات</button>.</p>
      ) : (
        <p className="text-center text-xs text-muted">مرتبطة بمجال «{area?.name}» وتظهر في صفحته. {!data.settings.habitId && <>يمكنك ربط عادة تدريب من <button type="button" className="text-accent" onClick={() => setOpen({ type: "settings" })}>الإعدادات</button>.</>}</p>
      )}
    </div>
  );
}

/** Artistic skills = learning skills by reference (level, roadmap and resources stay there). */
function ArtSkills({ data, service }: { data: VocalData; service: Service }) {
  const kernel = useKernel();
  const [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const skills = useLiveQuery(async () => Promise.all(data.settings.skillIds.map(async (id) => ({ id, info: await kernel.entities.resolve({ type: "skill", id }) }))), [kernel, data.settings.skillIds.join()]);
  return (
    <Card>
      <CardHeader title="المهارات الفنية" icon="growth" action={<div className="flex gap-1"><Button size="sm" variant="ghost" onClick={() => setAdding(true)}><Icon name="plus" className="size-3.5" />مهارة</Button><Button size="sm" variant="ghost" onClick={() => setPicking(true)}><Icon name="link" className="size-3.5" />ربط</Button></div>} />
      {skills?.length ? (
        <ul className="space-y-1.5">{skills.map(({ id, info }) => (
          <li key={id} className="flex items-center gap-2 text-sm">
            <Icon name="growth" className="size-4 text-muted" />
            {info ? <AppLink to={info.path} className="min-w-0 flex-1 truncate hover:text-accent">{info.title}<span className="ms-1 text-[11px] text-muted">{info.subtitle?.replace(/^مهارة · /, "")}</span></AppLink> : <span className="flex-1 text-muted">مهارة غير متاحة</span>}
            <button type="button" aria-label={`إزالة ${info?.title ?? "المهارة"} من المهارات الفنية`} className="text-faint hover:text-danger" onClick={() => service.toggleSkill(id)}><Icon name="close" className="size-3.5" /></button>
          </li>
        ))}</ul>
      ) : <p className="text-xs text-muted">الأداء، الصولفاج، المقامات… تُدار في «التعلم ← المهارات» بمستواها ومسار تعلمها ومواردها، وتظهر هنا بالإشارة.</p>}
      {picking && <EntityPicker title="اختر مهارة" onClose={() => setPicking(false)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === "skill" && !data.settings.skillIds.includes(x.id))} onPick={(i) => service.toggleSkill(i.id)} />}
      {adding && (
        <Dialog open onClose={() => setAdding(false)} title="مهارة فنية جديدة" footer={<><Button variant="ghost" onClick={() => setAdding(false)}>إلغاء</Button><Button disabled={!name.trim()} onClick={async () => { try { const k = await kernel.runTool<{ id: string }>("learning_create_skill", { name, category: "فنون", current: "beginner" }); await service.toggleSkill(k.id); setAdding(false); setName(""); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>إضافة</Button></>}>
          <Field label="المهارة" hint="تُضاف إلى «التعلم ← المهارات» بتصنيف «فنون»؛ حدد هناك مستواك ومسار تعلمها."><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="الصولفاج، الأداء المقامي، التحكم في النفس…" /></Field>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </Dialog>
      )}
    </Card>
  );
}

/* -------------------------------- program -------------------------------- */
function Program({ data, setOpen, startTimer }: { data: VocalData; setOpen: (o: Open) => void; startTimer: (t: string, id: string, title: string) => void }) {
  const kernel = useKernel();
  const skillOf = useLiveQuery(async () => {
    const m = new Map<string, { title: string; path: string }>();
    for (const e of data.exercises) {
      const l = (await kernel.links.from({ type: EXERCISE_ENTITY, id: e.id }, "practice")).find((x) => x.targetType === "skill");
      const info = l && (await kernel.entities.resolve({ type: "skill", id: l.targetId }));
      if (info) m.set(e.id, { title: info.title, path: info.path });
    }
    return m;
  }, [kernel, data.exercises]);
  const active = data.exercises.filter((e) => e.active);
  const total = active.reduce((t, e) => t + e.minutes, 0);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="flex-1 text-sm text-muted">{active.length ? `${active.length} تمريناً في البرنامج · نحو ${total} دقيقة للحصة الكاملة` : "رتّب تمارينك حسب النوع؛ التمرين خارج البرنامج يبقى محفوظاً."}</p>
        <Button variant="ghost" onClick={() => setOpen({ type: "schedule" })}><Icon name="calendar" className="size-4" />جدولة في التقويم</Button>
        <Button onClick={() => setOpen({ type: "exercise" })}><Icon name="plus" className="size-4" />تمرين</Button>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {EXERCISE_CATEGORIES.map((c) => {
          const list = data.exercises.filter((e) => e.category === c.id);
          return (
            <Card key={c.id}>
              <CardHeader title={c.label} icon={c.icon} action={<Button size="icon" variant="ghost" className="size-8" aria-label={`إضافة تمرين: ${c.label}`} onClick={() => setOpen({ type: "exercise", exercise: { category: c.id } as Exercise })}><Icon name="plus" className="size-4" /></Button>} />
              {list.length ? (
                <ul className="space-y-2">{list.map((e) => (
                  <li key={e.id} className={cn("flex items-start gap-2 rounded-2xl border border-line p-2.5", !e.active && "opacity-60")}>
                    <button type="button" className="min-w-0 flex-1 text-start" onClick={() => setOpen({ type: "exercise", exercise: e })}>
                      <span className="block text-sm font-medium">{e.title} <span className="text-xs font-normal text-muted">· {e.minutes} د{!e.active ? " · خارج البرنامج" : ""}</span></span>
                      {e.description && <span className="block text-xs text-muted">{e.description}</span>}
                    </button>
                    {skillOf?.get(e.id) && <AppLink to={skillOf.get(e.id)!.path} className="text-[11px] text-accent hover:underline">{skillOf.get(e.id)!.title}</AppLink>}
                    <Button size="icon" variant="ghost" className="size-7" aria-label={`مؤقت: ${e.title}`} onClick={() => startTimer(EXERCISE_ENTITY, e.id, e.title)}><Icon name="play" className="size-3.5" /></Button>
                  </li>
                ))}</ul>
              ) : <p className="text-xs text-muted">لا تمارين بعد.</p>}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

/* -------------------------------- library -------------------------------- */
function Library({ data, setOpen, openPiece }: { data: VocalData; setOpen: (o: Open) => void; openPiece: (id: string) => void }) {
  const [q, setQ] = useState("");
  const [maqam, setMaqam] = useState("");
  const [mood, setMood] = useState("");
  const [status, setStatus] = useState<PieceStatus | "">("");
  const maqamat = [...new Set(data.pieces.map((p) => p.maqam).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
  const moods = [...new Set(data.pieces.map((p) => p.mood).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));
  const list = data.pieces.filter((p) => (!maqam || p.maqam === maqam) && (!mood || p.mood === mood) && (!status || p.status === status) && (!q || matchesSearch(`${p.title} ${p.author} ${p.maqam} ${p.mood}`, q)));
  const recCount = (id: string) => data.recordings.filter((r) => r.pieceId === id).length;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالعنوان أو المنشد أو المقام…" aria-label="بحث في الأناشيد" className="min-w-44 flex-1" />
        <Select aria-label="المقام" value={maqam} onChange={(e) => setMaqam(e.target.value)} className="w-32"><option value="">كل المقامات</option>{maqamat.map((m) => <option key={m} value={m}>{m}</option>)}</Select>
        <Select aria-label="الطابع" value={mood} onChange={(e) => setMood(e.target.value)} className="w-32"><option value="">كل الطبوع</option>{moods.map((m) => <option key={m} value={m}>{m}</option>)}</Select>
        <Select aria-label="حالة التعلم" value={status} onChange={(e) => setStatus(e.target.value as PieceStatus | "")} className="w-36"><option value="">كل الحالات</option>{STATUS_ITEMS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</Select>
        <Button onClick={() => setOpen({ type: "piece" })}><Icon name="plus" className="size-4" />نشيد</Button>
      </div>
      {!data.pieces.length ? (
        <Card><EmptyState icon="music" title="المكتبة الإنشادية فارغة" hint="أضف الأناشيد التي تتعلمها أو تريد تعلمها، بمقامها وطابعها، ثم أرفق بها التسجيلات والملفات والروابط." /></Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((p) => (
            <Card key={p.id}>
              <button type="button" onClick={() => openPiece(p.id)} className="block w-full text-start">
                <span className="flex items-center gap-2"><span className="flex-1 font-semibold">{p.title}</span><Badge tone={p.status === "learning" ? "accent" : "neutral"}>{PIECE_STATUS_LABEL[p.status]}</Badge></span>
                <span className="block text-xs text-muted">{[p.author, p.maqam && `مقام ${p.maqam}`, p.mood].filter(Boolean).join(" · ") || "—"}</span>
                <span className="mt-2 flex gap-3 text-[11px] text-muted">
                  <span>{recCount(p.id)} تسجيل شخصي</span><span>{p.attachments.length} ملف</span><span>{p.links.length} رابط</span>
                </span>
              </button>
            </Card>
          ))}
          {!list.length && <p className="text-sm text-muted">لا أناشيد تطابق التصفية.</p>}
        </div>
      )}
    </div>
  );
}

function PieceDetail({ data, piece: p, service, setOpen, onBack, startTimer }: { data: VocalData; piece: Piece; service: Service; setOpen: (o: Open) => void; onBack: () => void; startTimer: (t: string, id: string, title: string) => void }) {
  const kernel = useKernel();
  const pin = usePin({ type: PIECE_ENTITY, id: p.id });
  const me = { type: PIECE_ENTITY, id: p.id };
  const [picking, setPicking] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const linked = useLiveQuery(async () => {
    const out = await kernel.links.from(me, "serves");
    return (await Promise.all(out.map(async (l) => ({ id: l.id, info: await kernel.entities.resolve({ type: l.targetType, id: l.targetId }) })))).filter((x) => x.info);
  }, [kernel, p.id]);
  const recs = data.recordings.filter((r) => r.pieceId === p.id);
  const sessions = data.sessions.filter((s) => s.pieceIds.includes(p.id));
  const minutes = sessions.reduce((t, s) => t + s.minutes, 0);
  const attach = async (files: FileList | null) => {
    setError("");
    for (const f of Array.from(files ?? [])) {
      try {
        if (f.size > MAX_MEDIA_BYTES) throw new Error(`«${f.name}» أكبر من ${MAX_MEDIA_BYTES / 1048576} م.ب`);
        await service.addAttachment(p.id, { name: f.name, mime: f.type, data: await readFile(f) });
      } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    }
    if (fileRef.current) fileRef.current.value = "";
  };
  return (
    <div className="space-y-4">
      <Button variant="ghost" size="sm" onClick={onBack}><Icon name="chevron-start" className="size-4" />المكتبة</Button>
      <Card>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1 space-y-1">
            <h2 className="text-xl font-semibold">{p.title}</h2>
            <p className="text-sm text-muted">{[p.author, p.maqam && `مقام ${p.maqam}`, p.mood, minutes ? `${minutes} دقيقة تدريب` : ""].filter(Boolean).join(" · ")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setOpen({ type: "session", pieceId: p.id })}><Icon name="plus" className="size-3.5" />حصة</Button>
            <Button size="sm" variant="subtle" onClick={() => startTimer(PIECE_ENTITY, p.id, p.title)}><Icon name="play" className="size-3.5" />مؤقت</Button>
            <Button size="sm" variant="ghost" onClick={() => setOpen({ type: "piece", piece: p })}><Icon name="edit" className="size-3.5" />تعديل</Button>
            <PinToggle pinned={pin.pinned} toggle={pin.toggle} label={p.title} />
          </div>
        </div>
        <div className="mt-3"><ChoiceChips value={p.status} onChange={(s) => service.setPieceStatus(p.id, s)} items={STATUS_ITEMS} /></div>
        {p.note && <p className="mt-3 text-sm">{p.note}</p>}
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader title={`الملفات والتسجيلات المرجعية (${p.attachments.length})`} icon="file" action={<Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()}><Icon name="upload" className="size-3.5" />إرفاق</Button>} />
          <input ref={fileRef} type="file" multiple className="hidden" aria-label="إرفاق ملف بالنشيد" onChange={(e) => attach(e.target.files)} />
          {p.attachments.length ? (
            <ul className="space-y-2">{p.attachments.map((a) => (
              <li key={a.id} className="space-y-1">
                <div className="flex items-center gap-2 text-sm">
                  <Icon name={a.mime.startsWith("audio/") ? "audio" : "file"} className="size-4 text-muted" />
                  <span className="min-w-0 flex-1 truncate">{a.name} <span className="text-[11px] text-muted">{sizeLabel(a.size)}</span></span>
                  {!a.mime.startsWith("audio/") && <MediaDownload service={service} mediaId={a.mediaId} name={a.name} />}
                  <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف ${a.name}`} onClick={() => service.removeAttachment(p.id, a.id)}><Icon name="trash" className="size-3.5" /></Button>
                </div>
                {a.mime.startsWith("audio/") && <MediaPlayer service={service} mediaId={a.mediaId} />}
              </li>
            ))}</ul>
          ) : <p className="text-xs text-muted">تسجيل مرجعي للنشيد، النوتة، الكلمات بصيغة PDF… (حتى {MAX_MEDIA_BYTES / 1048576} م.ب للملف، تبقى على هذا الجهاز).</p>}
          {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
        </Card>
        <Card>
          <CardHeader title={`الروابط (${p.links.length})`} icon="link" action={<Button size="sm" variant="ghost" onClick={() => setLinkOpen(true)}><Icon name="plus" className="size-3.5" />رابط</Button>} />
          {p.links.length ? (
            <ul className="space-y-1.5">{p.links.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-sm">
                <Icon name="link" className="size-4 text-muted" />
                <a href={l.url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 truncate hover:text-accent">{l.title}</a>
                <button type="button" aria-label={`حذف الرابط ${l.title}`} className="text-faint hover:text-danger" onClick={() => service.removeLink(p.id, l.id)}><Icon name="close" className="size-3.5" /></button>
              </li>
            ))}</ul>
          ) : <p className="text-xs text-muted">أداء على يوتيوب، صفحة الكلمات…</p>}
          <p className="mb-1 mt-4 text-xs font-semibold text-muted">يخدم هدفاً أو مشروعاً</p>
          {linked?.length ? (
            <ul className="space-y-1">{linked.map((l) => (
              <li key={l.id} className="flex items-center gap-2 text-sm">
                <Icon name={l.info!.icon} className="size-4 text-muted" />
                <AppLink to={l.info!.path} className="min-w-0 flex-1 truncate hover:text-accent">{l.info!.title}</AppLink>
                <button type="button" aria-label={`إزالة ربط ${l.info!.title}`} className="text-faint hover:text-danger" onClick={() => kernel.links.unlink(l.id)}><Icon name="close" className="size-3.5" /></button>
              </li>
            ))}</ul>
          ) : null}
          <Button size="sm" variant="subtle" className="mt-2" onClick={() => setPicking(true)}><Icon name="goals" className="size-3.5" />ربط بهدف أو مشروع</Button>
        </Card>
      </div>
      {p.lyrics && <Card><CardHeader title="الكلمات" icon="file" /><p className="whitespace-pre-line text-sm leading-8">{p.lyrics}</p></Card>}
      <Card>
        <CardHeader title={`تسجيلاتي لهذا النشيد (${recs.length})`} icon="mic" action={<Button size="sm" variant="ghost" onClick={() => setOpen({ type: "recording", pieceId: p.id })}><Icon name="plus" className="size-3.5" />تسجيل</Button>} />
        {recs.length ? <RecordingList recs={recs} data={data} service={service} /> : <p className="text-xs text-muted">سجّل أداءك من وقت لآخر وقارن التسجيلات لترى تطورك.</p>}
      </Card>
      <div className="flex justify-center"><Button size="sm" variant="ghost" className="text-danger" onClick={() => setConfirm(true)}><Icon name="trash" className="size-3.5" />حذف النشيد</Button></div>
      {picking && <EntityPicker title="اختر هدفاً أو مشروعاً" onClose={() => setPicking(false)} search={async (q): Promise<PickableItem[]> => (await kernel.entities.search(q, 40)).filter((x) => x.type === "goal" || x.type === "project")} onPick={(i) => kernel.links.link(me, { type: i.type, id: i.id }, "serves")} />}
      {linkOpen && <LinkDialog onClose={() => setLinkOpen(false)} onSave={(l) => service.addLink(p.id, l)} />}
      {confirm && (
        <Dialog open onClose={() => setConfirm(false)} title={`حذف «${p.title}»؟`} footer={<><Button variant="ghost" onClick={() => setConfirm(false)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removePiece(p.id); onBack(); }}>حذف</Button></>}>
          <p className="text-sm">يُحذف النشيد وملفاته المرفقة. تسجيلاتك الشخصية وحصصك تبقى في السجل.</p>
        </Dialog>
      )}
    </div>
  );
}

function LinkDialog({ onClose, onSave }: { onClose: () => void; onSave: (l: { title: string; url: string }) => Promise<void> }) {
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title="رابط" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!url.trim()} onClick={async () => { try { await onSave({ title, url }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="العنوان (اختياري)"><Input autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
        <Field label="الرابط"><Input dir="ltr" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

/* --------------------------------- media --------------------------------- */
function MediaPlayer({ service, mediaId }: { service: Service; mediaId: string }) {
  const src = useLiveQuery(() => service.mediaData(mediaId).then((d) => d ?? null), [service, mediaId]);
  if (src === undefined) return null;
  if (src === null) return <p className="text-[11px] text-muted">الملف محفوظ على جهاز آخر (الملفات الصوتية لا تُزامَن).</p>;
  return <audio controls preload="none" src={src} className="h-9 w-full" />;
}
function MediaDownload({ service, mediaId, name }: { service: Service; mediaId: string; name: string }) {
  const src = useLiveQuery(() => service.mediaData(mediaId).then((d) => d ?? null), [service, mediaId]);
  if (!src) return src === null ? <span className="text-[11px] text-muted">على جهاز آخر</span> : null;
  return <a href={src} download={name} className="text-xs text-accent hover:underline">تنزيل</a>;
}

function RecordingList({ recs, data, service }: { recs: Recording[]; data: VocalData; service: Service }) {
  const [confirm, setConfirm] = useState<Recording | null>(null);
  return (
    <>
      <ul className="space-y-3">{recs.map((r) => {
        const piece = r.pieceId ? data.pieces.find((p) => p.id === r.pieceId) : undefined;
        return (
          <li key={r.id} className="rounded-2xl border border-line p-3">
            <div className="mb-1 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{r.title}</span>
              <Badge>{RECORDING_KIND_LABEL[r.kind]}</Badge>
              {piece && <AppLink to={`/vocal?tab=library&piece=${piece.id}`} className="text-xs text-accent hover:underline">{piece.title}</AppLink>}
              <span className="flex-1 text-end text-xs text-muted">{formatDay(r.date, { year: true })}{r.duration ? ` · ${clock(r.duration)}` : ""} · {sizeLabel(r.size)}</span>
              <Button size="icon" variant="ghost" className="size-7" aria-label={`حذف التسجيل ${r.title}`} onClick={() => setConfirm(r)}><Icon name="trash" className="size-3.5" /></Button>
            </div>
            <MediaPlayer service={service} mediaId={r.mediaId} />
            {r.note && <p className="mt-1 text-xs text-muted">{r.note}</p>}
          </li>
        );
      })}</ul>
      {confirm && (
        <Dialog open onClose={() => setConfirm(null)} title="حذف التسجيل؟" footer={<><Button variant="ghost" onClick={() => setConfirm(null)}>إلغاء</Button><Button variant="danger" onClick={async () => { await service.removeRecording(confirm.id); setConfirm(null); }}>حذف</Button></>}>
          <p className="text-sm">يُحذف «{confirm.title}» وملفه الصوتي من هذا الجهاز.</p>
        </Dialog>
      )}
    </>
  );
}

/* ---------------------------------- log ---------------------------------- */
function Log({ data, service, setOpen }: { data: VocalData; service: Service; setOpen: (o: Open) => void }) {
  const name = (id: string) => data.exercises.find((e) => e.id === id)?.title ?? data.pieces.find((p) => p.id === id)?.title;
  const total = data.sessions.reduce((t, s) => t + s.minutes, 0);
  return (
    <Card>
      <CardHeader title={`سجل التدريبات (${data.sessions.length})`} icon="history" action={<Button size="sm" onClick={() => setOpen({ type: "session" })}><Icon name="plus" className="size-3.5" />حصة</Button>} />
      {data.sessions.length ? (
        <>
          <p className="mb-2 text-xs text-muted">المجموع: {total} دقيقة</p>
          <ul className="divide-y divide-line/60">{data.sessions.map((s) => {
            const items = [...s.exerciseIds, ...s.pieceIds].map(name).filter(Boolean);
            return (
              <li key={s.id} className="flex flex-wrap items-start gap-3 py-2 text-sm">
                <span className="w-28 text-xs text-muted">{formatDay(s.date, { weekday: true })}</span>
                <span className="min-w-0 flex-1">{s.minutes} د{s.entryId ? <span className="text-xs text-muted"> · في تتبع الوقت</span> : null}
                  {items.length > 0 && <span className="block text-xs">{items.join("، ")}</span>}
                  {s.note && <span className="block text-xs text-muted">{s.note}</span>}
                </span>
                <Button size="icon" variant="ghost" className="size-7" aria-label="حذف الحصة" onClick={() => service.removeSession(s.id)}><Icon name="trash" className="size-3.5" /></Button>
              </li>
            );
          })}</ul>
        </>
      ) : <EmptyState icon="clock" title="لا حصص بعد" hint="سجّل كل حصة تدريب: مدتها، التمارين والأناشيد، وملاحظاتك. أو شغّل المؤقت من لوحة القيادة." />}
    </Card>
  );
}

/* ------------------------------- recordings ------------------------------- */
function Recordings({ data, service, setOpen }: { data: VocalData; service: Service; setOpen: (o: Open) => void }) {
  const [pieceId, setPieceId] = useState("");
  const list = data.recordings.filter((r) => !pieceId || r.pieceId === pieceId);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label="تصفية بالنشيد" value={pieceId} onChange={(e) => setPieceId(e.target.value)} className="w-52"><option value="">كل التسجيلات</option>{data.pieces.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select>
        <p className="flex-1 text-xs text-muted">مرتبة زمنياً؛ اختر نشيداً لتقارن أداءك عبر الزمن.</p>
        <Button onClick={() => setOpen({ type: "recording", pieceId: pieceId || undefined })}><Icon name="mic" className="size-4" />تسجيل</Button>
      </div>
      {list.length ? recordingTimeline(list).map((g) => (
        <Card key={g.month}>
          <CardHeader title={monthLabel(g.month)} icon="calendar" />
          <RecordingList recs={g.items} data={data} service={service} />
        </Card>
      )) : <Card><EmptyState icon="mic" title="لا تسجيلات" hint="سجّل أداءك بالميكروفون أو ارفع ملفاً صوتياً. تبقى التسجيلات على هذا الجهاز وتُحفظ في النسخة الاحتياطية." /></Card>}
    </div>
  );
}

/* -------------------------------- dialogs -------------------------------- */
function SessionDialog({ data, service, pieceId, onClose }: { data: VocalData; service: Service; pieceId?: string; onClose: () => void }) {
  const active = data.exercises.filter((e) => e.active);
  const [minutes, setMinutes] = useState(30);
  const [date, setDate] = useState(localDate());
  const [ex, setEx] = useState<string[]>([]);
  const [pc, setPc] = useState<string[]>(pieceId ? [pieceId] : []);
  const [note, setNote] = useState("");
  const [track, setTrack] = useState(false);
  const t0 = new Date(Date.now() - 30 * 60000);
  const [start, setStart] = useState(`${String(t0.getHours()).padStart(2, "0")}:${String(t0.getMinutes()).padStart(2, "0")}`);
  const [error, setError] = useState("");
  const toggle = (arr: string[], set: (v: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const pieces = data.pieces.filter((p) => p.status !== "mastered" || pc.includes(p.id));
  return (
    <Dialog open onClose={onClose} title="حصة تدريب" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { try { const r = await service.logSession({ minutes, date, exerciseIds: ex, pieceIds: pc, note, time: track ? { start } : undefined }); if (r.habitError) setError(`حُفظت الحصة، لكن: ${r.habitError}`); else onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="المدة بالدقائق"><Input type="number" min={1} value={minutes} onChange={(e) => setMinutes(Math.max(0, Number(e.target.value) || 0))} /></Field>
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        <SwitchField checked={track} onChange={setTrack} label="أضف المدة إلى «تتبع الوقت»" hint="سجل وقت واحد في التقويم تشير إليه الحصة" />
        {track && <Field label="بدأت في"><Input type="time" value={start} onChange={(e) => setStart(e.target.value || start)} /></Field>}
        {active.length > 0 && (
          <div><p className="mb-1 text-xs font-semibold">التمارين</p>
            <div className="flex flex-wrap gap-1.5">{active.map((e) => <Chip key={e.id} on={ex.includes(e.id)} onClick={() => toggle(ex, setEx, e.id)}>{e.title}</Chip>)}</div>
          </div>
        )}
        {pieces.length > 0 && (
          <div><p className="mb-1 text-xs font-semibold">الأناشيد</p>
            <div className="flex flex-wrap gap-1.5">{pieces.map((p) => <Chip key={p.id} on={pc.includes(p.id)} onClick={() => toggle(pc, setPc, p.id)}>{p.title}</Chip>)}</div>
          </div>
        )}
        <Field label="ملاحظات"><Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="ما الذي تحسّن؟ ما الذي يحتاج عملاً؟" /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cn("rounded-full border px-3 py-1 text-xs transition", on ? "border-accent bg-accent/15 text-accent" : "border-line text-muted hover:text-ink")}>{children}</button>;
}

function RecordingDialog({ data, service, pieceId, onClose }: { data: VocalData; service: Service; pieceId?: string; onClose: () => void }) {
  const [file, setFile] = useState<{ data: string; mime: string; duration: number | null } | null>(null);
  const [title, setTitle] = useState("");
  const [piece, setPiece] = useState(pieceId ?? "");
  const [kind, setKind] = useState<RecordingKind>(pieceId ? "performance" : "exercise");
  const [date, setDate] = useState(localDate());
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [rec, setRec] = useState<{ recorder: MediaRecorder; startedAt: number } | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const canRecord = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  useEffect(() => {
    if (!rec) return undefined;
    const t = setInterval(() => setElapsed((Date.now() - rec.startedAt) / 1000), 250);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => () => { rec?.recorder.stream.getTracks().forEach((t) => t.stop()); }, [rec]);
  const record = async () => {
    setError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      const startedAt = Date.now();
      recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        setFile({ data: await readFile(new File([blob], "rec")), mime: blob.type, duration: (Date.now() - startedAt) / 1000 });
      };
      recorder.start();
      setElapsed(0);
      setRec({ recorder, startedAt });
    } catch { setError("تعذّر الوصول إلى الميكروفون؛ اسمح به في المتصفح، أو ارفع ملفاً صوتياً."); }
  };
  const stop = () => { rec?.recorder.stop(); setRec(null); };
  const upload = async (f: File | undefined) => {
    setError("");
    if (!f) return;
    if (f.size > MAX_MEDIA_BYTES) { setError(`الملف أكبر من ${MAX_MEDIA_BYTES / 1048576} م.ب`); return; }
    if (!f.type.startsWith("audio/") && !f.type.startsWith("video/")) { setError("اختر ملفاً صوتياً"); return; }
    setFile({ data: await readFile(f), mime: f.type, duration: null });
    if (!title) setTitle(f.name.replace(/\.[^.]+$/, ""));
  };
  return (
    <Dialog open onClose={() => { if (rec) stop(); onClose(); }} title="تسجيل صوتي" footer={<><Button variant="ghost" onClick={() => { if (rec) stop(); onClose(); }}>إلغاء</Button><Button disabled={!file || !!rec} onClick={async () => { try { await service.addRecording({ ...file!, title, date, kind, pieceId: piece || null, note }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-line p-3">
          {canRecord && (rec
            ? <Button variant="danger" onClick={stop}><Icon name="stop" className="size-4" />إيقاف ({clock(elapsed)})</Button>
            : <Button variant="subtle" onClick={record}><Icon name="mic" className="size-4" />{file ? "سجّل من جديد" : "ابدأ التسجيل"}</Button>)}
          <label className="cursor-pointer text-sm text-accent hover:underline">
            رفع ملف صوتي
            <input type="file" accept="audio/*" className="sr-only" aria-label="رفع ملف صوتي" onChange={(e) => upload(e.target.files?.[0])} />
          </label>
          {file && !rec && <audio controls src={file.data} className="mt-1 h-9 w-full" />}
        </div>
        <Field label="العنوان (اختياري)"><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="أداء… / تمرين…" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="النشيد"><Select value={piece} onChange={(e) => setPiece(e.target.value)}><option value="">بدون</option>{data.pieces.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Select></Field>
          <Field label="التاريخ"><Input type="date" value={date} onChange={(e) => setDate(e.target.value || localDate())} /></Field>
        </div>
        <ChoiceChips value={kind} onChange={setKind} items={(Object.keys(RECORDING_KIND_LABEL) as RecordingKind[]).map((k) => ({ value: k, label: RECORDING_KIND_LABEL[k] }))} />
        <Field label="ملاحظة (اختياري)"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="ما الذي تلاحظه في هذا الأداء؟" /></Field>
        <p className="text-[11px] text-muted">التسجيلات تبقى على هذا الجهاز (لا تُزامَن) وتُحفظ في النسخة الاحتياطية.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function ExerciseDialog({ data, service, exercise, onClose }: { data: VocalData; service: Service; exercise?: Exercise; onClose: () => void }) {
  const kernel = useKernel();
  const editing = exercise?.id ? exercise : undefined;
  const [d, setD] = useState({ title: editing?.title ?? "", category: exercise?.category ?? ("voice" as ExerciseCategory), description: editing?.description ?? "", minutes: editing?.minutes ?? 10, active: editing?.active ?? true });
  const [skillId, setSkillId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const skills = useLiveQuery(async () => (await Promise.all(data.settings.skillIds.map((id) => kernel.entities.resolve({ type: "skill", id })))).filter((x) => !!x), [kernel, data.settings.skillIds.join()]);
  const current = useLiveQuery(async () => (editing ? (await kernel.links.from({ type: EXERCISE_ENTITY, id: editing.id }, "practice")).find((l) => l.targetType === "skill") ?? null : null), [kernel, editing?.id]);
  const chosen = skillId ?? current?.targetId ?? "";
  const save = async () => {
    try {
      const e = await service.saveExercise({ id: editing?.id, ...d });
      if (current && current.targetId !== chosen) await kernel.links.unlink(current.id);
      if (chosen && current?.targetId !== chosen) await kernel.links.link({ type: EXERCISE_ENTITY, id: e.id }, { type: "skill", id: chosen }, "practice");
      onClose();
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
  };
  return (
    <Dialog open onClose={onClose} title={editing ? "تعديل التمرين" : "تمرين جديد"} footer={<>
      {editing && <Button variant="danger" className="me-auto" onClick={async () => { await service.removeExercise(editing.id); onClose(); }}><Icon name="trash" className="size-4" />حذف</Button>}
      <Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!d.title.trim()} onClick={save}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="التمرين"><Input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} placeholder="تمرين الهمهمة، الشهيق 4-4-8، سلّم دو الكبير…" /></Field>
        <div><p className="mb-1 text-xs font-semibold">النوع</p><ChoiceChips value={d.category} onChange={(category) => set({ category })} items={EXERCISE_CATEGORIES.map((c) => ({ value: c.id, label: c.label }))} /></div>
        <Field label="الطريقة (اختياري)"><Textarea rows={2} value={d.description} onChange={(e) => set({ description: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="المدة المقترحة (دقائق)"><Input type="number" min={1} max={240} value={d.minutes} onChange={(e) => set({ minutes: Number(e.target.value) || 1 })} /></Field>
          <Field label="المهارة التي يخدمها" hint={skills?.length ? undefined : "أضف مهاراتك الفنية من لوحة القيادة"}>
            <Select value={chosen} onChange={(e) => setSkillId(e.target.value)}><option value="">بدون</option>{skills?.map((s) => <option key={s!.id} value={s!.id}>{s!.title}</option>)}</Select>
          </Field>
        </div>
        <SwitchField checked={d.active} onChange={(active) => set({ active })} label="ضمن البرنامج الحالي" />
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function PieceDialog({ data, service, piece, onClose, onSaved }: { data: VocalData; service: Service; piece?: Piece; onClose: () => void; onSaved: (id: string) => void }) {
  const [d, setD] = useState({ title: piece?.title ?? "", author: piece?.author ?? "", maqam: piece?.maqam ?? "", mood: piece?.mood ?? "", status: piece?.status ?? ("learning" as PieceStatus), lyrics: piece?.lyrics ?? "", note: piece?.note ?? "" });
  const [error, setError] = useState("");
  const set = (p: Partial<typeof d>) => setD((x) => ({ ...x, ...p }));
  const maqamat = [...new Set([...MAQAMAT, ...data.pieces.map((p) => p.maqam).filter(Boolean)])];
  const moods = [...new Set([...MOODS, ...data.pieces.map((p) => p.mood).filter(Boolean)])];
  return (
    <Dialog open onClose={onClose} title={piece ? "تعديل النشيد" : "نشيد جديد"} footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!d.title.trim()} onClick={async () => { try { const p = await service.savePiece({ id: piece?.id, ...d }); onSaved(p.id); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="عنوان النشيد"><Input autoFocus value={d.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="المنشد أو الشاعر (اختياري)"><Input value={d.author} onChange={(e) => set({ author: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="المقام"><Input list="vocal-maqamat" value={d.maqam} onChange={(e) => set({ maqam: e.target.value })} placeholder="بياتي، صبا…" /></Field>
          <Field label="الطابع"><Input list="vocal-moods" value={d.mood} onChange={(e) => set({ mood: e.target.value })} placeholder="حماسي، وجداني…" /></Field>
        </div>
        <datalist id="vocal-maqamat">{maqamat.map((m) => <option key={m} value={m} />)}</datalist>
        <datalist id="vocal-moods">{moods.map((m) => <option key={m} value={m} />)}</datalist>
        <div><p className="mb-1 text-xs font-semibold">حالة التعلم</p><ChoiceChips value={d.status} onChange={(status) => set({ status })} items={STATUS_ITEMS} /></div>
        <Field label="الكلمات (اختياري)"><Textarea rows={4} value={d.lyrics} onChange={(e) => set({ lyrics: e.target.value })} /></Field>
        <Field label="ملاحظة (اختياري)"><Input value={d.note} onChange={(e) => set({ note: e.target.value })} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function ScheduleDialog({ service, onClose }: { service: Service; onClose: () => void }) {
  const [days, setDays] = useState<number[]>([]);
  const [start, setStart] = useState("18:00");
  const [minutes, setMinutes] = useState(30);
  const [error, setError] = useState("");
  return (
    <Dialog open onClose={onClose} title="جدولة التدريب في التقويم" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button disabled={!days.length} onClick={async () => { try { await service.scheduleProgram({ days, start, minutes }); onClose(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } }}>إضافة إلى التقويم</Button></>}>
      <div className="space-y-3">
        <div><p className="mb-1 text-xs font-semibold">أيام التدريب</p>
          <div className="flex flex-wrap gap-1.5">{WEEKDAYS.map((w, i) => <Chip key={w} on={days.includes(i)} onClick={() => setDays((x) => (x.includes(i) ? x.filter((y) => y !== i) : [...x, i]))}>{w}</Chip>)}</div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الوقت"><Input type="time" value={start} onChange={(e) => setStart(e.target.value || start)} /></Field>
          <Field label="المدة (دقائق)"><Input type="number" min={5} value={minutes} onChange={(e) => setMinutes(Number(e.target.value) || 30)} /></Field>
        </div>
        <p className="text-[11px] text-muted">يُضاف وقت مخصص متكرر في «التقويم» مرتبط بالبرنامج التدريبي؛ تعدّله أو تحذفه من التقويم.</p>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </Dialog>
  );
}

function SettingsDialog({ data, service, onClose }: { data: VocalData; service: Service; onClose: () => void }) {
  const kernel = useKernel();
  const habits = useLiveQuery(async () => (await kernel.entities.search("", 200)).filter((x) => x.type === "habit"), [kernel]);
  const [areaId, setAreaId] = useState(data.settings.areaId ?? "");
  const [habitId, setHabitId] = useState(data.settings.habitId ?? "");
  return (
    <Dialog open onClose={onClose} title="إعدادات الإنشاد" footer={<><Button variant="ghost" onClick={onClose}>إلغاء</Button><Button onClick={async () => { await service.saveSettings({ areaId: areaId || null, habitId: habitId || null }); onClose(); }}>حفظ</Button></>}>
      <div className="space-y-3">
        <Field label="مجال الحياة" hint="تظهر الوحدة وأناشيدك قيد التعلم في صفحة هذا المجال"><Select value={areaId} onChange={(e) => setAreaId(e.target.value)}><option value="">بدون</option><AreaOptions value={areaId || null} /></Select></Field>
        <Field label="عادة التدريب (اختياري)" hint="كل حصة تُسجَّل في سجل هذه العادة لذلك اليوم: تمّ، أو دقائق اليوم — سجل واحد لا يتكرر.">
          <Select value={habitId} onChange={(e) => setHabitId(e.target.value)}><option value="">بدون</option>{habits?.map((h) => <option key={h.id} value={h.id}>{h.title}</option>)}</Select>
        </Field>
      </div>
    </Dialog>
  );
}
