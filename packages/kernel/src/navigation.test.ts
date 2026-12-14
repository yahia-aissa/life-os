import { describe, expect, it } from "vitest";
import { createKernel, defineModule, exportBackup, findActive, groupNav, importBackup, normalizeNav, PAGE_ENTITY } from "./index";

let n = 0;
const fresh = () => `nav-db-${++n}-${Date.now()}`;

const visionLike = defineModule({
  id: "vision",
  name: "الرؤية",
  version: "0",
  nav: [{
    label: "رؤيتي", icon: "compass", path: "/vision", order: 1, group: "strategy",
    children: [
      { id: "home", label: "النظرة العامة", path: "/vision" },
      { id: "values", label: "القيم", path: "/vision?tab=values" },
    ],
  }],
});
const tasksLike = defineModule({ id: "tasks", name: "المهام", version: "0", nav: [{ label: "المهام", icon: "tasks", path: "/tasks", order: 2, group: "execution", keywords: ["todo"] }] });
const quranLike = defineModule({ id: "quran", name: "القرآن", version: "0", nav: [{ label: "القرآن الكريم", icon: "book", path: "/quran", order: 1 }] });
const goalsLike = defineModule({
  id: "goals",
  name: "الأهداف",
  version: "0",
  nav: [
    { label: "الأهداف", icon: "goals", path: "/goals", order: 3, group: "strategy" },
    { label: "المشاريع", icon: "layers", path: "/projects", order: 1, group: "execution", match: ["/old-projects"] },
  ],
});

describe("navigation registry", () => {
  const entries = normalizeNav([
    ...visionLike.nav!.map((x) => ({ ...x, moduleId: "vision" })),
    ...tasksLike.nav!.map((x) => ({ ...x, moduleId: "tasks" })),
    ...quranLike.nav!.map((x) => ({ ...x, moduleId: "quran" })),
    ...goalsLike.nav!.map((x) => ({ ...x, moduleId: "goals" })),
  ]);

  it("groups pages in the reference order; a module without a group is a specialized one", () => {
    expect(groupNav(entries).map((g) => [g.id, g.entries.map((e) => e.id)])).toEqual([
      ["strategy", ["vision", "goals"]],
      ["execution", ["projects", "tasks"]],
      ["spaces", ["quran"]],
    ]);
  });

  it("a page with sidebar: false is left out of the sidebar but stays a page (search, pins)", () => {
    const hidden = normalizeNav([{ label: "القرآن", icon: "book", path: "/quran", order: 1, moduleId: "quran", sidebar: false }, ...entries]);
    expect(groupNav(hidden).flatMap((g) => g.entries.map((e) => e.path)).filter((p) => p === "/quran")).toHaveLength(1); // only quranLike
    expect(hidden.find((e) => e.path === "/quran" && !e.sidebar)).toBeTruthy();
  });

  it("finds the active page and section, including old routes", () => {
    expect(findActive(entries, "/vision?tab=values").child?.id).toBe("values");
    expect(findActive(entries, "/vision").child?.id).toBe("home");
    // an unknown tab is still the page, not its first section
    expect(findActive(entries, "/vision?tab=board")).toMatchObject({ entry: { id: "vision" }, child: undefined });
    expect(findActive(entries, "/projects?id=1").entry?.id).toBe("projects");
    expect(findActive(entries, "/old-projects/x").entry?.id).toBe("projects");
    expect(findActive(entries, "/nowhere").entry).toBeUndefined();
  });
});

describe("kernel: pages, commands and pins", () => {
  it("pages are searchable entities alongside module data", async () => {
    const kernel = await createKernel({ modules: [visionLike, tasksLike, goalsLike], dbName: fresh() });
    const found = await kernel.entities.search("القيم");
    expect(found[0]).toMatchObject({ type: PAGE_ENTITY, id: "vision/values", path: "/vision?tab=values", subtitle: "رؤيتي" });
    expect((await kernel.entities.search("todo")).map((x) => x.id)).toContain("tasks");
    expect(await kernel.entities.resolve({ type: PAGE_ENTITY, id: "projects" })).toMatchObject({ title: "المشاريع" });
    expect(kernel.nav.map((x) => x.id)).toEqual(["vision", "goals", "projects", "tasks"]);
  });

  it("collects module commands", async () => {
    const mod = defineModule({ id: "quick", name: "x", version: "0", commands: () => [{ id: "new", label: "جديد", icon: "plus", run: async ({ text }) => `/x?t=${text}` }] });
    const kernel = await createKernel({ modules: [mod], dbName: fresh() });
    const [cmd] = kernel.commands();
    expect(cmd).toMatchObject({ id: "new", moduleId: "quick" });
    expect(await cmd!.run({ text: "أ" })).toBe("/x?t=أ");
  });

  it("pins references: no duplicates, ordered, removable, restorable, in backups", async () => {
    const kernel = await createKernel({ modules: [visionLike], dbName: fresh() });
    const a = await kernel.pins.pin({ type: "area", id: "faith" });
    await kernel.pins.pin({ type: "area", id: "faith" });
    const b = await kernel.pins.pin({ type: PAGE_ENTITY, id: "vision" });
    const c = await kernel.pins.pin({ type: "goal", id: "gone" });
    expect((await kernel.pins.list()).map((p) => p.id)).toEqual([a.id, b.id, c.id]);
    await kernel.pins.reorder([c.id, a.id, b.id]);
    expect((await kernel.pins.list()).map((p) => p.refId)).toEqual(["gone", "faith", "vision"]);
    await kernel.pins.unpin({ type: "area", id: "faith" });
    expect(await kernel.pins.isPinned({ type: "area", id: "faith" })).toBe(false);
    const again = await kernel.pins.pin({ type: "area", id: "faith" });
    expect(again.id).toBe(a.id); // same row comes back: nothing duplicated by sync
    expect(await kernel.pins.table.count()).toBe(3);

    const backup = await exportBackup(kernel.db);
    const other = await createKernel({ modules: [visionLike], dbName: fresh() });
    await importBackup(other.db, backup, "replace");
    expect((await other.pins.list()).map((p) => p.refId)).toEqual(["gone", "vision", "faith"]);
  });
});
