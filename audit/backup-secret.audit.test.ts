/** AUD-01 (fixed): a backup file never carries the assistant API key typed on a device; importing keeps the device's key. */
import { createKernel, exportBackup, importBackup } from "../packages/kernel/src";
import { expect, it } from "vitest";
import { assistantModule } from "../modules/assistant/src";

it("backup and the device-typed key", async () => {
  const kernel = await createKernel({ modules: [assistantModule], dbName: `bs-${Math.random()}` });
  const t = kernel.db.table("assistant_settings");
  await t.put({ id: "settings", apiKey: "sk-ant-FAKE-AUDIT-KEY", monthlyCap: 7, createdAt: "", updatedAt: "2026-01-01", deletedAt: null });
  const opts = { secrets: kernel.secretFields };
  const file = await exportBackup(kernel.db, opts);
  const json = JSON.stringify(file);
  expect(json.includes("sk-ant-FAKE-AUDIT-KEY")).toBe(false);
  expect(file.tables.assistant_settings![0]).toMatchObject({ monthlyCap: 7 });
  // a newer row from the file keeps the key already here, in both modes
  file.tables.assistant_settings![0]!.updatedAt = "2026-02-01";
  file.tables.assistant_settings![0]!.monthlyCap = 9;
  await importBackup(kernel.db, file, "merge", opts);
  expect(await t.get("settings")).toMatchObject({ apiKey: "sk-ant-FAKE-AUDIT-KEY", monthlyCap: 9 });
  await importBackup(kernel.db, file, "replace", opts);
  expect(await t.get("settings")).toMatchObject({ apiKey: "sk-ant-FAKE-AUDIT-KEY", monthlyCap: 9 });
  // a file made by an old version that still has a key: it is not taken
  file.tables.assistant_settings![0]!.apiKey = "sk-ant-FROM-FILE";
  await importBackup(kernel.db, file, "replace", opts);
  expect((await t.get("settings")).apiKey).toBe("sk-ant-FAKE-AUDIT-KEY");
});
