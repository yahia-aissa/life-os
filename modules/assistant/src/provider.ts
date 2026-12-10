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

/** Calls the Claude API directly from the device with the user's own key. */
export function directAnthropic(apiKey: string, fetchImpl: typeof fetch = fetch): CallModel {
  return async (req) => {
    if (!apiKey) throw new AiError("أضف مفتاح Claude API من إعدادات المساعد.", "no-key");
    // static parts (system + tools) are marked for prompt caching
    const tools = req.tools.map((t, i) => (i === req.tools.length - 1 ? { ...t, cache_control: { type: "ephemeral" } } : t));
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
        body: JSON.stringify({
          model: req.model,
          max_tokens: req.maxTokens ?? 2048,
          system: [{ type: "text", text: req.system, cache_control: { type: "ephemeral" } }],
          tools: tools.length ? tools : undefined,
          messages: req.messages,
        }),
      });
    } catch {
      throw new AiError("تعذر الاتصال بخدمة الذكاء الاصطناعي. تحقق من الإنترنت.", "network");
    }
    if (res.status === 401 || res.status === 403) throw new AiError("مفتاح API غير صالح أو لا يملك صلاحية.", "auth");
    if (!res.ok) {
      const body = await res.text().catch(() => "");
      throw new AiError(`خطأ من الخدمة (${res.status}). ${body.slice(0, 200)}`, "api");
    }
    return (await res.json()) as ModelResponse;
  };
}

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

export type SampleFn = (
  input: string | { role: "user" | "assistant"; content: string }[],
  opts?: { tools?: SampleTool[]; modelTier?: "quick" | "default" | "complex"; cache?: boolean },
) => Promise<{ text: string; truncated?: boolean }>;

let samplePromise: Promise<SampleFn | null> | null = null;

/** Resolves the platform's sample function, or null outside a hosted page. */
export function hostedSample(): Promise<SampleFn | null> {
  if (!samplePromise) {
    const host = (globalThis as unknown as { claude?: { use(n: string): Promise<unknown> } }).claude;
    samplePromise = host?.use ? host.use("sample").then((s) => (s as SampleFn) ?? null, () => null) : Promise.resolve(null);
  }
  return samplePromise;
}
