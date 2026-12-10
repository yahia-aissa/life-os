import { AiError, createGateway, signedOutError, type AiGateway } from "@life-os/module-assistant";
import { supabase } from "./client";
import { SUPABASE_KEY, SUPABASE_URL } from "./config";

/**
 * The assistant's road to Claude in the standalone app: the user's own
 * function on Supabase (supabase/functions/ai), which holds the API key in
 * the account (ADR-0006). This file only knows where the server is and who
 * is signed in; the rules are in the assistant module's createGateway.
 */
export function accountAiGateway(): AiGateway {
  return createGateway(async (payload) => {
    const sb = await supabase();
    const { data } = await sb.auth.getSession(); // refreshes an expired token
    const token = data.session?.access_token;
    if (!token) throw signedOutError();
    let res: Response;
    try {
      res = await fetch(`${SUPABASE_URL}/functions/v1/ai`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${token}`, apikey: SUPABASE_KEY ?? "" },
        body: JSON.stringify(payload),
      });
    } catch {
      throw new AiError("تعذر الاتصال بالخادم. تحقق من الإنترنت.", "network");
    }
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { status: res.status, body };
  });
}
