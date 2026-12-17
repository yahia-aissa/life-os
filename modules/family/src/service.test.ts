import { AREA_ENTITY, createKernel, defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { familyModule } from "./manifest";
import { activityLists, createFamilyService, dayInYear, nextOccurrence, occasionReminders, occurrencesBetween, upcomingOccasions } from "./service";

vi.mock("./FamilyPage", () => ({ FamilyPage: () => null, FAMILY_TABS: [{ value: "overview", label: "x" }] }));

/** Stand-in for the tasks module: its public tools and its task entities. */
const tasks = new Map<string, { title: string; done: boolean; dueDate: string | null }>();
const planningStub = defineModule({
  id: "planning-stub", name: "t", version: "0",
  entities: () => [{ type: "task", label: "مهمة", icon: "tasks", get: async (id) => { const t = tasks.get(id); return t ? { type: "task", id, title: t.title, icon: "tasks", path: "/tasks", done: t.done } : undefined; }, search: async () => [] }],
  aiTools: () => [
    { name: "planning_create_task", description: "", mutates: true, input: z.any(), execute: async (i) => { const id = `t${tasks.size + 1}`; const x = i as { title: string; dueDate?: string | null }; tasks.set(id, { title: x.title, done: false, dueDate: x.dueDate ?? null }); return { id }; } },
  ],
});
const make = async () => {
  const kernel = await createKernel({ modules: [familyModule, planningStub], dbName: `fam-${Math.random()}` });
  return { kernel, s: createFamilyService(kernel.context("family")) };
};
const occ = (date: string, yearly = true) => ({ date, yearly });

describe("occasions", () => {
  it("yearly days, the next one, and 29 February in common years", () => {
    expect(nextOccurrence(occ("1990-05-10"), "2026-05-10")).toBe("2026-05-10");
    expect(nextOccurrence(occ("1990-05-10"), "2026-05-11")).toBe("2027-05-10");
    expect(nextOccurrence(occ("2030-01-01"), "2026-12-17")).toBe("2030-01-01"); // not before it starts
    expect(nextOccurrence(occ("2026-12-01", false), "2026-12-17")).toBeNull();
    expect(dayInYear({ date: "2000-02-29" }, 2027)).toBe("2027-02-28");
    expect(dayInYear({ date: "2000-02-29" }, 2028)).toBe("2028-02-29");
    expect(occurrencesBetween(occ("1990-12-31"), "2026-12-01", "2028-01-15")).toEqual(["2026-12-31", "2027-12-31"]);
    const list = [
      { id: "a", title: "ميلاد أمي", kind: "birthday", date: "1960-12-20", yearly: true, personIds: [], remindDays: 3, note: "" },
      { id: "b", title: "عرس", kind: "social", date: "2027-03-01", yearly: false, personIds: [], remindDays: null, note: "" },
      { id: "c", title: "ذكرى", kind: "anniversary", date: "2015-12-17", yearly: true, personIds: [], remindDays: 0, note: "" },
    ] as never[];
    expect(upcomingOccasions(list, "2026-12-17", 30).map((x) => [x.o.title, x.inDays, x.years])).toEqual([["ذكرى", 0, 11], ["ميلاد أمي", 3, 66]]);
    expect(occasionReminders(list, "2026-12-17").map((r) => [r.occasion.title, r.before])).toEqual([["ميلاد أمي", 3], ["ذكرى", 0]]);
    expect(occasionReminders(list, "2026-12-18")).toEqual([]);
  });
});

describe("family service (ADR-0020)", () => {
  it("directory: people in custom groups; removing a group keeps its people", async () => {
    const { s } = await make();
    const fam = await s.saveGroup({ name: "العائلة" });
    const fr = await s.saveGroup({ name: "الأصدقاء" });
    await expect(s.saveGroup({ name: "العائلة" })).rejects.toThrow();
    await expect(s.savePerson({ name: " " })).rejects.toThrow();
    await expect(s.savePerson({ name: "x", email: "not-an-email" })).rejects.toThrow();
    const p = await s.savePerson({ name: "سارة", relation: "أخت", groupIds: [fam.id, fr.id, "unknown"], phone: "0550 00 00 00" });
    expect(p.groupIds).toEqual([fam.id, fr.id]);
    await s.removeGroup(fr.id);
    expect((await s.people.get(p.id))!.groupIds).toEqual([fam.id]);
    expect(await s.listPeople()).toHaveLength(1);
  });

  it("occasions: a birthday title from the person, yearly by default, reminder validated; shows in the calendar agenda and reminders", async () => {
    const { s, kernel } = await make();
    const p = await s.savePerson({ name: "أمي" });
    const o = await s.saveOccasion({ title: "", kind: "birthday", date: "1960-12-20", personIds: [p.id], remindDays: 3 });
    expect(o).toMatchObject({ title: "ميلاد أمي", yearly: true });
    await expect(s.saveOccasion({ title: "x", kind: "social", date: "2026-02-30" })).rejects.toThrow();
    await expect(s.saveOccasion({ title: "x", kind: "social", date: "2026-02-03", remindDays: 90 })).rejects.toThrow();
    const agenda = await kernel.agenda("2026-12-15", "2026-12-25");
    expect(agenda.find((a) => a.key.startsWith("occasion:"))).toMatchObject({ date: "2026-12-20", title: "ميلاد أمي (66)" });
    const rem = await kernel.reminders("2026-12-17");
    expect(rem.find((r) => r.moduleId === "family")).toMatchObject({ group: "occasions", at: 540 });
  });

  it("activities: an idea without a date, planned with one; done is published; agenda shows planned ones with their time", async () => {
    const { s, kernel } = await make();
    const done: string[] = [];
    kernel.events.on("family.activity.completed", (e) => { done.push(e.title); });
    const idea = await s.saveActivity({ title: "نزهة الغابة", kind: "outing", status: "planned" });
    expect(idea.status).toBe("idea");
    const visit = await s.saveActivity({ title: "زيارة الجدة", kind: "visit", date: "2026-12-19", start: 17 * 60, end: 19 * 60 });
    expect(visit.status).toBe("planned");
    await expect(s.saveActivity({ title: "x", kind: "visit", date: "2026-12-19", start: 600, end: 500 })).rejects.toThrow();
    await expect(s.setActivityStatus(idea.id, "planned")).rejects.toThrow();
    let l = activityLists(await s.listActivities(), "2026-12-17");
    expect([l.upcoming.length, l.ideas.length]).toEqual([1, 1]);
    const a = (await kernel.agenda("2026-12-19", "2026-12-19")).find((x) => x.key === `family-activity:${visit.id}`);
    expect(a).toMatchObject({ start: 1020, end: 1140, done: false });
    await s.setActivityStatus(visit.id, "done");
    expect(done).toEqual(["زيارة الجدة"]);
    l = activityLists(await s.listActivities(), "2026-12-17");
    expect(l.past).toHaveLength(1);
  });

  it("responsibilities are tasks in the tasks module, linked to the family area (and a person); read back from the area", async () => {
    const { s, kernel } = await make();
    const p = await s.savePerson({ name: "أبي" });
    const t = await s.addResponsibility({ title: "موعد طبيب الوالد", dueDate: "2026-12-22", personId: p.id });
    expect(tasks.get(t.id)).toMatchObject({ title: "موعد طبيب الوالد", dueDate: "2026-12-22" });
    const toArea = await kernel.links.from({ type: "task", id: t.id }, "area");
    expect(toArea.map((l) => [l.targetType, l.targetId])).toEqual([[AREA_ENTITY, "family"]]);
    expect((await kernel.links.to({ type: "person", id: p.id }, "about")).map((l) => l.sourceId)).toEqual([t.id]);
    const items = await s.areaItems();
    expect(items.filter((i) => i.type === "task").map((i) => i.title)).toEqual(["موعد طبيب الوالد"]);
    await s.saveSettings({ areaId: null });
    await expect(s.addResponsibility({ title: "x" })).rejects.toThrow();
  });

  it("privacy: search and the assistant never get phone, email or notes; removing a person keeps the rest; backup", async () => {
    const { s, kernel } = await make();
    const p = await s.savePerson({ name: "خالد", relation: "صديق", phone: "0661234567", email: "k@example.com", note: "سرّي" });
    await s.saveActivity({ title: "لقاء خالد", kind: "meeting", date: "2026-12-20", personIds: [p.id] });
    await s.saveOccasion({ title: "ميلاد خالد", kind: "birthday", date: "1995-12-25", personIds: [p.id] });
    const found = JSON.stringify(await kernel.entities.search("خالد", 10));
    const tool = JSON.stringify(await kernel.runTool("family_overview", {}));
    for (const secret of ["0661234567", "k@example.com", "سرّي"]) { expect(found).not.toContain(secret); expect(tool).not.toContain(secret); }
    expect(await s.getSettings()).toMatchObject({ areaId: "family" });
    const fresh = await make();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect((await fresh.s.listPeople())[0]).toMatchObject({ name: "خالد", phone: "0661234567" });
    await s.removePerson(p.id);
    expect((await s.listActivities())[0]!.personIds).toEqual([]);
    expect((await s.listOccasions())[0]!.personIds).toEqual([]);
  });
});
