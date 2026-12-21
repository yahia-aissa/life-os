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

import { normalizeSkill, roadmapProgress, skillsStats } from "./service";

describe("skills (ADR-0017)", () => {
  it("older skills read with a mastery level from their 1–5 level; validation", async () => {
    const old = { id: "k", name: "إنجليزية", level: 4, fromLabel: "B1", toLabel: "B2", nextStep: "", createdAt: "", updatedAt: "", deletedAt: null };
    expect(normalizeSkill(old)).toMatchObject({ current: "advanced", target: null, status: "active", priority: false, category: "", assessments: [], roadmap: [] });
    expect(normalizeSkill({ ...old, level: 1 }).current).toBe("beginner");
    expect(normalizeSkill({ ...old, level: 5 }).current).toBe("expert");
    const { s } = await lib();
    await expect(s.saveSkillFull({ name: " ", current: "beginner" })).rejects.toThrow();
    await expect(s.saveSkillFull({ name: "x", current: "advanced", target: "beginner" })).rejects.toThrow(/المستهدف/);
    const k = await s.saveSkillFull({ name: "البرمجة", category: "تقنية", current: "beginner", target: "advanced", priority: true });
    expect(k).toMatchObject({ current: "beginner", target: "advanced", status: "active", priority: true, level: 1 });
  });

  it("self-assessment history, roadmap and its progress", async () => {
    const { s } = await lib();
    const k = await s.saveSkillFull({ name: "الخطابة", current: "beginner", target: "expert" });
    const a = await s.assess(k.id, "intermediate", "ألقيت كلمة", "2026-12-10");
    expect(a).toMatchObject({ current: "intermediate", level: 3, assessments: [{ date: "2026-12-10", level: "intermediate", note: "ألقيت كلمة" }] });
    let r = await s.saveRoadmap(k.id, [{ title: "الأساسيات", topics: [{ title: "التنفس" }, { title: "الوقفة" }, { title: " " }] }, { title: " ", topics: [] }, { title: "التطبيق", topics: [{ title: "كلمة قصيرة" }] }]);
    expect(r.roadmap.map((st) => st.topics.length)).toEqual([2, 1]);
    expect(roadmapProgress(r)).toMatchObject({ done: 0, total: 3, percent: 0, next: { stage: "الأساسيات", topic: "التنفس" } });
    r = await s.toggleTopic(k.id, r.roadmap[0]!.topics[0]!.id, "2026-12-11");
    expect(r.roadmap[0]!.topics[0]).toMatchObject({ done: true, doneAt: "2026-12-11" });
    // editing keeps topic states by id
    r = await s.saveRoadmap(k.id, [{ ...r.roadmap[0]!, topics: [...r.roadmap[0]!.topics, { title: "الصوت" }] }, r.roadmap[1]!]);
    expect(roadmapProgress(r)).toMatchObject({ done: 1, total: 4, percent: 25, next: { topic: "الوقفة" } });
    expect(roadmapProgress(normalizeSkill({ ...r, roadmap: undefined })).percent).toBeNull();
  });

  it("learning log: minutes once in the calendar, timer sessions, stats", async () => {
    const { s, kernel } = await lib();
    const k = await s.saveSkillFull({ name: "التصميم", current: "beginner", priority: true });
    await s.logSkill(k.id, { minutes: 40, date: "2026-12-16", learned: "الشبكات", time: { start: "18:00" } });
    await s.logSkill(k.id, { minutes: 20, date: "2026-12-01", note: "قديمة" });
    await expect(s.logSkill(k.id, { minutes: -5 })).rejects.toThrow();
    await kernel.events.emit("calendar.time.tracked", { entryId: "tk", minutes: 15, ref: { type: "skill", id: k.id } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "tk", minutes: 15, ref: { type: "skill", id: k.id } });
    const rows = await s.sessions.list((x) => x.skillId === k.id);
    expect(rows).toHaveLength(3);
    expect(rows.find((x) => x.minutes === 40)).toMatchObject({ learned: "الشبكات", entryId: expect.stringMatching(/^e-/) });
    const st = skillsStats(await s.listSkills(), rows, "2026-12-17");
    // the timer session is dated the day the test runs: it counts only if that day falls in the week of 2026-12-17
    const tkDay = rows.find((x) => x.entryId === "tk")!.date;
    expect(st).toMatchObject({ active: 1, minutesWeek: 40 + (tkDay >= "2026-12-11" && tkDay <= "2026-12-17" ? 15 : 0) });
    expect(st.priorities.map((x) => x.name)).toEqual(["التصميم"]);
    expect(st.perSkill(k.id).week).toBe(st.minutesWeek);
  });

  it("resources belong to skills by reference; links validated; backup keeps everything", async () => {
    const { s, kernel } = await lib();
    const k = await s.saveSkillFull({ name: "العربية", current: "intermediate" });
    await expect(s.saveSkillResource({ kind: "link", title: "x", url: "javascript:alert(1)", skillIds: [k.id] })).rejects.toThrow();
    const c = await s.saveSkillResource({ kind: "course", title: "دورة النحو", url: "https://example.com/nahw", skillIds: [k.id] });
    const b = await s.saveBook({ title: "شذور الذهب", total: 300 });
    await s.toggleResourceSkill(b.id, k.id);
    const linked = (await s.resources.list()).filter((r) => r.skillIds?.includes(k.id)).map((r) => r.title).sort();
    expect(linked).toEqual(["دورة النحو", "شذور الذهب"].sort());
    expect((await s.listBooks()).map((x) => x.title)).toEqual(["شذور الذهب"]);
    await s.toggleResourceSkill(c.id, k.id);
    expect((await s.resources.get(c.id))!.skillIds).toEqual([]);
    await s.saveRoadmap(k.id, [{ title: "م", topics: [{ title: "ت" }] }]);
    const fresh = await lib();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect(await fresh.s.getSkill(k.id)).toMatchObject({ name: "العربية", current: "intermediate", roadmap: [{ title: "م" }] });
  });
});

import { articleDay, filterArticles, parseFeed, readFeed } from "./service";

describe("news & knowledge (ADR-0021)", () => {
  const RSS = `<?xml version="1.0"?><rss version="2.0"><channel><title>تقنية اليوم</title>
    <item><title><![CDATA[الذكاء الاصطناعي &amp; التعليم]]></title><link>https://example.com/a1</link><pubDate>Wed, 16 Dec 2026 10:00:00 GMT</pubDate><description>&lt;p&gt;ملخص&lt;/p&gt;</description></item>
    <item><title>بلا رابط</title></item>
    <item><title>رابط نسبي</title><link>/a2</link></item>
  </channel></rss>`;
  const ATOM = `<feed xmlns="http://www.w3.org/2005/Atom"><title>Science</title>
    <entry><title type="html">Black holes</title><link rel="alternate" href="https://sci.example.org/bh"/><published>2026-12-01T08:00:00Z</published></entry></feed>`;

  it("reads RSS and Atom feeds: titles, links (relative resolved), dates; nothing invented", () => {
    const r = parseFeed(RSS, "https://example.com/feed");
    expect(r.title).toBe("تقنية اليوم");
    expect(r.items.map((i) => [i.title, i.url])).toEqual([["الذكاء الاصطناعي & التعليم", "https://example.com/a1"], ["رابط نسبي", "https://example.com/a2"]]);
    expect(r.items[0]).toMatchObject({ date: "2026-12-16", summary: "ملخص" });
    expect(parseFeed(ATOM).items).toEqual([{ title: "Black holes", url: "https://sci.example.org/bh", date: "2026-12-01", summary: "" }]);
    expect(() => parseFeed("<html><body>not a feed</body></html>")).toThrow(/ليس خلاصة/);
  });

  it("a site that refuses browser reading gives a plain error, never made-up items", async () => {
    const refused = (async () => { throw new TypeError("Failed to fetch"); }) as unknown as typeof fetch;
    await expect(readFeed("https://news.example.com/rss", refused)).rejects.toThrow(/تعذّر قراءة الخلاصة/);
    const ok = (async () => new Response(RSS, { status: 200 })) as unknown as typeof fetch;
    expect((await readFeed("https://example.com/feed", ok)).items).toHaveLength(2);
    await expect(readFeed("ftp://x", ok)).rejects.toThrow();
  });

  it("articles are learning resources: one link saved once, reading list, favourites, takeaways, filters", async () => {
    const { s } = await lib();
    await s.addSuggestedInterests();
    await s.addSuggestedInterests();
    const ints = await s.listInterests();
    expect(ints.map((i) => i.name)).toEqual(["التكنولوجيا", "الذكاء الاصطناعي", "الاقتصاد", "العلوم", "الثقافة"]);
    const ai = ints[1]!, eco = ints[2]!;
    await expect(s.saveSource({ name: "x", url: "example.com" })).rejects.toThrow();
    const src = await s.saveSource({ name: "تقنية اليوم", url: "https://example.com", feedUrl: "https://example.com/feed", interestIds: [ai.id, "nope"] });
    expect(src.interestIds).toEqual([ai.id]);
    const a = (await s.saveArticle({ title: "الذكاء الاصطناعي والتعليم", url: "https://example.com/a1", sourceId: src.id, publishedAt: "2026-12-16", interestIds: [ai.id] })).article;
    expect(a).toMatchObject({ kind: "article", status: "want", favorite: false, sourceId: src.id });
    const again = await s.saveArticle({ title: "نسخة", url: "https://example.com/a1" });
    expect(again).toMatchObject({ existed: true, article: { id: a.id } });
    await expect(s.saveArticle({ title: "x", url: "https://e.com/x", publishedAt: "2026-02-30" })).rejects.toThrow();
    const b = (await s.saveArticle({ title: "التضخم في 2026", url: "https://eco.example.com/b", interestIds: [eco.id], status: "done" })).article;
    await s.toggleFavorite(b.id);
    await s.addBenefit(a.id, "التعلم المخصص يرفع التحصيل");
    await expect(s.addBenefit(a.id, " ")).rejects.toThrow();
    const list = await s.listArticles();
    const f = { q: "", interestId: "", sourceId: "", status: "" as const, period: "" as const };
    expect(filterArticles(list, { ...f, status: "want" }, "2026-12-17").map((x) => x.title)).toEqual(["الذكاء الاصطناعي والتعليم"]);
    expect(filterArticles(list, { ...f, status: "favorite" }, "2026-12-17").map((x) => x.id)).toEqual([b.id]);
    expect(filterArticles(list, { ...f, interestId: eco.id }, "2026-12-17").map((x) => x.id)).toEqual([b.id]);
    expect(filterArticles(list, { ...f, sourceId: src.id }, "2026-12-17").map((x) => x.id)).toEqual([a.id]);
    expect(filterArticles(list, { ...f, q: "التحصيل" }, "2026-12-17").map((x) => x.id)).toEqual([a.id]);
    expect(filterArticles(list, { ...f, period: "7" }, "2027-01-30")).toHaveLength(0);
    expect(articleDay(list.find((x) => x.id === a.id)!)).toBe("2026-12-16");
    // removing an interest or a source keeps the articles
    await s.removeInterest(ai.id);
    await s.removeSource(src.id);
    const kept = (await s.listArticles()).find((x) => x.id === a.id)!;
    expect(kept).toMatchObject({ sourceId: null, interestIds: [], benefits: ["التعلم المخصص يرفع التحصيل"] });
    expect((await s.listSources())).toHaveLength(0);
  });

  it("older article rows (from the skills page) read with defaults; the library ignores articles; backup", async () => {
    const { s, kernel } = await lib();
    const k = await s.saveSkillFull({ name: "الاقتصاد", current: "beginner" });
    await s.saveSkillResource({ kind: "article", title: "مقال قديم", url: "https://old.example.com", skillIds: [k.id] });
    expect((await s.listArticles())[0]).toMatchObject({ title: "مقال قديم", interestIds: [], favorite: false, sourceId: null });
    expect(await s.listBooks()).toHaveLength(0);
    await s.saveInterest({ name: "الاقتصاد" });
    const fresh = await lib();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect((await fresh.s.listInterests()).map((i) => i.name)).toEqual(["الاقتصاد"]);
    expect(await fresh.s.listArticles()).toHaveLength(1);
  });
});
