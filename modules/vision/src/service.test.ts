import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { visionModule } from "./manifest";
import { addValue, createVisionService } from "./service";
import { STATEMENT_ID } from "./types";

const setup = async () => {
  const kernel = await createKernel({ modules: [visionModule], dbName: `vision-${Date.now()}-${Math.random()}` });
  return { kernel, service: createVisionService(kernel.context("vision")) };
};

describe("addValue", () => {
  it("trims, ignores empty and duplicate names", () => {
    const one = addValue([], "  الصدق ", " قول الحق ");
    expect(one).toEqual([{ id: expect.any(String), name: "الصدق", meaning: "قول الحق" }]);
    expect(addValue(one, "الصدق")).toBe(one);
    expect(addValue(one, "   ")).toBe(one);
  });
});

describe("vision service", () => {
  it("keeps a single statement row and merges partial saves", async () => {
    const { kernel, service } = await setup();
    const seen: string[] = [];
    kernel.events.on("vision.statement.saved", ({ mission }) => { seen.push(mission); });

    await service.save({ mission: "  أن أكون نافعاً  " });
    await service.save({ vision: "بيت هادئ" });
    const rows = await service.statements.list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: STATEMENT_ID, mission: "أن أكون نافعاً", vision: "بيت هادئ", values: [] });
    expect(seen).toEqual(["أن أكون نافعاً", "أن أكون نافعاً"]);
    kernel.close();
  });

  it("does not write when nothing changed", async () => {
    const { kernel, service } = await setup();
    const first = await service.save({ mission: "رسالة" });
    const again = await service.save({ mission: "رسالة " });
    expect(again.updatedAt).toBe(first.updatedAt);
    kernel.close();
  });

  it("adds and removes values", async () => {
    const { kernel, service } = await setup();
    await service.addValue("الصدق");
    await service.addValue("الإتقان", "أن أعمل العمل كأنه آخر عمل");
    expect(await service.addValue("الصدق")).toBeUndefined();
    const values = (await service.get())!.values;
    expect(values.map((v) => v.name)).toEqual(["الصدق", "الإتقان"]);
    await service.removeValue(values[0]!.id);
    expect((await service.get())!.values.map((v) => v.name)).toEqual(["الإتقان"]);
    kernel.close();
  });

  it("exposes the vision and the areas to the assistant", async () => {
    const { kernel, service } = await setup();
    await service.save({ mission: "رسالة" });
    await kernel.areas.save({ id: "faith", description: "قرب من الله" });
    const out = await kernel.runTool<{ mission: string; areas: { id: string; vision: string }[] }>("vision_get", {});
    expect(out.mission).toBe("رسالة");
    expect(out.areas.find((a) => a.id === "faith")?.vision).toBe("قرب من الله");
    kernel.close();
  });
});
