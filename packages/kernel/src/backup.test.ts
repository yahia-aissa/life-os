import { describe, expect, it } from "vitest";
import { exportBackup, importBackup, parseBackup } from "./backup";
import { createKernel, defineModule, type BaseEntity } from "./index";

interface Item extends BaseEntity {
  title: string;
}

const mod = defineModule({ id: "items", name: "x", version: "1", storage: { tables: { items: "id" } } });
const boot = () => createKernel({ modules: [mod], dbName: `backup-${Math.random()}` });

describe("backup", () => {
  it("round-trips all tables into a fresh install", async () => {
    const a = await boot();
    const repo = a.context("items").repository<Item>("items", "item");
    await repo.create({ title: "أ" });
    await repo.create({ title: "ب" });
    await a.links.link({ type: "item", id: "1" }, { type: "item", id: "2" }, "rel");

    const backup = parseBackup(JSON.parse(JSON.stringify(await exportBackup(a.db))));
    expect(backup.tables["items_items"]).toHaveLength(2);

    const b = await boot();
    const result = await importBackup(b.db, backup);
    expect(result.written["items_items"]).toBe(2);
    expect(await b.context("items").repository<Item>("items", "item").list()).toHaveLength(2);
    expect(await b.links.from({ type: "item", id: "1" })).toHaveLength(1);
    a.close();
    b.close();
  });

  it("merge keeps the newer version of each row", async () => {
    const k = await boot();
    const repo = k.context("items").repository<Item>("items", "item");
    const item = await repo.create({ title: "قديم" });
    const old = await exportBackup(k.db);
    await new Promise((r) => setTimeout(r, 5));
    await repo.update(item.id, { title: "جديد" });

    const result = await importBackup(k.db, old, "merge");
    expect(result.written["items_items"]).toBe(0);
    expect((await repo.get(item.id))?.title).toBe("جديد");

    await importBackup(k.db, old, "replace");
    expect((await repo.get(item.id))?.title).toBe("قديم");
    k.close();
  });

  it("skips unknown tables and rejects invalid files", async () => {
    const k = await boot();
    const result = await importBackup(k.db, {
      format: "life-os-backup",
      version: 1,
      exportedAt: "",
      tables: { ghost_rows: [{ id: "1" }] },
    });
    expect(result.skippedTables).toEqual(["ghost_rows"]);
    expect(() => parseBackup({ hello: 1 })).toThrow(/ليس نسخة/);
    expect(() => parseBackup({ format: "life-os-backup", version: 99, tables: {} })).toThrow(/أحدث/);
    k.close();
  });
});
