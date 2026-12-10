import { createKernel, defineModule } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { assistantModule } from "./manifest";
import type { ModelResponse } from "./provider";
import { createAssistantService } from "./service";

const usage = { input_tokens: 1000, output_tokens: 100 };
const created: string[] = [];
const fakeTasks = defineModule({
  id: "planning", name: "المهام", version: "1",
  aiTools: () => [
    { name: "planning_create_task", description: "إنشاء مهمة جديدة", mutates: true, input: z.object({ title: z.string() }), execute: async (i) => { created.push((i as { title: string }).title); return { id: "t1" }; } },
  ],
});

async function boot(responses: ModelResponse[]) {
  const kernel = await createKernel({ modules: [fakeTasks, assistantModule], dbName: `ai-${Math.random()}` });
  const callModel = vi.fn(async () => responses.shift()!);
  const service = createAssistantService(kernel.context("assistant"), { callModel: () => callModel });
  return { kernel, service, callModel };
}

describe("assistant service", () => {
  it("proposes, waits for approval, executes through the owning module, and reports back", async () => {
    created.length = 0;
    const { kernel, service, callModel } = await boot([
      { stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: "u1", name: "planning_create_task", input: { title: "شراء هدية" } }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "اقترحت مهمة." }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "رائع." }] },
    ]);
    const { conversationId, messageId } = await service.send(null, "ذكرني بشراء هدية", kernel.aiTools(), ["المهام"]);
    const reply = await service.messages.get(messageId);
    expect(reply).toMatchObject({ text: "اقترحت مهمة.", actionIds: [expect.any(String)] });
    expect(created).toEqual([]); // nothing executed yet

    const action = await service.approve(reply!.actionIds[0]!);
    expect(action?.status).toBe("approved");
    expect(created).toEqual(["شراء هدية"]);
    expect((await service.approve(reply!.actionIds[0]!))?.status).toBe("approved"); // idempotent
    expect(created).toHaveLength(1);

    await service.send(conversationId, "شكراً", kernel.aiTools(), ["المهام"]);
    const lastCall = callModel.mock.calls.at(-1) as unknown as [{ messages: { role: string; content: unknown }[] }];
    const lastUser = lastCall[0].messages.at(-1)!;
    expect(String(lastUser.content)).toContain("وافق المستخدم ونُفِّذ");
    // history from the first turn is replayed (user, assistant+tool_use, tool_result, assistant)
    expect(lastCall[0].messages).toHaveLength(5);

    expect((await service.usage.list())).toHaveLength(3);
    expect(await service.monthCost()).toBeGreaterThan(0);
    kernel.close();
  });

  it("enforces the monthly spending cap", async () => {
    const { kernel, service } = await boot([]);
    await service.saveSettings({ monthlyCap: 0 });
    await expect(service.send(null, "مرحبا", kernel.aiTools(), [])).rejects.toMatchObject({ kind: "cap" });
    kernel.close();
  });

  it("rejects and remembers", async () => {
    const { kernel, service } = await boot([
      { stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: "m", name: "assistant_remember", input: { text: "يفضل العمل صباحاً" } }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "حسناً" }] },
    ]);
    const { messageId } = await service.send(null, "أنا أعمل أفضل صباحاً", kernel.aiTools(), []);
    const [id] = (await service.messages.get(messageId))!.actionIds;
    await service.approve(id!);
    expect((await service.memory.list()).map((m) => m.text)).toEqual(["يفضل العمل صباحاً"]);
    kernel.close();
  });
});

describe("hosted assistant (no API key)", () => {
  it("uses the platform sample when no key is set, without spending caps", async () => {
    const kernel = await createKernel({ modules: [fakeTasks, assistantModule], dbName: `ai-${Math.random()}` });
    const sample = vi.fn(async () => ({ text: "أهلاً من حسابك" }));
    const service = createAssistantService(kernel.context("assistant"), { sample: async () => sample as never });
    await service.saveSettings({ monthlyCap: 0 }); // cap applies to API keys only
    const { messageId } = await service.send(null, "مرحبا", kernel.aiTools(), []);
    expect((await service.messages.get(messageId))?.text).toBe("أهلاً من حسابك");
    expect(await service.usesHostedClaude()).toBe(true);
    await service.saveSettings({ apiKey: "sk-x" });
    expect(await service.usesHostedClaude()).toBe(false);
    kernel.close();
  });

  it("deletes a conversation with its messages and proposals, but keeps what was spent", async () => {
    const { kernel, service } = await boot([
      { stop_reason: "tool_use", usage, content: [{ type: "tool_use", id: "u1", name: "planning_create_task", input: { title: "مهمة" } }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "اقترحت مهمة." }] },
      { stop_reason: "end_turn", usage, content: [{ type: "text", text: "محادثة أخرى." }] },
    ]);
    const a = await service.send(null, "أضف مهمة", kernel.aiTools(), ["المهام"]);
    const b = await service.send(null, "سؤال آخر", kernel.aiTools(), ["المهام"]);
    const spent = await service.monthCost();

    await service.removeConversation(a.conversationId);

    expect((await service.conversations.list()).map((c) => c.id)).toEqual([b.conversationId]);
    expect(await service.messages.list((m) => m.conversationId === a.conversationId)).toEqual([]);
    expect(await service.actions.list((x) => x.conversationId === a.conversationId)).toEqual([]);
    expect(await service.messages.list((m) => m.conversationId === b.conversationId)).toHaveLength(2);
    expect(await service.monthCost()).toBe(spent);
    kernel.close();
  });
});
