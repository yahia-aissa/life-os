import { createKernel } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { assistantModule } from "./manifest";
import { AiError, apiErrorToAi, createGateway, signedOutError, type GatewayPost } from "./provider";
import { createAssistantService } from "./service";

const reply = { stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 }, content: [{ type: "text", text: "أهلاً" }] };

describe("account gateway (key on the server)", () => {
  it("sends Messages API bodies and reads key state", async () => {
    const post = vi.fn<GatewayPost>(async (p) =>
      p.op === "status" ? { status: 200, body: { state: "set", hint: "…abcd" } } : { status: 200, body: reply as unknown as Record<string, unknown> },
    );
    const g = createGateway(post);
    expect(await g.keyStatus()).toEqual({ state: "set", hint: "…abcd" });
    const res = await g.call({ model: "claude-sonnet-5-5", system: "s", messages: [{ role: "user", content: "مرحبا" }], tools: [] });
    expect(res.content[0]).toMatchObject({ text: "أهلاً" });
    const sent = post.mock.calls[1]![0] as { op: string; request: { model: string; system: unknown[]; max_tokens: number } };
    expect(sent.op).toBe("messages");
    expect(sent.request).toMatchObject({ model: "claude-sonnet-5-5", max_tokens: 2048 });
    expect(sent.request.system[0]).toMatchObject({ cache_control: { type: "ephemeral" } });
  });

  it("turns server answers into clear errors", async () => {
    const answer = (status: number, body: Record<string, unknown>) => createGateway(async () => ({ status, body }));
    await expect(answer(412, { error: "no_key" }).call({ model: "m", system: "", messages: [], tools: [] })).rejects.toMatchObject({ kind: "no-key" });
    await expect(answer(422, { error: "invalid_key", status: 401, message: "invalid x-api-key" }).saveKey("sk-ant-x")).rejects.toMatchObject({ kind: "auth" });
    await expect(answer(400, { error: "bad_key_format" }).saveKey("hello")).rejects.toMatchObject({ kind: "auth" });
    expect(await answer(401, { error: "unauthorized" }).keyStatus()).toEqual({ state: "signed-out" });
    expect(await createGateway(async () => { throw signedOutError(); }).keyStatus()).toEqual({ state: "signed-out" });
    expect(apiErrorToAi(400, '{"error":{"message":"Your credit balance is too low"}}').message).toContain("رصيدك");
  });

  it("is used when this device has no key of its own, instead of the hosted Claude", async () => {
    const kernel = await createKernel({ modules: [assistantModule], dbName: `gw-${Math.random()}` });
    const call = vi.fn(async () => reply as never);
    const sample = vi.fn(async () => null);
    const gateway = { call, keyStatus: vi.fn(), saveKey: vi.fn(), removeKey: vi.fn() };
    const service = createAssistantService(kernel.context("assistant"), { gateway, sample });
    expect(await service.usesHostedClaude()).toBe(false);
    await service.send(null, "مرحبا", [], []);
    expect(call).toHaveBeenCalledOnce();
    expect(sample).not.toHaveBeenCalled();
    expect(await service.usage.list()).toHaveLength(1); // spending is still counted on the device

    // a key typed on this device still wins
    await service.saveSettings({ apiKey: "sk-ant-local" });
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValueOnce(new TypeError("offline"));
    await expect(service.send(null, "مرحبا", [], [])).rejects.toBeInstanceOf(AiError);
    expect(fetchSpy).toHaveBeenCalledWith("https://api.anthropic.com/v1/messages", expect.anything());
    expect(call).toHaveBeenCalledOnce();
    fetchSpy.mockRestore();
    kernel.close();
  });
});
