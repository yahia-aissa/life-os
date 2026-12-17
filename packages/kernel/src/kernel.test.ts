import { describe, expect, it, vi } from "vitest";
import {
  createEventBus,
  createKernel,
  defineModule,
  matchesSearch,
  normalizeArabic,
  resolveModules,
  uuidv7,
  type BaseEntity,
} from "./index";

let dbCounter = 0;
const freshDb = () => `test-db-${++dbCounter}-${Date.now()}`;

interface Note extends BaseEntity {
  title: string;
}

const notesModule = defineModule({
  id: "notes",
  name: "الملاحظات",
  version: "0.1.0",
  storage: { tables: { notes: "id, updatedAt" } },
  routes: [{ path: "/notes", component: () => null }],
  nav: [{ label: "الملاحظات", icon: "notebook", path: "/notes", order: 20 }],
});

describe("resolveModules", () => {
  it("rejects duplicate ids", () => {
    expect(() => resolveModules([notesModule, notesModule])).toThrow(/Duplicate/);
  });

  it("rejects missing dependencies", () => {
    const m = defineModule({ id: "reviews", name: "x", version: "1", dependsOn: ["ghost"] });
    expect(() => resolveModules([m])).toThrow(/missing module "ghost"/);
  });

  it("orders modules by dependency", () => {
    const a = defineModule({ id: "aaa", name: "a", version: "1", dependsOn: ["bbb"] });
    const b = defineModule({ id: "bbb", name: "b", version: "1" });
    expect(resolveModules([a, b]).map((m) => m.id)).toEqual(["bbb", "aaa"]);
  });

  it("detects circular dependencies", () => {
    const a = defineModule({ id: "aaa", name: "a", version: "1", dependsOn: ["bbb"] });
    const b = defineModule({ id: "bbb", name: "b", version: "1", dependsOn: ["aaa"] });
    expect(() => resolveModules([a, b])).toThrow(/Circular/);
  });

  it("rejects duplicate routes across modules", () => {
    const other = defineModule({
      id: "other",
      name: "o",
      version: "1",
      routes: [{ path: "/notes", component: () => null }],
    });
    expect(() => resolveModules([notesModule, other])).toThrow(/registered twice/);
  });
});

describe("kernel", () => {
  it("creates module tables and scoped repositories with soft delete", async () => {
    const kernel = await createKernel({ modules: [notesModule], dbName: freshDb() });
    const repo = kernel.context("notes").repository<Note>("notes", "note");

    const note = await repo.create({ title: "فكرة" });
    expect(note.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await repo.list()).toHaveLength(1);

    await repo.update(note.id, { title: "فكرة جديدة" });
    expect((await repo.get(note.id))?.title).toBe("فكرة جديدة");

    await repo.remove(note.id);
    expect(await repo.list()).toHaveLength(0);
    expect((await repo.get(note.id))?.deletedAt).not.toBeNull();

    const log = await kernel.activity().toArray();
    expect(log.map((e) => e.kind)).toEqual(["created", "updated", "deleted"]);
    kernel.close();
  });

  it("forbids access to undeclared tables", async () => {
    const kernel = await createKernel({ modules: [notesModule], dbName: freshDb() });
    expect(() => kernel.context("notes").table("secrets")).toThrow(/cannot access/);
    kernel.close();
  });

  it("wires declarative subscriptions between modules", async () => {
    const seen: string[] = [];
    const listener = defineModule({
      id: "listener",
      name: "l",
      version: "1",
      subscriptions: () => ({
        "entity.created": ({ entityType }) => {
          seen.push(entityType);
        },
      }),
    });
    const kernel = await createKernel({ modules: [notesModule, listener], dbName: freshDb() });
    await kernel.context("notes").repository<Note>("notes", "note").create({ title: "x" });
    expect(seen).toEqual(["note"]);
    kernel.close();
  });

  it("links entities across modules and finds backlinks", async () => {
    const kernel = await createKernel({ modules: [notesModule], dbName: freshDb() });
    const note = { type: "note", id: "n1" };
    const book = { type: "book", id: "b1" };
    await kernel.links.link(note, book, "about");
    await kernel.links.link(note, book, "about"); // idempotent
    expect(await kernel.links.from(note)).toHaveLength(1);
    expect((await kernel.links.to(book, "about"))[0]?.sourceId).toBe("n1");
    kernel.close();
  });

  it("upgrades the schema when a module is added, keeping existing data", async () => {
    const name = freshDb();
    const k1 = await createKernel({ modules: [notesModule], dbName: name });
    await k1.context("notes").repository<Note>("notes", "note").create({ title: "باقية" });
    k1.close();

    const habits = defineModule({
      id: "habits",
      name: "العادات",
      version: "1",
      storage: { tables: { habits: "id" } },
    });
    const k2 = await createKernel({ modules: [notesModule, habits], dbName: name });
    expect(await k2.context("notes").repository<Note>("notes", "note").list()).toHaveLength(1);
    expect(await k2.context("habits").table("habits").count()).toBe(0);
    k2.close();
  });
});

describe("agenda source (ADR-0022)", () => {
  it("each agenda item carries the module it comes from", async () => {
    const a = defineModule({ id: "aa", name: "a", version: "1", agenda: () => ({ items: async (from) => [{ key: "x", date: from, title: "x", icon: "i", path: "/" }] }) });
    const k = await createKernel({ modules: [a], dbName: `ag-${Math.random()}` });
    expect((await k.agenda("2026-12-17", "2026-12-17"))[0]).toMatchObject({ key: "x", moduleId: "aa" });
  });
});

describe("event bus", () => {
  it("isolates failing handlers", async () => {
    const onError = vi.fn();
    const bus = createEventBus(onError);
    const ok = vi.fn();
    bus.on("entity.created", () => {
      throw new Error("boom");
    });
    bus.on("entity.created", ok);
    await bus.emit("entity.created", { entityType: "x", id: "1" });
    expect(ok).toHaveBeenCalledOnce();
    expect(onError).toHaveBeenCalledOnce();
  });
});

describe("utilities", () => {
  it("generates time-ordered uuid v7", () => {
    const a = uuidv7(1_000);
    const b = uuidv7(2_000);
    expect(a < b).toBe(true);
    expect(a[14]).toBe("7");
  });

  it("normalizes Arabic for search", () => {
    expect(normalizeArabic("إِسْلَامٌ")).toBe("اسلام");
    expect(normalizeArabic("مدرسة")).toBe(normalizeArabic("مدرسه"));
    expect(matchesSearch("قراءة كتاب الأسبوع", "قراءه")).toBe(true);
    expect(matchesSearch("مشى", "مشي")).toBe(true);
    expect(normalizeArabic("رمضان ١٤٤٨")).toBe("رمضان 1448");
  });
});

import { addDays, dayRange, startOfWeek, weekdayOf, weekDays, formatTime } from "./dates";

describe("dates", () => {
  it("does day arithmetic across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(dayRange("2026-12-30", "2027-01-02")).toHaveLength(4);
  });

  it("starts weeks on Saturday", () => {
    expect(weekdayOf("2026-12-09")).toBe(3); // Wednesday
    expect(startOfWeek("2026-12-09")).toBe("2026-12-05"); // Saturday
    expect(startOfWeek("2026-12-05")).toBe("2026-12-05");
    expect(startOfWeek("2026-12-11")).toBe("2026-12-05"); // Friday ends the week
    expect(weekDays("2026-12-09")[6]).toBe("2026-12-11");
  });

  it("formats times", () => {
    expect(formatTime(510)).toBe("8:30");
    expect(formatTime(1440 + 5)).toBe("0:05");
  });
});

describe("entity registry", () => {
  it("resolves and searches entities across modules", async () => {
    const make = (id: string, type: string, titles: string[]) =>
      defineModule({
        id, name: id, version: "1",
        entities: () => [{
          type, label: type, icon: "x",
          get: async (eid) => (titles.includes(eid) ? { type, id: eid, title: eid, icon: "x", path: `/${id}` } : undefined),
          search: async (q) => titles.filter((t) => matchesSearch(t, q)).map((t) => ({ type, id: t, title: t, icon: "x", path: `/${id}` })),
        }],
      });
    const failing = defineModule({ id: "broken", name: "b", version: "1", entities: () => [{ type: "b", label: "b", icon: "x", get: async () => undefined, search: async () => { throw new Error("x"); } }] });
    const kernel = await createKernel({ modules: [make("aa", "note", ["قراءة كتاب", "خطة"]), make("bb", "task", ["قراءه الفصل"]), failing], dbName: freshDb() });
    expect((await kernel.entities.resolve({ type: "task", id: "قراءه الفصل" }))?.path).toBe("/bb");
    expect((await kernel.entities.search("قراءة")).map((e) => e.type)).toEqual(["note", "task"]);
    kernel.close();
  });
});

describe("agenda", () => {
  it("merges and sorts items from all modules", async () => {
    const m = (id: string, items: { date: string; start?: number; title: string }[]) =>
      defineModule({ id, name: id, version: "1", agenda: () => ({ items: async (from, to) => items.filter((i) => i.date >= from && i.date <= to).map((i) => ({ ...i, key: i.title, icon: "x", path: "/" })) }) });
    const kernel = await createKernel({ modules: [m("aaa", [{ date: "2026-12-10", start: 600, title: "ب" }, { date: "2026-12-12", title: "خارج" }]), m("bbb", [{ date: "2026-12-10", title: "أ" }])], dbName: freshDb() });
    expect((await kernel.agenda("2026-12-10", "2026-12-11")).map((i) => i.title)).toEqual(["أ", "ب"]);
    kernel.close();
  });
});

describe("runTool", () => {
  it("validates input and runs another module's tool", async () => {
    const { z } = await import("zod");
    const m = defineModule({
      id: "tooly", name: "t", version: "1",
      aiTools: () => [{ name: "double", description: "", mutates: false, input: z.object({ n: z.number() }), execute: async (i) => (i as { n: number }).n * 2 }],
    });
    const kernel = await createKernel({ modules: [m], dbName: freshDb() });
    expect(await kernel.runTool("double", { n: 21 })).toBe(42);
    await expect(kernel.runTool("double", { n: "x" })).rejects.toThrow();
    await expect(kernel.runTool("missing", {})).rejects.toThrow(/not available/);
    kernel.close();
  });
});

describe("metrics", () => {
  it("aggregates reports and survives a failing provider", async () => {
    const ok = defineModule({ id: "okm", name: "o", version: "1", metrics: () => ({ report: async () => ({ metrics: [{ id: "x", label: "x", icon: "x", value: 3, format: "count" }], highlights: ["فوز"] }) }) });
    const bad = defineModule({ id: "badm", name: "b", version: "1", metrics: () => ({ report: async () => { throw new Error("boom"); } }) });
    const kernel = await createKernel({ modules: [ok, bad], dbName: freshDb() });
    const r = await kernel.metrics("2026-12-01", "2026-12-07");
    expect(r.metrics.map((m) => [m.moduleId, m.value])).toEqual([["okm", 3]]);
    expect(r.highlights).toEqual(["فوز"]);
    kernel.close();
  });
});

describe("metricsMany", () => {
  it("loads once and computes every range", async () => {
    const { metricsProvider } = await import("./module");
    let loads = 0;
    const m = defineModule({
      id: "batch", name: "b", version: "1",
      metrics: () => metricsProvider(async () => { loads++; return [1, 2, 3]; }, (d, from) => ({ metrics: [{ id: "n", label: "n", icon: "x", value: d.length + Number(from.slice(-1)), format: "count" }] })),
    });
    const kernel = await createKernel({ modules: [m], dbName: freshDb() });
    const r = await kernel.metricsMany([{ from: "2026-12-01", to: "x" }, { from: "2026-12-02", to: "x" }]);
    expect(r.map((x) => x.metrics[0]!.value)).toEqual([4, 5]);
    expect(loads).toBe(1);
    kernel.close();
  });
});
