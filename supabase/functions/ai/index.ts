// نظام حياتي — the assistant's road to Claude (ADR-0006).
// The signed-in user's Claude API key lives in Vault; the app sends Messages API
// bodies here and never holds the key. Operations (POST JSON, user's access token):
//   {op:"status"}                → {state:"set"|"none", hint?}
//   {op:"save", key}             → checks the key with Anthropic, stores it
//   {op:"remove"}                → forgets it
//   {op:"messages", request}     → the Messages API answer
// Errors: {error: "unauthorized"|"no_key"|"bad_key_format"|"invalid_key"|"upstream"|"bad_request", status?, message?}
import { createClient } from "npm:@supabase/supabase-js@2";

const ANTHROPIC = "https://api.anthropic.com/v1";
const VERSION = "2023-06-01";
const MAX_TOKENS = 8192;
const FIELDS = ["model", "max_tokens", "system", "tools", "tool_choice", "messages", "temperature"];

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
const hint = (key: string) => "…" + key.slice(-4);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json(405, { error: "bad_request" });

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = token ? await sb.auth.getUser(token) : { data: { user: null } };
  const user = auth?.user;
  if (!user) return json(401, { error: "unauthorized" });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: "bad_request" });
  }

  const storedKey = async () => {
    const { data, error } = await sb.rpc("ai_key_get", { uid: user.id });
    if (error) throw error;
    return (data as string | null) ?? null;
  };

  try {
    switch (body.op) {
      case "status": {
        const key = await storedKey();
        return json(200, key ? { state: "set", hint: hint(key) } : { state: "none" });
      }

      case "save": {
        const key = String(body.key ?? "").trim();
        if (!/^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key)) return json(400, { error: "bad_key_format" });
        // a free call that only succeeds with a working key
        const check = await fetch(`${ANTHROPIC}/models?limit=1`, { headers: { "x-api-key": key, "anthropic-version": VERSION } });
        if (!check.ok) {
          const message = (await check.text()).slice(0, 500);
          return json(check.status === 401 || check.status === 403 ? 422 : 502, {
            error: check.status === 401 || check.status === 403 ? "invalid_key" : "upstream",
            status: check.status,
            message,
          });
        }
        const { error } = await sb.rpc("ai_key_set", { uid: user.id, key });
        if (error) throw error;
        return json(200, { state: "set", hint: hint(key) });
      }

      case "remove": {
        const { error } = await sb.rpc("ai_key_set", { uid: user.id, key: null });
        if (error) throw error;
        return json(200, { state: "none" });
      }

      case "messages": {
        const key = await storedKey();
        if (!key) return json(412, { error: "no_key" });
        const request = (body.request ?? {}) as Record<string, unknown>;
        if (typeof request.model !== "string" || !/^claude-[a-z0-9.-]+$/.test(request.model) || !Array.isArray(request.messages)) {
          return json(400, { error: "bad_request" });
        }
        const clean: Record<string, unknown> = {};
        for (const f of FIELDS) if (request[f] !== undefined) clean[f] = request[f];
        clean.max_tokens = Math.min(Number(request.max_tokens) || 2048, MAX_TOKENS);

        const res = await fetch(`${ANTHROPIC}/messages`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": VERSION },
          body: JSON.stringify(clean),
        });
        const text = await res.text();
        if (!res.ok) {
          const bad = res.status === 401 || res.status === 403;
          return json(bad ? 422 : 502, { error: bad ? "invalid_key" : "upstream", status: res.status, message: text.slice(0, 500) });
        }
        return new Response(text, { status: 200, headers: { ...cors, "content-type": "application/json" } });
      }

      default:
        return json(400, { error: "bad_request" });
    }
  } catch (error) {
    console.error("[ai]", error);
    return json(500, { error: "server" });
  }
});
