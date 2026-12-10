import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { buildSystemPrompt, runAgentTurn, summarizeAction, toolSchemas } from "./agent";
import { costOf, directAnthropic, type ModelResponse } from "./provider";
import type { AiTool } from "@life-os/kernel";

const listTasks: AiTool = { name: "planning_list_tasks", description: "عرض المهام", mutates: false, input: z.object({ view: z.enum(["today", "all"]) }), execute: async () => [{ title: "تقرير" }] };
const createTask: AiTool = { name: "planning_create_task", description: "إنشاء مهمة جديدة", mutates: true, input: z.object({ title: z.string().min(1), dueDate: z.string().optional() }), execute: vi.fn() };
const usage = { input_tokens: 1000, output_tokens: 200 };

function scripted(responses: ModelResponse[]) {
  const calls: unknown[] = [];
  return { calls, call: async (req: unknown) => { calls.push(req); return responses.shift()!; } };
}

describe("agent loop", () => {
  it("runs read tools, turns writes into proposals, and finishes", async () => {
    const model = scripted([
      { stop_reason: "tool_use", usage, content: [{ type: "text", text: "سأنظر في مهامك." }, { type: "tool_use", id: "t1", name: "planning_list_tasks", input: { view: "today" } }] },
      { stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: "t2", name: "planning_create_task", input: { title: "مراجعة التقرير", dueDate: "2026-12-11" } }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "اقترحت عليك مهمة للغد." }] },
    ]);
    const propose = vi.fn(async () => "a1");
    const onUsage = vi.fn(async () => {});
    const r = await runAgentTurn([], "خطط لي الغد", { callModel: model.call, model: "claude-sonnet-5-5", system: "s", tools: [listTasks, createTask], propose, onUsage });

    expect(createTask.execute).not.toHaveBeenCalled(); // never executed directly
    expect(propose).toHaveBeenCalledWith(createTask, { title: "مراجعة التقرير", dueDate: "2026-12-11" }, expect.stringContaining("«مراجعة التقرير»"));
    expect(r.actionIds).toEqual(["a1"]);
    expect(r.text).toBe("سأنظر في مهامك.\n\nاقترحت عليك مهمة للغد.");
    expect(onUsage).toHaveBeenCalledTimes(3);
    // user, assistant, tool results, assistant, tool results, assistant
    expect(r.api.map((m) => m.role)).toEqual(["user", "assistant", "user", "assistant", "user", "assistant"]);
    const toolResult = (r.api[2]!.content as { content: string }[])[0]!.content;
    expect(JSON.parse(toolResult)).toEqual([{ title: "تقرير" }]);
  });

  it("reports invalid input and unknown tools back to the model", async () => {
    const model = scripted([
      { stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: "x", name: "planning_create_task", input: { title: "" } }, { type: "tool_use", id: "y", name: "ghost", input: {} }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "حسناً" }] },
    ]);
    const r = await runAgentTurn([], "؟", { callModel: model.call, model: "m", system: "s", tools: [createTask], propose: vi.fn(), onUsage: vi.fn(async () => {}) });
    const results = r.api[2]!.content as { is_error?: boolean }[];
    expect(results.map((x) => x.is_error)).toEqual([true, true]);
  });

  it("stops after maxSteps", async () => {
    const loop = { stop_reason: "tool_use", usage, content: [{ type: "tool_use" as const, id: "t", name: "planning_list_tasks", input: { view: "all" } }] };
    const callModel = vi.fn(async () => loop);
    await runAgentTurn([], "؟", { callModel, model: "m", system: "s", tools: [listTasks], propose: vi.fn(), onUsage: vi.fn(async () => {}), maxSteps: 3 });
    expect(callModel).toHaveBeenCalledTimes(3);
  });
});

describe("helpers", () => {
  it("converts zod schemas to JSON schema and hides internal tools", () => {
    const internal: AiTool = { ...listTasks, name: "assistant_review_insight" };
    const schemas = toolSchemas([listTasks, createTask, internal]);
    expect(schemas.map((s) => s.name)).toEqual(["planning_list_tasks", "planning_create_task"]);
    expect(schemas[1]!.input_schema).toMatchObject({ type: "object", required: ["title"] });
    expect(schemas[1]!.description).toContain("يتطلب موافقة");
  });

  it("builds an Arabic system prompt with memory", () => {
    const p = buildSystemPrompt({ now: new Date("2026-12-10T09:00:00Z"), memory: ["يفضل العمل صباحاً"], modules: ["المهام"] });
    expect(p).toContain("يفضل العمل صباحاً");
    expect(p).toContain("لا تقل أبداً «تم»");
  });

  it("summarizes actions", () => {
    expect(summarizeAction(createTask, { title: "x", dueDate: "2026-12-11" })).toBe("إنشاء مهمة جديدة «x» · 2026-12-11");
    const add = { ...createTask, description: "إضافة حدث أو حجز وقت. الوقت بصيغة HH:MM" };
    expect(summarizeAction(add, { title: "اجتماع", date: "2026-12-11", start: "09:00" })).toBe("إضافة حدث أو حجز وقت «اجتماع» · 2026-12-11 09:00");
  });

  it("prices usage including cache", () => {
    expect(costOf("claude-sonnet-5-5", { input_tokens: 1_000_000, output_tokens: 100_000 })).toBeCloseTo(3);
    expect(costOf("claude-haiku-5-5", { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 })).toBeCloseTo(0.01);
  });

  it("sends the right request to the Claude API", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ content: [], stop_reason: "end_turn", usage }), { status: 200 }));
    await directAnthropic("sk-test", fetchImpl as never)({ model: "claude-haiku-5-5", system: "s", messages: [{ role: "user", content: "مرحبا" }], tools: toolSchemas([listTasks]) });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.anthropic.com/v1/messages");
    expect((init.headers as Record<string, string>)["anthropic-dangerous-direct-browser-access"]).toBe("true");
    const body = JSON.parse(init.body as string);
    expect(body.system[0].cache_control).toEqual({ type: "ephemeral" });
    expect(body.tools.at(-1).cache_control).toEqual({ type: "ephemeral" });
  });

  it("maps auth errors", async () => {
    const fetchImpl = vi.fn(async () => new Response("no", { status: 401 }));
    await expect(directAnthropic("bad", fetchImpl as never)({ model: "m", system: "", messages: [], tools: [] })).rejects.toMatchObject({ kind: "auth" });
    await expect(directAnthropic("", fetchImpl as never)({ model: "m", system: "", messages: [], tools: [] })).rejects.toMatchObject({ kind: "no-key" });
  });
});

describe("hosted sample turn", () => {
  it("runs reads, proposes writes, sends instructions, and keeps roles alternating", async () => {
    const { runSampleTurn } = await import("./agent");
    const seen: { input: unknown; tools: string[] }[] = [];
    const sample = vi.fn(async (input: unknown, opts?: { tools?: { name: string; execute(i: unknown): Promise<unknown> }[] }) => {
      seen.push({ input, tools: opts!.tools!.map((t) => t.name) });
      const read = await opts!.tools!.find((t) => t.name === "planning_list_tasks")!.execute({ view: "today" });
      const write = await opts!.tools!.find((t) => t.name === "planning_create_task")!.execute({ title: "شراء هدية" });
      await expect(opts!.tools!.find((t) => t.name === "planning_create_task")!.execute({ title: "" })).rejects.toThrow(/غير صالحة/);
      return { text: `قرأت ${JSON.stringify(read)} و ${JSON.stringify(write)}` };
    });
    const propose = vi.fn(async () => "a9");
    const r = await runSampleTurn(
      [{ role: "assistant", content: "مرحباً" }, { role: "user", content: "سؤال بلا رد" }],
      "خطط يومي",
      { sample: sample as never, system: "SYSTEM", tools: [listTasks, createTask], propose },
    );
    expect(createTask.execute).not.toHaveBeenCalled();
    expect(r.actionIds).toEqual(["a9"]);
    expect(r.text).toContain("تقرير");
    const msgs = seen[0]!.input as { role: string; content: string }[];
    expect(msgs.map((m) => m.role)).toEqual(["user"]); // leading assistant dropped, consecutive users merged
    expect(msgs[0]!.content.startsWith("SYSTEM")).toBe(true);
    expect(msgs[0]!.content).toContain("سؤال بلا رد\n\nخطط يومي");
  });

  it("offers no more tools than the view allows, picking the ones the request is about", async () => {
    const { runSampleTurn, pickTools } = await import("./agent");
    const many = Array.from({ length: 20 }, (_, i) => ({ ...listTasks, name: `tool_${i}`, description: i === 19 ? "يضيف كتاباً إلى قائمة القراءة" : `أداة رقم ${i}` }));
    let offered: string[] = [];
    const sample = Object.assign(
      vi.fn(async (_input: unknown, opts?: { tools?: { name: string }[] }) => { offered = opts!.tools!.map((t) => t.name); return { text: "تم" }; }),
      { limits: async () => ({ tools: { maxCount: 16 } }) },
    );
    await runSampleTurn([], "أضف كتاب العادات الذرية إلى القراءة", { sample: sample as never, system: "S", tools: many, propose: vi.fn() });
    expect(offered).toHaveLength(16);
    expect(offered).toContain("tool_19");
    expect(pickTools(many, "x", 100)).toHaveLength(20);
  });

  it("answers without tools where the view runs none", async () => {
    const { runSampleTurn } = await import("./agent");
    let opts: { tools?: unknown[] } | undefined;
    const sample = Object.assign(vi.fn(async (_i: unknown, o?: { tools?: unknown[] }) => { opts = o; return { text: "جواب" }; }), { limits: async () => ({}) });
    const r = await runSampleTurn([], "ما مهامي؟", { sample: sample as never, system: "S", tools: [listTasks], propose: vi.fn() });
    expect(opts?.tools).toBeUndefined();
    expect(r.text).toBe("جواب");
  });

  it("turns the platform's plain-object failures into readable Arabic errors", async () => {
    const { runSampleTurn } = await import("./agent");
    const { AiError, errorText } = await import("./provider");
    const fail = (code: string, reason?: string) => Object.assign(vi.fn(async () => { throw { code, message: "x", reason }; }), { limits: async () => ({ tools: { maxCount: 16 } }) });
    await expect(runSampleTurn([], "مرحبا", { sample: fail("rate_limited", "usage_limit") as never, system: "S", tools: [listTasks], propose: vi.fn() }))
      .rejects.toThrow(/حد استخدامك/);
    await expect(runSampleTurn([], "مرحبا", { sample: fail("invalid_request") as never, system: "S", tools: [listTasks], propose: vi.fn() }))
      .rejects.toBeInstanceOf(AiError);
    expect(errorText({ code: "not_granted", message: "x" })).toMatch(/سماح/);
    expect(errorText({ code: "weird_new_code" })).toContain("weird_new_code");
    expect(errorText({ message: "plain" })).toBe("plain");
  });
});
