import type { ApiMessage, ContentBlock } from "./types";

/**
 * Model access is behind this interface so the app can move from a key stored
 * on the device (today) to a server-side gateway (Supabase Edge Function)
 * without touching the assistant logic. See docs/adr/0004-ai-provider.md.
 */
export interface ModelRequest {
  model: string;
  system: string;
  messages: ApiMessage[];
  tools: { name: string; description: string; input_schema: unknown }[];
  maxTokens?: number;
}

export interface ModelUsage {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number;
  cache_creation_input_tokens?: number;
}

export interface ModelResponse {
  content: ContentBlock[];
  stop_reason: "end_turn" | "tool_use" | "max_tokens" | "stop_sequence" | string;
  usage: ModelUsage;
}

export type CallModel = (req: ModelRequest) => Promise<ModelResponse>;

export const ANTHROPIC_VERSION = "2023-06-01";

export class AiError extends Error {
  constructor(message: string, readonly kind: "no-key" | "cap" | "auth" | "network" | "api") {
    super(message);
  }
}

/** The Messages API body for a request (static parts marked for prompt caching). */
export function anthropicBody(req: ModelRequest) {
  const tools = req.tools.map((t, i) => (i === req.tools.length - 1 ? { ...t, cache_control: { type: "ephemeral" } } : t));
  return {
    model: req.model,
    max_tokens: req.maxTokens ?? 2048,
    system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
    tools: tools.length ? tools : undefined,
    messages: req.messages,
  };
}

/** An error answer from the Claude API, in the user's words. */
export function apiErrorToAi(status: number, body: string): AiError {
  const b = body.toLowerCase();
  if (status === 401 || status === 403 || b.includes("invalid x-api-key") || b.includes("authentication_error"))
    return new AiError("مفتاح API غير صالح أو أُلغي. أنشئ مفتاحاً جديداً من platform.claude.com ← API Keys.", "auth");
  if (b.includes("credit balance") || b.includes("billing"))
    return new AiError("نفد رصيدك في Claude API. أضف رصيداً من platform.claude.com ← Settings ← Billing.", "api");
  if (status === 429) return new AiError("طلبات كثيرة الآن. انتظر دقيقة ثم أعد المحاولة.", "api");
  if (status === 529 || b.includes("overloaded")) return new AiError("خدمة Claude مزدحمة الآن. أعد المحاولة بعد قليل.", "api");
  return new AiError(`خطأ من الخدمة (${status}). ${body.slice(0, 200)}`, "api");
}

/** Calls the Claude API directly from the device with the user's own key. */
export function directAnthropic(apiKey: string, fetchImpl: typeof fetch = fetch): CallModel {
  return async (req) => {
    if (!apiKey) throw new AiError("أضف مفتاح Claude API من إعدادات المساعد.", "no-key");
    let res: Response;
    try {
      res = await fetchImpl("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          "anthropic-dangerous-direct-browser-access": "true",
        },
        body: JSON.stringify(anthropicBody(req)),
      });
    } catch {
      throw new AiError("تعذر الاتصال بخدمة الذكاء الاصطناعي. تحقق من الإنترنت.", "network");
    }
    if (!res.ok) throw apiErrorToAi(res.status, await res.text().catch(() => ""));
    return (await res.json()) as ModelResponse;
  };
}

/* ---------------------------------------------------------------------------
 * Gateway: the key lives in the user's account on the server (ADR-0006), so
 * it is entered once and works on every device. The app supplies the
 * transport (where the server is, who is signed in); the rules live here.
 * ------------------------------------------------------------------------- */
export type KeyState = { state: "signed-out" | "none" | "set"; hint?: string };

export interface AiGateway {
  call: CallModel;
  keyStatus(): Promise<KeyState>;
  /** Checks the key with Anthropic, then stores it in the account. */
  saveKey(key: string): Promise<KeyState>;
  removeKey(): Promise<KeyState>;
}

/**
 * Sends one operation to the server and returns its HTTP status and JSON.
 * Throws AiError itself when there is no connection or nobody is signed in.
 */
export type GatewayPost = (payload: Record<string, unknown>) => Promise<{ status: number; body: Record<string, unknown> }>;

const SIGNED_OUT = new AiError("سجّل الدخول إلى حسابك (الإعدادات ← الحساب) ليعمل المساعد على كل أجهزتك.", "no-key");

function gatewayError(status: number, body: Record<string, unknown>): AiError {
  const code = String(body.error ?? "");
  if (status === 401 || code === "unauthorized") return SIGNED_OUT;
  if (code === "no_key") return new AiError("أضف مفتاح Claude API من إعدادات المساعد.", "no-key");
  if (code === "bad_key_format") return new AiError("هذا لا يشبه مفتاح Claude API: المفتاح يبدأ بـ sk-ant- . انسخه كاملاً من platform.claude.com.", "auth");
  if (code === "invalid_key" || code === "upstream") return apiErrorToAi(Number(body.status ?? status), String(body.message ?? ""));
  return new AiError(`تعذّر ذلك على الخادم (${status}).`, "api");
}

export function createGateway(post: GatewayPost): AiGateway {
  const op = async (payload: Record<string, unknown>) => {
    const { status, body } = await post(payload);
    if (status < 200 || status >= 300) throw gatewayError(status, body);
    return body;
  };
  const asState = (b: Record<string, unknown>): KeyState => ({ state: b.state === "set" ? "set" : "none", hint: typeof b.hint === "string" ? b.hint : undefined });
  return {
    call: async (req) => (await op({ op: "messages", request: anthropicBody(req) })) as unknown as ModelResponse,
    keyStatus: async () => {
      try {
        return asState(await op({ op: "status" }));
      } catch (e) {
        if (e === SIGNED_OUT) return { state: "signed-out" };
        throw e;
      }
    },
    saveKey: async (key) => asState(await op({ op: "save", key: key.trim() })),
    removeKey: async () => asState(await op({ op: "remove" })),
  };
}

let gateway: AiGateway | null = null;
/** The standalone app registers its account's gateway at startup. */
export function registerAiGateway(g: AiGateway | null) {
  gateway = g;
}
export function aiGateway(): AiGateway | null {
  return gateway;
}
/** Thrown by the app's transport when nobody is signed in. */
export const signedOutError = () => SIGNED_OUT;

/** USD per million tokens. Source: platform.claude.com/docs pricing (Dec 2026). */
const PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cacheRead: 0.01 },
  "claude-sonnet-5-5": { input: 2, output: 10, cacheRead: 0.1 },
  "claude-opus-5-5": { input: 4, output: 20, cacheRead: 0.2 },
};

export function costOf(model: string, u: ModelUsage): number {
  const p = PRICES[model] ?? PRICES["claude-sonnet-5-5"]!;
  const write = (u.cache_creation_input_tokens ?? 0) * p.input * 1.25; // 5-minute cache writes
  return (u.input_tokens * p.input + u.output_tokens * p.output + (u.cache_read_input_tokens ?? 0) * p.cacheRead + write) / 1_000_000;
}

/* ---------------------------------------------------------------------------
 * Hosted provider: when the app runs as a claude.ai page, the platform's
 * `sample` capability asks Claude on the viewer's own account — no API key.
 * The platform runs the tool loop; our tools' execute() enforce the same
 * propose-don't-act rule.
 * ------------------------------------------------------------------------- */
export interface SampleTool {
  name: string;
  description: string;
  inputSchema?: unknown;
  execute(input: unknown): Promise<unknown>;
}

export type SampleFn = ((
  input: string | { role: "user" | "assistant"; content: string }[],
  opts?: { tools?: SampleTool[]; modelTier?: "quick" | "default" | "complex"; cache?: boolean },
) => Promise<{ text: string; truncated?: boolean }>) & {
  /** what this view allows: `tools` is absent where page tools can't run */
  limits?: () => Promise<{ tools?: { maxCount: number } }>;
};

/** The platform's failure shape: a plain object, not an Error (String(e) gives "[object Object]"). */
export interface SampleError { code: string; message?: string; text?: string; reason?: string }

export function isSampleError(e: unknown): e is SampleError {
  return typeof e === "object" && e !== null && !(e instanceof Error) && typeof (e as SampleError).code === "string";
}

/** Arabic wording for each failure code of the hosted Claude. */
export function sampleErrorToAi(e: SampleError): AiError {
  switch (e.code) {
    case "not_granted":
      return new AiError("لم يُسمح لهذا التطبيق باستخدام Claude. أعد تحميل الصفحة واضغط «سماح» عندما يُطلب منك، أو أضف مفتاح API من إعدادات المساعد.", "auth");
    case "sampling_disabled":
    case "capability_disabled":
    case "not_declared":
      return new AiError("المساعد غير متاح لحسابك في هذه النافذة حالياً.", "auth");
    case "session_expired":
      return new AiError("انتهت جلستك في Claude. سجّل الدخول من جديد ثم أعد المحاولة.", "auth");
    case "rate_limited":
      return new AiError(e.reason === "usage_limit" ? "بلغتَ حد استخدامك في Claude لهذه الفترة. حاول لاحقاً." : "طلبات كثيرة في وقت قصير. انتظر دقيقة ثم أعد المحاولة.", "api");
    case "refused":
      return new AiError("لم يُجب Claude عن هذا الطلب. جرّب صياغة أخرى.", "api");
    case "empty_completion":
      return new AiError("لم يصل رد هذه المرة. جرّب سؤالاً أقصر أو أبسط.", "api");
    case "prompt_too_large":
      return new AiError("المحادثة أطول من اللازم. ابدأ محادثة جديدة.", "api");
    case "cancelled":
      return new AiError("أُلغي الطلب.", "api");
    case "upstream_error":
      return new AiError("تعذّر الوصول إلى Claude الآن. أعد المحاولة بعد قليل.", "network");
    default:
      return new AiError(`تعذّر تنفيذ طلب المساعد (الرمز: ${e.code}). أخبرني بهذا الرمز إن تكرر.`, "api");
  }
}

/** Readable text for any thrown value. */
export function errorText(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (isSampleError(e)) return sampleErrorToAi(e).message;
  if (typeof e === "object" && e !== null && typeof (e as { message?: unknown }).message === "string") return (e as { message: string }).message;
  return String(e);
}

let samplePromise: Promise<SampleFn | null> | null = null;

/** Resolves the platform's sample function, or null outside a hosted page. */
export function hostedSample(): Promise<SampleFn | null> {
  if (!samplePromise) {
    const host = (globalThis as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
    samplePromise = host?.use ? host.use("sample").then((s) => (s as SampleFn) ?? null, () => null) : Promise.resolve(null);
  }
  return samplePromise;
}
