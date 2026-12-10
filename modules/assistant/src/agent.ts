import { formatArabicDate, normalizeArabic, type AiTool } from "@life-os/kernel";
import { zodToJsonSchema } from "zod-to-json-schema";
import { isSampleError, sampleErrorToAi, type CallModel, type ModelUsage, type SampleFn } from "./provider";
import type { ApiMessage, ContentBlock } from "./types";

/** Tools that belong to the assistant itself and must not be offered to the model. */
export const INTERNAL_TOOLS = new Set(["assistant_review_insight"]);

export function toolSchemas(tools: AiTool[]) {
  return tools
    .filter((t) => !INTERNAL_TOOLS.has(t.name))
    .map((t) => {
      const schema = zodToJsonSchema(t.input as never, { target: "openApi3", $refStrategy: "none" }) as Record<string, unknown>;
      delete schema.$schema;
      return { name: t.name, description: `${t.description}${t.mutates ? " (يتطلب موافقة المستخدم)" : ""}`, input_schema: { type: "object", ...schema } };
    });
}

export function buildSystemPrompt(opts: { now: Date; memory: string[]; modules: string[] }): string {
  const date = formatArabicDate(opts.now);
  const iso = opts.now.toISOString();
  return [
    "أنت مساعد «نظام حياتي» (Life OS)، نظام شخصي لإدارة المهام والعادات والأهداف والتعلم واليوميات.",
    `اليوم: ${date} — الوقت الحالي (ISO): ${iso}. المنطقة الزمنية: الجزائر (UTC+1). الأسبوع يبدأ يوم السبت.`,
    `الوحدات المثبتة: ${opts.modules.join("، ")}.`,
    "",
    "قواعد:",
    "- أجب بالعربية، باختصار ووضوح، بنبرة دافئة وعملية.",
    "- اقرأ بيانات المستخدم بالأدوات قبل أن تحكم أو تخطط؛ لا تخمّن الأرقام.",
    "- الأدوات التي تغيّر البيانات لا تُنفَّذ فوراً: تُعرض على المستخدم كاقتراحات ليوافق عليها. لا تقل أبداً «تم» أو «أضفت»؛ قل «اقترحت» أو «جهزت لك».",
    "- اقترح تغييرات قليلة ومحددة. عند التخطيط ليوم: احترم المواعيد الموجودة وأوقات الصلاة، وضع المهام الصعبة في أفضل أوقات تركيز المستخدم.",
    "- التواريخ بصيغة YYYY-MM-DD والأوقات بصيغة HH:MM عند استدعاء الأدوات.",
    "- إن عرفت شيئاً ثابتاً ومفيداً عن المستخدم (عادة، تفضيل، ظرف)، اقترح حفظه بأداة assistant_remember.",
    opts.memory.length ? `\nما تعرفه عن المستخدم:\n${opts.memory.map((m) => `- ${m}`).join("\n")}` : "",
  ].join("\n");
}

/** Arabic one-liner for an approval card. */
export function summarizeAction(tool: AiTool, input: unknown): string {
  const i = (input ?? {}) as Record<string, unknown>;
  const key = ["title", "name", "text"].map((k) => i[k]).find((v) => typeof v === "string") as string | undefined;
  const when = [i.date ?? i.dueDate, i.start].filter((v) => typeof v === "string").join(" ");
  // first clause of the description only (drop technical hints like "الوقت بصيغة HH:MM")
  const base = tool.description.split(/[.(،]/)[0]!.trim();
  return [base, key && `«${key}»`, when && `· ${when}`].filter(Boolean).join(" ");
}

export interface AgentDeps {
  callModel: CallModel;
  model: string;
  system: string;
  tools: AiTool[];
  onUsage(model: string, usage: ModelUsage): Promise<void>;
  /** Persist a proposed change and return its id. */
  propose(tool: AiTool, input: unknown, summary: string): Promise<string>;
  maxSteps?: number;
}

export interface TurnResult {
  /** API messages produced in this turn, starting with the user message */
  api: ApiMessage[];
  text: string;
  actionIds: string[];
}

const MAX_RESULT = 8000;

/**
 * One user turn of the agent loop: call the model, run read-only tools,
 * turn mutating tools into proposals, repeat until the model stops.
 */
export async function runAgentTurn(history: ApiMessage[], userText: string, deps: AgentDeps): Promise<TurnResult> {
  const byName = new Map(deps.tools.map((t) => [t.name, t]));
  const schemas = toolSchemas(deps.tools);
  const userMsg: ApiMessage = { role: "user", content: userText };
  const produced: ApiMessage[] = [userMsg];
  const messages: ApiMessage[] = [...history, userMsg];
  const actionIds: string[] = [];
  const texts: string[] = [];

  for (let step = 0; step < (deps.maxSteps ?? 6); step++) {
    const res = await deps.callModel({ model: deps.model, system: deps.system, messages: [...messages], tools: schemas });
    await deps.onUsage(deps.model, res.usage);
    const assistant: ApiMessage = { role: "assistant", content: res.content };
    messages.push(assistant);
    produced.push(assistant);
    for (const b of res.content) if (b.type === "text" && b.text.trim()) texts.push(b.text.trim());
    if (res.stop_reason !== "tool_use") break;

    const results: ContentBlock[] = [];
    for (const block of res.content) {
      if (block.type !== "tool_use") continue;
      const tool = byName.get(block.name);
      if (!tool || INTERNAL_TOOLS.has(block.name)) {
        results.push({ type: "tool_result", tool_use_id: block.id, content: `الأداة ${block.name} غير متاحة`, is_error: true });
        continue;
      }
      const parsed = tool.input.safeParse(block.input);
      if (!parsed.success) {
        results.push({ type: "tool_result", tool_use_id: block.id, content: `مدخلات غير صالحة: ${parsed.error.message.slice(0, 500)}`, is_error: true });
        continue;
      }
      if (tool.mutates) {
        const id = await deps.propose(tool, parsed.data, summarizeAction(tool, parsed.data));
        actionIds.push(id);
        results.push({ type: "tool_result", tool_use_id: block.id, content: JSON.stringify({ status: "proposed", actionId: id, note: "عُرض على المستخدم للموافقة؛ لم يُنفَّذ بعد." }) });
        continue;
      }
      try {
        const out = JSON.stringify(await tool.execute(parsed.data)) ?? "null";
        results.push({ type: "tool_result", tool_use_id: block.id, content: out.length > MAX_RESULT ? `${out.slice(0, MAX_RESULT)}…(مقتطع)` : out });
      } catch (error) {
        results.push({ type: "tool_result", tool_use_id: block.id, content: `فشل التنفيذ: ${String((error as Error).message ?? error)}`, is_error: true });
      }
    }
    const toolMsg: ApiMessage = { role: "user", content: results };
    messages.push(toolMsg);
    produced.push(toolMsg);
  }
  return { api: produced, text: texts.join("\n\n"), actionIds };
}

/** Last `turns` complete turns of API history (never splits tool_use/tool_result pairs). */
export function trimHistory(turns: ApiMessage[][], maxTurns = 8): ApiMessage[] {
  return turns.slice(-maxTurns).flat();
}

/**
 * One user turn through the hosted `sample` capability. The platform runs the
 * tool loop; read tools execute, write tools become proposals.
 */
export async function runSampleTurn(
  history: { role: "user" | "assistant"; content: string }[],
  userText: string,
  deps: { sample: SampleFn; system: string; tools: AiTool[]; propose: AgentDeps["propose"] },
): Promise<TurnResult> {
  const actionIds: string[] = [];
  const schemas = new Map(toolSchemas(deps.tools).map((s) => [s.name, s]));
  // the hosted view caps how many page tools one call may offer (16 today), or offers none
  const limits = await deps.sample.limits?.().catch(() => null);
  const maxTools = limits ? (limits.tools?.maxCount ?? 0) : Infinity;
  const offered = pickTools(deps.tools.filter((t) => schemas.has(t.name)), userText, maxTools);
  const tools = offered
    .map((t) => ({
      name: t.name,
      description: schemas.get(t.name)!.description,
      inputSchema: schemas.get(t.name)!.input_schema,
      async execute(input: unknown) {
        const parsed = t.input.safeParse(input);
        if (!parsed.success) throw new Error(`مدخلات غير صالحة: ${parsed.error.message.slice(0, 300)}`);
        if (t.mutates) {
          const id = await deps.propose(t, parsed.data, summarizeAction(t, parsed.data));
          actionIds.push(id);
          return { status: "proposed", actionId: id, note: "عُرض على المستخدم للموافقة؛ لم يُنفَّذ بعد." };
        }
        const out = JSON.stringify(await t.execute(parsed.data)) ?? "null";
        return out.length > MAX_RESULT ? `${out.slice(0, MAX_RESULT)}…(مقتطع)` : JSON.parse(out);
      },
    }));
  // sample is memoryless: instructions travel with the first message
  // roles must alternate (a failed turn can leave two user messages in a row)
  const messages: { role: "user" | "assistant"; content: string }[] = [];
  for (const m of [...history, { role: "user" as const, content: userText }]) {
    const last = messages.at(-1);
    if (last && last.role === m.role) last.content += `\n\n${m.content}`;
    else if (messages.length || m.role === "user") messages.push({ ...m });
  }
  messages[0] = { ...messages[0]!, content: `${deps.system}\n\n---\n\n${messages[0]!.content}` };
  if (tools.length === 0 && deps.tools.length > 0) {
    messages[0]!.content += "\n\n[ملاحظة: لا تتوفر لك أدوات في هذه النافذة؛ أجب من المعلومات المتاحة فقط ولا تدّعِ أنك نفّذت شيئاً.]";
  }
  let res: { text: string };
  try {
    res = await deps.sample(messages, tools.length ? { tools, modelTier: "default", cache: false } : { modelTier: "default", cache: false });
  } catch (error) {
    if (isSampleError(error)) {
      console.warn("[assistant] sample failed", error.code, error.message);
      throw sampleErrorToAi(error);
    }
    throw error;
  }
  const text = res.text.trim();
  return { api: [{ role: "user", content: userText }, { role: "assistant", content: text }], text, actionIds };
}

/**
 * Keep at most `max` tools, the ones that best match the request: a tool
 * scores by words it shares with the message (name or description), ties
 * keep the modules' order. Read-only tools outrank changes on a tie.
 */
export function pickTools(tools: AiTool[], userText: string, max: number): AiTool[] {
  if (tools.length <= max) return tools;
  const words = (s: string) => new Set(normalizeArabic(s).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3).map((w) => w.replace(/^ال/, "").slice(0, 5)));
  const asked = words(userText);
  const scored = tools.map((t, i) => {
    const own = words(`${t.name.replace(/_/g, " ")} ${t.description}`);
    let hits = 0;
    for (const w of own) if (asked.has(w)) hits++;
    return { t, i, score: hits * 2 + (t.mutates ? 0 : 1) };
  });
  return scored
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .slice(0, Math.max(0, max))
    .sort((a, b) => a.i - b.i)
    .map((x) => x.t);
}
