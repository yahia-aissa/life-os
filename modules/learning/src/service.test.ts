import { createKernel } from "@life-os/kernel";
import { describe, expect, it } from "vitest";
import { learningModule } from "./manifest";
import { booksFinishedIn, createLearningService, minutesIn, readingPace } from "./service";

describe("learning service", () => {
  it("tracks reading sessions, progress and finishing a book", async () => {
    const kernel = await createKernel({ modules: [learningModule], dbName: `learn-${Math.random()}` });
    const s = createLearningService(kernel.context("learning"));
    const finished: string[] = [];
    kernel.events.on("learning.resource.finished", ({ title }) => { finished.push(title); });

    const book = await s.addResource({ kind: "book", title: "العادات الذرية", total: 320 });
    expect(book.status).toBe("want");
    const b1 = await s.logResourceSession(book, 30, 40, "2026-12-08");
    expect(b1).toMatchObject({ progress: 40, status: "active" });
    const b2 = await s.logResourceSession(b1, 20, 30, "2026-12-09"); // going backwards never reduces progress
    expect(b2.progress).toBe(40);
    const b3 = await s.logResourceSession(b2, 300, 999, "2026-12-10");
    expect(b3).toMatchObject({ progress: 320, status: "done" });
    expect(finished).toEqual(["العادات الذرية"]);

    const sessions = await s.sessions.list();
    expect(sessions.map((x) => x.units)).toEqual([40, 0, 280]);
    expect(minutesIn(sessions, "2026-12-09", "2026-12-10")).toBe(320);
    expect(booksFinishedIn(await s.resources.list(), new Date().toISOString().slice(0, 4))).toHaveLength(1);
    kernel.close();
  });

  it("computes the reading pace for the yearly target", () => {
    expect(readingPace(9, 24, "2026-12-10")).toMatchObject({ remaining: 15, weeksLeft: 3, perWeek: 5 });
    expect(readingPace(24, 24, "2026-06-01")).toBeNull();
  });
});

/* ======================= personal library (ADR-0016) ======================= */
import { defineModule, exportBackup, importBackup } from "@life-os/kernel";
import { vi } from "vitest";
import { z } from "zod";
import { filterBooks, libraryStats, normalizeResource } from "./service";

vi.mock("./LearningPage", () => ({ LearningPage: () => null }));

const habitLog: { habitId: string; date: string; value?: number; status?: string }[] = [];
let habitMeasure = "quantity";
const stubs = [
  defineModule({ id: "habits", name: "h", version: "1", aiTools: () => [
    { name: "habits_overview", description: "", mutates: false, input: z.any(), execute: async () => [{ id: "read", measure: habitMeasure, unit: "صفحات" }] },
    { name: "habits_log", description: "", mutates: true, input: z.any(), execute: async (i) => { const x = i as (typeof habitLog)[number]; const k = habitLog.findIndex((l) => l.habitId === x.habitId && l.date === x.date); if (k >= 0) habitLog[k] = x; else habitLog.push(x); return x; } },
  ] }),
  defineModule({ id: "calendar", name: "c", version: "1", aiTools: (ctx) => [
    // like the real calendar: the entry is saved, then calendar.time.tracked is published, then the tool returns
    { name: "calendar_log_time", description: "", mutates: true, input: z.any(), execute: async (i) => { const x = i as { start: string; end: string; refType: string; refId: string }; const id = `e-${Math.random()}`; const [h1, m1] = x.start.split(":").map(Number); const [h2, m2] = x.end.split(":").map(Number); await ctx.events.emit("calendar.time.tracked", { entryId: id, minutes: h2! * 60 + m2! - (h1! * 60 + m1!), ref: { type: x.refType, id: x.refId } }); return { id }; } },
  ] }),
];
const lib = async () => {
  const kernel = await createKernel({ modules: [learningModule, ...stubs], dbName: `lib-${Math.random()}` });
  return { kernel, s: createLearningService(kernel.context("learning")) };
};

describe("personal library", () => {
  it("older rows read with empty library fields; validation", async () => {
    expect(normalizeResource({ id: "x", kind: "book", title: "t", author: "", total: 10, progress: 0, status: "want", startedAt: null, finishedAt: null, rating: null, createdAt: "", updatedAt: "", deletedAt: null })).toMatchObject({ cover: null, category: "", language: "", summary: "", benefits: [] });
    const { s } = await lib();
    await expect(s.saveBook({ title: " ", total: 10 })).rejects.toThrow();
    await expect(s.saveBook({ title: "x", total: 10, cover: "https://example.com/a.png" })).rejects.toThrow(/الغلاف/);
    await expect(s.saveBook({ title: "x", total: 10, startedOn: "2026-12-10", finishedOn: "2026-12-01" })).rejects.toThrow();
    const b = await s.saveBook({ title: "مقدمة ابن خلدون", author: "ابن خلدون", total: 600, category: "تاريخ", language: "العربية", status: "active", startedOn: "2026-12-01", benefits: ["العصبية", " ", "العمران"] });
    expect(b).toMatchObject({ kind: "book", status: "active", benefits: ["العصبية", "العمران"] });
    expect(b.startedAt && new Date(b.startedAt).getDate()).toBe(1);
  });

  it("reading sessions: progress, finishing, the habit gets the day's pages in its one record", async () => {
    const { s } = await lib();
    await s.saveSettings({ habitId: "read" });
    const b = await s.saveBook({ title: "كتاب", total: 100, status: "want" });
    let r = await s.logReading(b.id, { toPage: 30, date: "2026-12-16", minutes: 20 });
    expect(r.book).toMatchObject({ progress: 30, status: "active" });
    r = await s.logReading(b.id, { toPage: 45, date: "2026-12-16" });
    expect(habitLog.filter((l) => l.habitId === "read" && l.date === "2026-12-16")).toEqual([{ habitId: "read", date: "2026-12-16", value: 45 }]);
    r = await s.logReading(b.id, { toPage: 100, date: "2026-12-17" });
    expect(r.book.status).toBe("done");
    habitMeasure = "binary";
    await s.logReading((await s.saveBook({ title: "ب", total: 10 })).id, { toPage: 5, date: "2026-12-18" });
    expect(habitLog.find((l) => l.date === "2026-12-18")).toMatchObject({ status: "done" });
    habitMeasure = "quantity";
  });

  it("time goes to the calendar once: the session points to the entry; the timer's entry is not counted twice", async () => {
    const { s, kernel } = await lib();
    const b = await s.saveBook({ title: "زمن", total: 300, status: "active" });
    await s.logReading(b.id, { toPage: 20, date: "2026-12-16", minutes: 30, time: { start: "20:00" } });
    let sessions = await s.sessions.list();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]).toMatchObject({ minutes: 30, units: 20, entryId: expect.stringMatching(/^e-/) });
    // a timer stopped on the book: one session per entry, however often the event arrives
    await kernel.events.emit("calendar.time.tracked", { entryId: "t1", minutes: 25, ref: { type: "resource", id: b.id } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "t1", minutes: 25, ref: { type: "resource", id: b.id } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "t2", minutes: 25, ref: { type: "task", id: "x" } });
    sessions = await s.sessions.list();
    expect(sessions.map((x) => x.entryId).sort()).toEqual([sessions[0]!.entryId, "t1"].sort());
  });

  it("filters, overview numbers, backup", async () => {
    const { s, kernel } = await lib();
    await s.saveBook({ title: "أ", total: 100, category: "فكر", language: "العربية", status: "active" });
    await s.saveBook({ title: "ب", total: 100, category: "تاريخ", language: "الفرنسية", status: "want" });
    const c = await s.saveBook({ title: "ج", author: "مالك بن نبي", total: 100, category: "فكر", language: "العربية", status: "done", finishedOn: "2026-12-05" });
    await s.addHighlight(c.id, "اقتباس", 12);
    const books = await s.listBooks();
    expect(filterBooks(books, { q: "", status: "", category: "فكر", language: "" }).map((b) => b.title).sort()).toEqual(["أ", "ج"]);
    expect(filterBooks(books, { q: "مالك", status: "", category: "", language: "" }).map((b) => b.title)).toEqual(["ج"]);
    expect(filterBooks(books, { q: "", status: "want", category: "", language: "الفرنسية" })).toHaveLength(1);
    await s.logReading(books.find((b) => b.title === "أ")!.id, { toPage: 40, date: "2026-12-16", minutes: 15 });
    const st = libraryStats(await s.listBooks(), await s.sessions.list(), 12, "2026-12-17");
    expect(st).toMatchObject({ reading: 1, want: 1, done: 1, finishedThisYear: 1, pagesMonth: 40, minutesWeek: 15, sessionsWeek: 1 });
    const fresh = await lib();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect((await fresh.s.listBooks()).find((b) => b.title === "ج")).toMatchObject({ author: "مالك بن نبي", category: "فكر" });
    expect(await fresh.s.highlights.list()).toHaveLength(1);
  });
});
