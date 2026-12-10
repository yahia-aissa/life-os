import { Badge, Button, Card, CardHeader, Field, Input } from "@life-os/ui";
import { useState, type FormEvent } from "react";
import { authErrorText, supabase, useAccount } from "./client";
import { syncNow, useSyncStatus } from "./sync";

const STATUS: Record<string, string> = {
  syncing: "يزامن الآن…",
  synced: "متزامن مع حسابك",
  offline: "دون اتصال: ستُرسل التغييرات عند عودة الإنترنت",
  error: "تعذّرت المزامنة، وستُعاد المحاولة تلقائياً",
};

/** Sign in once per device; then everything follows you between devices. */
export function AccountCard() {
  const account = useAccount();
  const { status, lastSyncAt } = useSyncStatus();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const sb = await supabase();
      if (mode === "in") {
        const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
        if (error) setMessage({ tone: "error", text: authErrorText(error) });
      } else {
        const { data, error } = await sb.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.href.split("#")[0] } });
        if (error) setMessage({ tone: "error", text: authErrorText(error) });
        else if (!data.session) setMessage({ tone: "ok", text: "أُنشئ الحساب. افتح رسالة التأكيد في بريدك، ثم عد وسجّل الدخول." });
      }
    } catch (error) {
      setMessage({ tone: "error", text: authErrorText(error as { message?: string }) });
    } finally {
      setBusy(false);
    }
  };

  if (account === undefined) return null;

  if (account) {
    return (
      <Card>
        <CardHeader title="الحساب والمزامنة" icon="cloud" action={<Badge tone={status === "error" ? "danger" : "accent"}>{status === "synced" ? "متزامن" : status === "syncing" ? "يزامن" : status === "offline" ? "دون اتصال" : "خطأ"}</Badge>} />
        <p className="text-sm">
          مسجّل باسم <bdi dir="ltr" className="font-medium">{account.email}</bdi>
        </p>
        <p className="mt-1 text-xs text-muted" role="status">
          {STATUS[status] ?? ""}
          {status === "synced" && lastSyncAt && ` — آخر مزامنة ${new Date(lastSyncAt).toLocaleTimeString("ar-DZ-u-nu-latn", { hour: "2-digit", minute: "2-digit" })}`}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Button size="sm" variant="subtle" onClick={() => void syncNow()} disabled={status === "syncing"}>زامن الآن</Button>
          <Button size="sm" variant="ghost" onClick={() => void supabase().then((sb) => sb.auth.signOut())}>تسجيل الخروج</Button>
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">بياناتك تبقى على هذا الجهاز وتعمل دون اتصال، وتُنسخ إلى حسابك لتظهر على أجهزتك الأخرى.</p>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader title="الحساب والمزامنة" icon="cloud" />
      <p className="mb-4 text-sm text-muted">سجّل الدخول لتظهر بياناتك على هاتفك وحاسوبك معاً، ولتصلك التذكيرات حتى والتطبيق مغلق.</p>
      <form onSubmit={submit} className="space-y-3">
        <Field label="البريد الإلكتروني">
          <Input type="email" dir="ltr" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="كلمة المرور">
          <Input type="password" dir="ltr" autoComplete={mode === "in" ? "current-password" : "new-password"} required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {message && <p role={message.tone === "error" ? "alert" : "status"} className={message.tone === "error" ? "text-sm text-danger" : "text-sm text-accent"}>{message.text}</p>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy}>{busy ? "لحظة…" : mode === "in" ? "تسجيل الدخول" : "إنشاء الحساب"}</Button>
          <button type="button" className="text-sm text-accent hover:underline" onClick={() => { setMode(mode === "in" ? "up" : "in"); setMessage(null); }}>
            {mode === "in" ? "أول مرة؟ أنشئ حساباً" : "لديك حساب؟ سجّل الدخول"}
          </button>
        </div>
      </form>
    </Card>
  );
}
