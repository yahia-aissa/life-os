/** Phase-A audit: does a backup file carry the assistant API key typed on a device? (isolated DB, fake key) */
import { createKernel, exportBackup } from "../packages/kernel/src";
import { expect, it } from "vitest";
import { assistantModule } from "../modules/assistant/src";

it("backup and the device-typed key", async () => {
  const kernel = await createKernel({ modules: [assistantModule], dbName: `bs-${Math.random()}` });
  await kernel.db.table("assistant_settings").put({ id: "settings", apiKey: "sk-ant-FAKE-AUDIT-KEY", createdAt: "", updatedAt: "", deletedAt: null });
  const json = JSON.stringify(await exportBackup(kernel.db));
  console.log("[BK] backup contains the key:", json.includes("sk-ant-FAKE-AUDIT-KEY"));
  expect(json.includes("sk-ant-FAKE-AUDIT-KEY")).toBe(true); // records today's behaviour
});
