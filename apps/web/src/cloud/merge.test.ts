import { describe, expect, it } from "vitest";
import { defineModule } from "@life-os/kernel";
import { isBackdated, planApply, stamp, syncedTableNames, toCloud, type CloudRow } from "./merge";

const row = (id: string, updatedAt: string, extra: Record<string, unknown> = {}) => ({ id, title: id, updatedAt, deletedAt: null, ...extra });
const cloud = (data: Record<string, unknown>, deleted = false): CloudRow => ({
  tbl: "planning_tasks", id: String(data.id), data, updated_at: stamp(data), deleted, server_updated_at: "2026-12-10T10:00:00Z",
});

describe("cloud merge", () => {
  it("keeps the newest version of each row", () => {
    const remote = [cloud(row("a", "2026-12-10T10:00:00.000Z")), cloud(row("b", "2026-12-10T09:00:00.000Z")), cloud(row("c", "2026-12-10T08:00:00.000Z"))];
    const local = [row("a", "2026-12-10T09:59:00.000Z"), row("b", "2026-12-10T09:30:00.000Z"), undefined];
    const { put, remove } = planApply(remote, local);
    expect(put.map((r) => r.id)).toEqual(["a", "c"]); // a: server newer; b: ours newer; c: new
    expect(remove).toEqual([]);
  });

  it("brings soft deletes as data and removes hard-deleted rows (links)", () => {
    const soft = cloud(row("a", "2026-12-10T10:00:00.000Z", { deletedAt: "2026-12-10T10:00:00.000Z" }), true);
    const link = { id: "l1", relation: "belongs", createdAt: "2026-12-01T00:00:00.000Z" };
    const tomb: CloudRow = { ...cloud(link, true), updated_at: "2026-12-10T10:00:00.000Z" };
    const { put, remove } = planApply([soft, tomb], [row("a", "2026-12-09T00:00:00.000Z"), link]);
    expect(put.map((r) => r.id)).toEqual(["a"]);
    expect(remove).toEqual(["l1"]);
  });

  it("stamps rows of every kind and marks soft-deleted rows when pushing", () => {
    expect(stamp({ updatedAt: "u", createdAt: "c" })).toBe("u");
    expect(stamp({ createdAt: "c" })).toBe("c");
    expect(stamp({ at: "a" })).toBe("a");
    expect(toCloud("t", row("x", "2026-12-10T00:00:00.000Z", { deletedAt: "2026-12-10T00:00:00.000Z" })).deleted).toBe(true);
    expect(toCloud("t", { id: 7 }).updated_at).toBe("1970-01-01T00:00:00.000Z");
  });

  it("treats rows stamped well before now as a restore, not an edit", () => {
    const now = Date.parse("2026-12-10T16:40:00Z");
    expect(isBackdated({ updatedAt: "2026-11-02T08:00:00Z" }, now)).toBe(true); // from a backup
    expect(isBackdated({ updatedAt: "2026-12-10T16:39:58Z" }, now)).toBe(false); // just edited
    expect(isBackdated({ createdAt: "2026-10-01T00:00:00Z" }, now)).toBe(true); // a link
    expect(isBackdated({ title: "no stamp" }, now)).toBe(false);
    expect(isBackdated({ updatedAt: "not a date" }, now)).toBe(false);
  });
});

describe("which tables sync", () => {
  it("skips the assistant key and tables a module keeps on the device", () => {
    const m = defineModule({ id: "vocal", name: "v", version: "1", storage: { tables: { pieces: "id", media: "id" }, deviceOnly: ["media"] } });
    expect(syncedTableNames(["planning_tasks", "assistant_settings", "vocal_pieces", "vocal_media"], [m])).toEqual(["planning_tasks", "vocal_pieces"]);
  });
});
