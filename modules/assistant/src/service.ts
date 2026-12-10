import { localDate, type AiTool, type ModuleContext } from "@life-os/kernel";
import { buildSystemPrompt, runAgentTurn, runSampleTurn, trimHistory } from "./agent";
import { aiGateway, AiError, costOf, directAnthropic, hostedSample, isSampleError, sampleErrorToAi, type AiGateway, type CallModel, type ModelUsage, type SampleFn } from "./provider";
import type { AiAction, AssistantSettings, ChatMessage, Conversation, MemoryItem, UsageRecord } from "./types";

export const DEFAULT_SETTINGS: AssistantSettings = { id: "settings", apiKey: "", chatModel: "claude-sonnet-5-5", quickModel: "claude-haiku-5-5", monthlyCap: 10 };

export function createAssistantService(
  ctx: ModuleContext,
  opts: { callModel?: (s: AssistantSettings) => CallModel; sample?: () => Promise<SampleFn | null>; gateway?: AiGateway | null } = {},
) {
  /** Where the model is reached, in order: a key on this device, the account's key on the server, the hosted page's Claude. */
  const gw = () => (opts.gateway !== undefined ? opts.gateway : aiGateway());
  const conversations = ctx.repository<Conversation>("conversations", "conversation");
  const messages = ctx.repository<ChatMessage>("messages", "chat-message");
  const actions = ctx.repository<AiAction>("actions", "ai-action");
  const memory = ctx.repository<MemoryItem>("memory", "memory");
  const usage = ctx.repository<UsageRecord>("usage", "ai-usage");
  const settingsTable = ctx.table<AssistantSettings>("settings");

  const getSettings = async (): Promise<AssistantSettings> => ({ ...DEFAULT_SETTINGS, ...(await settingsTable.get("settings")) });
  const modelFor = (s: AssistantSettings): CallModel => {
    if (opts.callModel) return opts.callModel(s);
    const g = gw();
    return !s.apiKey && g ? g.call : directAnthropic(s.apiKey);
  };

  const monthCost = async (month = localDate().slice(0, 7)) => (await usage.list((u) => u.date.startsWith(month))).reduce((s, u) => s + u.cost, 0);

  const recordUsage = (purpose: UsageRecord["purpose"]) => async (model: string, u: ModelUsage) => {
    await usage.create({
      date: localDate(), model, purpose, cost: costOf(model, u),
      inputTokens: u.input_tokens, outputTokens: u.output_tokens,
      cacheReadTokens: u.cache_read_input_tokens ?? 0, cacheWriteTokens: u.cache_creation_input_tokens ?? 0,
    });
  };

  /** Hosted pages use the viewer's Claude account unless an API key is set. */
  const sampleFor = async (s: AssistantSettings) => (s.apiKey || opts.callModel || gw() ? null : await (opts.sample ?? hostedSample)());

  const guard = async (s: AssistantSettings) => {
    if (!s.apiKey && !opts.callModel && !gw()) throw new AiError("أضف مفتاح Claude API من إعدادات المساعد.", "no-key");
    if ((await monthCost()) >= s.monthlyCap) throw new AiError(`بلغت سقف الإنفاق الشهري (${s.monthlyCap}$). يمكنك رفعه من الإعدادات.`, "cap");
  };

  const service = {
    conversations, messages, actions, memory, usage,
    getSettings,
    saveSettings: async (patch: Partial<Omit<AssistantSettings, "id">>) => settingsTable.put({ ...(await getSettings()), ...patch }),
    monthCost,

    /** One user turn. `tools` = kernel.aiTools(), `moduleNames` for the prompt. */
    async send(conversationId: string | null, text: string, tools: AiTool[], moduleNames: string[]) {
      const settings = await getSettings();
      const sample = await sampleFor(settings);
      if (!sample) await guard(settings);
      const conv = conversationId ? await conversations.get(conversationId) : null;
      const conversation = conv ?? (await conversations.create({ title: text.trim().slice(0, 48) }));

      const previous = (await messages.list((m) => m.conversationId === conversation.id)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const lastAssistant = [...previous].reverse().find((m) => m.role === "assistant");
      // tell the model what happened to its last proposals
      let preface = "";
      if (lastAssistant?.actionIds.length) {
        const decided = await Promise.all(lastAssistant.actionIds.map((id) => actions.get(id)));
        const lines = decided.filter(Boolean).map((a) => `«${a!.summary}»: ${a!.status === "approved" ? "وافق المستخدم ونُفِّذ" : a!.status === "rejected" ? "رفضه المستخدم" : a!.status === "failed" ? `فشل التنفيذ (${a!.error ?? ""})` : "لم يقرر بعد"}`);
        if (lines.length) preface = `[ملاحظة من النظام عن الاقتراحات السابقة: ${lines.join("؛ ")}]\n\n`;
      }

      await messages.create({ conversationId: conversation.id, role: "user", text, api: [], actionIds: [] });
      const mem = (await memory.list()).map((m) => m.text);
      const history = trimHistory(previous.filter((m) => m.role === "assistant").map((m) => m.api));

      const system = buildSystemPrompt({ now: new Date(), memory: mem, modules: moduleNames });
      const propose = async (tool: AiTool, input: unknown, summary: string) =>
        (await actions.create({ conversationId: conversation.id, tool: tool.name, input, summary, status: "pending" })).id;
      const turn = sample
        ? await runSampleTurn(previous.slice(-16).map((m) => ({ role: m.role, content: m.text })), preface + text, { sample, system, tools, propose })
        : await runAgentTurn(history, preface + text, { callModel: modelFor(settings), model: settings.chatModel, system, tools, onUsage: recordUsage("chat"), propose });

      const reply = await messages.create({ conversationId: conversation.id, role: "assistant", text: turn.text || "…", api: turn.api, actionIds: turn.actionIds });
      await conversations.update(conversation.id, { title: conversation.title });
      return { conversationId: conversation.id, messageId: reply.id };
    },

    async approve(actionId: string) {
      const a = await actions.get(actionId);
      if (!a || a.status !== "pending") return a;
      try {
        await ctx.runTool(a.tool, a.input);
        const done = await actions.update(a.id, { status: "approved" });
        await ctx.events.emit("assistant.action.approved", { actionId: a.id, tool: a.tool });
        return done;
      } catch (error) {
        return actions.update(a.id, { status: "failed", error: String((error as Error).message ?? error) });
      }
    },

    reject: (actionId: string) => actions.update(actionId, { status: "rejected" }),

    /**
     * Deletes a conversation with its messages and the changes it proposed
     * (soft delete, so other devices follow). Spending records stay: the
     * monthly cap keeps counting what was already spent.
     */
    async removeConversation(id: string) {
      const [msgs, acts] = await Promise.all([
        messages.list((m) => m.conversationId === id),
        actions.list((a) => a.conversationId === id),
      ]);
      for (const m of msgs) await messages.remove(m.id);
      for (const a of acts) await actions.remove(a.id);
      await conversations.remove(id);
    },

    remember: (text: string) => memory.create({ text: text.trim() }),
    forget: (id: string) => memory.remove(id),

    /** Whether the assistant runs on the viewer's Claude account (hosted page). */
    usesHostedClaude: async () => !!(await sampleFor(await getSettings())),

    /** The account's key on the server, when the app has one (standalone app). */
    gateway: () => gw(),

    /** Short AI reading of a completed review (used by the reviews module). */
    async reviewInsight(reviewId: string) {
      const settings = await getSettings();
      const sample = await sampleFor(settings);
      if (!sample) await guard(settings);
      const reviews = await ctx.runTool<Array<{ id: string }>>("reviews_recent", { limit: 12 });
      const review = reviews.find((r) => r.id === reviewId);
      if (!review) throw new Error("review not found");
      const previous = reviews.filter((r) => r.id !== reviewId).slice(0, 2);
      const coach = "أنت مدرب شخصي حكيم. اقرأ مراجعة المستخدم وأرقامها واكتب بالعربية 3 إلى 5 جمل: ما الذي يسير جيداً، النمط الذي يحتاج انتباهاً، واقتراح عملي واحد أو اثنان للفترة القادمة. لا تكرر الأرقام كلها، ولا تستخدم عناوين.";
      if (sample) {
        try {
          return (await sample(`${coach}\n\n${JSON.stringify({ review, previous })}`, { modelTier: "default", cache: false })).text.trim();
        } catch (error) {
          throw isSampleError(error) ? sampleErrorToAi(error) : error;
        }
      }
      const res = await modelFor(settings)({
        model: settings.chatModel,
        system: coach,
        messages: [{ role: "user", content: JSON.stringify({ review, previous }) }],
        tools: [],
        maxTokens: 600,
      });
      await recordUsage("review")(settings.chatModel, res.usage);
      return res.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
    },
  };
  return service;
}

export type AssistantService = ReturnType<typeof createAssistantService>;
