import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { CLOUD, SUPABASE_KEY, SUPABASE_URL } from "./config";

let clientPromise: Promise<SupabaseClient> | null = null;

/** The Supabase client, loaded only in the cloud build. */
export function supabase(): Promise<SupabaseClient> {
  if (!CLOUD) return Promise.reject(new Error("cloud is off"));
  return (clientPromise ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(SUPABASE_URL!, SUPABASE_KEY!, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: "lifeos-auth" },
    }),
  ));
}

/* ---------------- account (who is signed in) ---------------- */
export interface Account { id: string; email: string }
let account: Account | null | undefined; // undefined = not known yet
const listeners = new Set<() => void>();
const accountListeners = new Set<(a: Account | null) => void>();

function setAccount(session: Session | null) {
  const next = session?.user ? { id: session.user.id, email: session.user.email ?? "" } : null;
  if (account !== undefined && account?.id === next?.id) return;
  account = next;
  listeners.forEach((l) => l());
  accountListeners.forEach((l) => l(next));
}

let watching = false;
/** Starts following the sign-in state; `onChange` runs with the account (or null) whenever it changes. */
export async function watchAccount(onChange: (a: Account | null) => void) {
  accountListeners.add(onChange);
  if (account !== undefined) onChange(account);
  if (watching) return;
  watching = true;
  const sb = await supabase();
  sb.auth.onAuthStateChange((_event, session) => setAccount(session));
  const { data } = await sb.auth.getSession();
  setAccount(data.session);
}

export function useAccount(): Account | null | undefined {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => account,
    () => account,
  );
}

/** Arabic wording for the usual sign-in failures. */
export function authErrorText(error: { message?: string; code?: string; status?: number } | null): string {
  const m = `${error?.code ?? ""} ${error?.message ?? ""}`.toLowerCase();
  if (m.includes("invalid login") || m.includes("invalid_credentials")) return "البريد أو كلمة المرور غير صحيحة.";
  if (m.includes("email not confirmed") || m.includes("email_not_confirmed")) return "أكّد بريدك أولاً من الرسالة التي وصلتك، ثم سجّل الدخول.";
  if (m.includes("already registered") || m.includes("user_already_exists")) return "هذا البريد مسجّل من قبل. سجّل الدخول بدلاً من ذلك.";
  if (m.includes("password") && (m.includes("6") || m.includes("weak"))) return "كلمة المرور قصيرة أو ضعيفة: استعمل 8 أحرف على الأقل.";
  if (m.includes("signups not allowed") || m.includes("signup_disabled")) return "إنشاء حسابات جديدة متوقف في هذا المشروع.";
  if (m.includes("rate limit") || error?.status === 429) return "محاولات كثيرة. انتظر دقيقة ثم أعد المحاولة.";
  if (m.includes("fetch") || m.includes("network")) return "لا اتصال بالإنترنت الآن.";
  return error?.message ? `تعذّر ذلك: ${error.message}` : "تعذّر ذلك. أعد المحاولة.";
}
