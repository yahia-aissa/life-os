import { exportBackup, groupSetting, importBackup, localDate, parseBackup, tableCounts, type Backup } from "@life-os/kernel";
import { useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, ChoiceChips, cn, Icon, PageHeader, Switch, SwitchField } from "@life-os/ui";
import { useEffect, useRef, useState } from "react";
import { useMirrorStatus } from "./cloudMirror";
import { saveFile } from "./platform";
import { useDesktopInstall } from "./desktop";
import { manageOsPermission, refreshOsStatus, requestOsPermission, sendTestReminder, useOsStatus, useReminderPrefs } from "./notifications";
import { AccountCard } from "./cloud/AccountCard";
import { CLOUD } from "./cloud/config";
import { useAccount } from "./cloud/client";
import { useTheme, type Theme } from "./theme";
import { useNavPrefs } from "./nav/prefs";

const LAST_BACKUP_KEY = "life-os:last-backup";

function readLastBackup(): string | null {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY);
  } catch {
    return null;
  }
}

function daysSince(iso: string | null): number | null {
  if (!iso) return null;
  return Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
}

export function SettingsPage() {
  const kernel = useKernel();
  const fileInput = useRef<HTMLInputElement>(null);
  const [lastBackup, setLastBackup] = useState(readLastBackup);
  const [pending, setPending] = useState<{ backup: Backup; fileName: string } | null>(null);
  const [message, setMessage] = useState<{ tone: "accent" | "danger"; text: string } | null>(null);
  const [mirror] = useMirrorStatus();
  const counts = useLiveQuery(() => tableCounts(kernel.db), [kernel]);

  const totals = kernel.modules.filter((m) => m.storage?.tables).map((m) => {
    const prefix = `${m.id.replace(/-/g, "_")}_`;
    const n = Object.entries(counts ?? {})
      .filter(([t]) => t.startsWith(prefix))
      .reduce((s, [, c]) => s + c, 0);
    return { id: m.id, name: m.name, n };
  });

  const doExport = async () => {
    const backup = await exportBackup(kernel.db, { secrets: kernel.secretFields });
    const ok = await saveFile(`life-os-backup-${localDate()}.json`, JSON.stringify(backup, null, 2));
    if (!ok) {
      setMessage({ tone: "danger", text: "لم يكتمل التنزيل. أعد المحاولة ووافق على حفظ الملف." });
      return;
    }
    try {
      localStorage.setItem(LAST_BACKUP_KEY, backup.exportedAt);
    } catch {
      /* storage unavailable — non-critical */
    }
    setLastBackup(backup.exportedAt);
    setMessage({ tone: "accent", text: "تم تنزيل النسخة الاحتياطية." });
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    try {
      const backup = parseBackup(JSON.parse(await file.text()));
      setPending({ backup, fileName: file.name });
    } catch (e) {
      setMessage({ tone: "danger", text: e instanceof SyntaxError ? "الملف ليس JSON صالحاً." : String((e as Error).message) });
    } finally {
      if (fileInput.current) fileInput.current.value = "";
    }
  };

  const doImport = async (mode: "merge" | "replace") => {
    if (!pending) return;
    const result = await importBackup(kernel.db, pending.backup, mode, { secrets: kernel.secretFields });
    const n = Object.values(result.written).reduce((s, c) => s + c, 0);
    setPending(null);
    setMessage({
      tone: "accent",
      text: `تمت الاستعادة: ${n} سجلاً.${result.skippedTables.length ? ` تم تجاهل ${result.skippedTables.length} جداول لوحدات غير مثبتة.` : ""}`,
    });
  };

  const age = daysSince(lastBackup);
  const pendingRows = pending ? Object.values(pending.backup.tables).reduce((s, r) => s + r.length, 0) : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="الإعدادات" subtitle="بياناتك ملكك: محفوظة على هذا الجهاز، وتستطيع نسخها واستعادتها في أي وقت." />

      <Card>
        <CardHeader
          title="النسخ الاحتياطي"
          icon="download"
          action={
            age === null ? (
              <Badge tone="warn">لم تُنسخ بعد</Badge>
            ) : (
              <Badge tone={age > 7 ? "warn" : "accent"}>
                {age === 0 ? "آخر نسخة اليوم" : `آخر نسخة قبل ${age} يوم`}
              </Badge>
            )
          }
        />
        <p className="mb-4 text-sm leading-relaxed text-muted">
          {mirror === "off"
            ? "بياناتك موجودة في هذا المتصفح فقط. نزّل نسخة احتياطية أسبوعياً على الأقل."
            : "بياناتك محفوظة في هذا المتصفح وتُنسخ تلقائياً إلى مساحة خاصة في حسابك على Claude، فتظهر على أي جهاز تفتح منه التطبيق. النسخة الاحتياطية اليدوية تبقى مفيدة كاحتياط إضافي."}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={doExport}>
            <Icon name="download" className="size-4" />
            تنزيل نسخة احتياطية
          </Button>
          <Button variant="subtle" onClick={() => fileInput.current?.click()}>
            <Icon name="upload" className="size-4" />
            استعادة من ملف
          </Button>
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="ملف النسخة الاحتياطية"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
        </div>

        {pending && (
          <div className="mt-4 rounded-xl border border-line bg-surface-2 p-4">
            <p className="text-sm font-medium">
              {pending.fileName} — {pendingRows} سجلاً
            </p>
            <p className="mt-1 text-xs leading-relaxed text-muted">
              «الدمج» يحتفظ ببياناتك الحالية ويأخذ الأحدث من كل سجل. «الاستبدال» يحذف بيانات الجداول الموجودة في الملف ويضع محتواه مكانها.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => doImport("merge")}>دمج</Button>
              <Button size="sm" variant="danger" onClick={() => doImport("replace")}>استبدال</Button>
              <Button size="sm" variant="ghost" onClick={() => setPending(null)}>إلغاء</Button>
            </div>
          </div>
        )}

        {message && (
          <p className={message.tone === "danger" ? "mt-4 text-sm text-danger" : "mt-4 text-sm text-accent"} role="status">
            {message.text}
          </p>
        )}
      </Card>

      {CLOUD && <AccountCard />}

      <RemindersCard />

      <ThemeCard />
      <NavigationCard />

      <DesktopCard />

      <Card>
        <CardHeader title="الوحدات المثبتة" icon="settings" />
        <ul className="divide-y divide-line/60">
          {totals.map((m) => (
            <li key={m.id} className="flex items-center justify-between py-2.5 text-sm">
              <span>{m.name}</span>
              <span className="text-xs text-muted">{m.n} سجلاً</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/** Desktop app: install / open, only where the Claude desktop app offers it. */
function DesktopCard() {
  const { state, install, open, canOpen } = useDesktopInstall();
  if (state === null) return null;
  return (
    <Card>
      <CardHeader
        title="تطبيق سطح المكتب"
        icon="arrow-out"
        action={state === "inside" || state === "installed" ? <Badge tone="accent">مثبّت</Badge> : undefined}
      />
      {state === "available" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">ثبّت «نظام حياتي» كتطبيق مستقل بنافذته وأيقونته، ليفتح من قائمة البرامج أو شريط المهام.</p>
          <Button onClick={install}>
            <Icon name="download" />
            ثبّت كتطبيق
          </Button>
        </div>
      )}
      {state === "installed" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted">التطبيق مثبّت على هذا الجهاز، وبياناتك نفسها تظهر فيه.</p>
          {canOpen && <Button variant="subtle" onClick={open}>فتح التطبيق</Button>}
        </div>
      )}
      {state === "inside" && <p className="mt-3 text-sm text-muted">أنت الآن داخل تطبيق سطح المكتب.</p>}
      {state === "unavailable" && (
        <p className="mt-3 text-sm text-muted">التثبيت كتطبيق متاح من تطبيق Claude لسطح المكتب: افتح هذه الصفحة هناك ثم اضغط «ثبّت كتطبيق».</p>
      )}
    </Card>
  );
}

/** Sidebar layout on this device; the shortcuts themselves are data and follow the account. */
function NavigationCard() {
  const [prefs, setPrefs] = useNavPrefs();
  const kernel = useKernel();
  const pins = useLiveQuery(() => kernel.pins.list(), [kernel]);
  return (
    <Card>
      <CardHeader title="الشريط الجانبي" icon="layers" />
      <div className="space-y-4 text-sm">
        <div role="group" aria-label="حجم الشريط الجانبي" className="space-y-1.5">
          <span className="block text-xs font-semibold">الحجم</span>
          <ChoiceChips<"auto" | "full" | "compact">
            value={prefs.compact === null ? "auto" : prefs.compact ? "compact" : "full"}
            onChange={(v) => setPrefs({ compact: v === "auto" ? null : v === "compact" })}
            items={[{ value: "auto", label: "تلقائي" }, { value: "full", label: "كامل" }, { value: "compact", label: "أيقونات فقط" }]}
          />
          <span className="block text-[11px] text-muted">«تلقائي» يصغّره على الشاشات المتوسطة. اختصار التبديل: Ctrl \</span>
        </div>
        <SwitchField checked={!prefs.quickHidden} onChange={(v) => setPrefs({ quickHidden: !v })} label={`إظهار «الوصول السريع» (${pins?.length ?? 0} اختصارات)`} />
        {prefs.closedGroups.length > 0 && (
          <Button size="sm" variant="ghost" onClick={() => setPrefs({ closedGroups: [] })}>فتح كل المجموعات المطوية</Button>
        )}
      </div>
    </Card>
  );
}

function ThemeCard() {
  const [theme, setTheme] = useTheme();
  return (
    <Card>
      <CardHeader title="المظهر" icon="sun" />
      <ChoiceChips<Theme>
        value={theme}
        onChange={setTheme}
        items={[
          { value: "dark", label: "داكن" },
          { value: "light", label: "فاتح" },
          { value: "system", label: "حسب الجهاز" },
        ]}
      />
      <p className="mt-3 text-xs text-muted">«حسب الجهاز» يتبع إعداد النظام: فاتح في النهار وداكن في الليل إن كان جهازك مضبوطاً على ذلك.</p>
    </Card>
  );
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const minutesOf = (v: string, fallback: number) => {
  const x = /^(\d{1,2}):(\d{2})$/.exec(v);
  return x ? Number(x[1]) * 60 + Number(x[2]) : fallback;
};

const LEAD_LABEL = (m: number) => (m === 0 ? "في وقتها" : `قبل ${m} د`);

/** Reminders: master switch, how they are delivered on this device, and each group. */
function RemindersCard() {
  const kernel = useKernel();
  const [prefs, setPrefs] = useReminderPrefs();
  const os = useOsStatus();
  const [sent, setSent] = useState<string | null>(null);
  const account = useAccount();
  useEffect(() => { void refreshOsStatus(); }, []);
  const groups = kernel.reminderGroups();

  const setGroup = (key: string, patch: Partial<{ on: boolean; lead: number }>) => {
    const g = groups.find((x) => x.key === key)!;
    setPrefs({ ...prefs, groups: { ...prefs.groups, [key]: { ...groupSetting(prefs, g), ...patch } } });
  };

  return (
    <Card>
      <CardHeader title="التذكيرات" icon="bell" action={<Switch checked={prefs.enabled} onChange={(enabled) => setPrefs({ ...prefs, enabled })} label="تفعيل التذكيرات" />} />

      <div className="rounded-2xl border border-line bg-surface-2 p-3 text-sm">
        {os === null ? (
          <p className="text-muted">يتحقق من الإشعارات…</p>
        ) : os.channel === "push" && os.state === "needs-install" ? (
          <p className="leading-relaxed text-muted">
            على آيفون تصل الإشعارات للتطبيق المثبّت فقط: افتح هذه الصفحة في Safari، واضغط زر المشاركة <Icon name="share" className="inline size-4 align-text-bottom" /> ثم «إضافة إلى الشاشة الرئيسية»، وافتح التطبيق من أيقونته ثم عد إلى هنا.
          </p>
        ) : os.channel === "push" && os.state === "prompt" && !account ? (
          <p className="text-muted">سجّل الدخول أولاً من بطاقة «الحساب والمزامنة»، ثم فعّل الإشعارات هنا.</p>
        ) : os.state === "granted" ? (
          <p className="flex items-center gap-2 text-ink">
            <Icon name="check" className="size-4 shrink-0 text-accent" />
            {os.channel === "push" ? "تصلك التذكيرات على هذا الجهاز حتى والتطبيق مغلق." : `تصلك التذكيرات كإشعارات ${os.channel === "desktop" ? "على سطح المكتب" : "من المتصفح"}.`}
          </p>
        ) : os.state === "prompt" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted">اسمح بالإشعارات لتصلك التذكيرات حتى وأنت في برنامج آخر.</p>
            <Button size="sm" onClick={() => void requestOsPermission()}><Icon name="bell" className="size-4" />اسمح بالإشعارات</Button>
          </div>
        ) : os.state === "denied" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted">{os.channel === "push" ? "الإشعارات مرفوضة لهذا التطبيق. فعّلها من إعدادات الجهاز، في قسم الإشعارات." : "الإشعارات مرفوضة، فتظهر التذكيرات داخل التطبيق فقط."}</p>
            {os.channel === "desktop" && <Button size="sm" variant="subtle" onClick={() => void manageOsPermission()}>إدارة الأذونات</Button>}
          </div>

        ) : (
          <p className="text-muted">تظهر التذكيرات هنا داخل التطبيق ما دام مفتوحاً. لتصلك كإشعارات من النظام، ثبّت التطبيق على سطح المكتب من بطاقة «تطبيق سطح المكتب».</p>
        )}
      </div>

      <ul className={cn("mt-2 divide-y divide-line", !prefs.enabled && "pointer-events-none opacity-50")}>
        {groups.map((g) => {
          const cur = groupSetting(prefs, g);
          return (
            <li key={g.key} className="py-3.5">
              <div className="flex items-start gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 text-accent"><Icon name={g.icon} className="size-[18px]" /></span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{g.label}</p>
                  {g.description && <p className="mt-0.5 text-xs text-muted">{g.description}</p>}
                </div>
                <Switch checked={cur.on} onChange={(on) => setGroup(g.key, { on })} label={g.label} />
              </div>
              {g.leads && cur.on && (
                <ChoiceChips className="mt-2.5 ps-12" value={cur.lead} onChange={(lead) => setGroup(g.key, { lead })} items={g.leads.map((m) => ({ value: m, label: LEAD_LABEL(m) }))} />
              )}
            </li>
          );
        })}
      </ul>

      <div className={cn("border-t border-line py-3.5", !prefs.enabled && "pointer-events-none opacity-50")}>
        <SwitchField checked={!!prefs.quiet} onChange={(v) => setPrefs({ ...prefs, quiet: v ? { from: 22 * 60, to: 6 * 60 } : null })} label="أوقات عدم الإزعاج (لا تذكيرات فيها)" />
        {prefs.quiet && (
          <div className="mt-2 flex flex-wrap items-center gap-2 ps-1 text-sm">
            <span className="text-muted">من</span>
            <input type="time" aria-label="بداية عدم الإزعاج" value={hhmm(prefs.quiet.from)} onChange={(e) => setPrefs({ ...prefs, quiet: { ...prefs.quiet!, from: minutesOf(e.target.value, prefs.quiet!.from) } })} className="rounded-lg border border-line bg-panel px-2 py-1" />
            <span className="text-muted">إلى</span>
            <input type="time" aria-label="نهاية عدم الإزعاج" value={hhmm(prefs.quiet.to)} onChange={(e) => setPrefs({ ...prefs, quiet: { ...prefs.quiet!, to: minutesOf(e.target.value, prefs.quiet!.to) } })} className="rounded-lg border border-line bg-panel px-2 py-1" />
          </div>
        )}
      </div>

      <div className="mt-2 flex items-center gap-3">
        <Button
          variant="subtle"
          size="sm"
          onClick={() => {
            setSent(null);
            sendTestReminder()
              .then((how) => setSent(how === "server" ? "أُرسل عبر الخادم، ويصلك خلال دقيقة." : "أُرسل."))
              .catch(() => setSent("تعذّر الإرسال الآن. تحقق من الاتصال ثم أعد المحاولة."));
          }}
        >
          <Icon name="bell" className="size-4" />أرسل تذكيراً تجريبياً
        </Button>
        {sent && <span className="text-xs text-muted" role="status">{sent}</span>}
      </div>
    </Card>
  );
}
