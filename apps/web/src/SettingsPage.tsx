import { exportBackup, importBackup, localDate, parseBackup, tableCounts, type Backup } from "@life-os/kernel";
import { useKernel, useLiveQuery } from "@life-os/kernel/react";
import { Badge, Button, Card, CardHeader, Icon, PageHeader } from "@life-os/ui";
import { useRef, useState } from "react";
import { useMirrorStatus } from "./cloudMirror";
import { saveFile } from "./platform";
import { useDesktopInstall } from "./desktop";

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

  const totals = kernel.modules.map((m) => {
    const prefix = `${m.id.replace(/-/g, "_")}_`;
    const n = Object.entries(counts ?? {})
      .filter(([t]) => t.startsWith(prefix))
      .reduce((s, [, c]) => s + c, 0);
    return { id: m.id, name: m.name, n };
  });

  const doExport = async () => {
    const backup = await exportBackup(kernel.db);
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
    const result = await importBackup(kernel.db, pending.backup, mode);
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
