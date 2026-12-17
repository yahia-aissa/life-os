import { createKernel, defineModule, exportBackup, importBackup, tableName } from "@life-os/kernel";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { vocalModule } from "./manifest";
import { createVocalService, dataUrlBytes, overview, recordingTimeline, TALENTS_AREA } from "./service";

vi.mock("./VocalPage", () => ({ VocalPage: () => null, VOCAL_TABS: [{ value: "overview", label: "x" }] }));

const habitLog: { habitId: string; date: string; value?: number; status?: string }[] = [];
let habitMeasure = "duration";
const added: unknown[] = [];
const stubs = [
  defineModule({ id: "habits", name: "h", version: "1", aiTools: () => [
    { name: "habits_overview", description: "", mutates: false, input: z.any(), execute: async () => [{ id: "sing", measure: habitMeasure }] },
    { name: "habits_log", description: "", mutates: true, input: z.any(), execute: async (i) => { const x = i as (typeof habitLog)[number]; const k = habitLog.findIndex((l) => l.habitId === x.habitId && l.date === x.date); if (k >= 0) habitLog[k] = x; else habitLog.push(x); return x; } },
  ] }),
  defineModule({ id: "calendar", name: "c", version: "1", aiTools: (ctx) => [
    // like the real calendar: the entry is saved, calendar.time.tracked is published, then the tool returns
    { name: "calendar_log_time", description: "", mutates: true, input: z.any(), execute: async (i) => { const x = i as { start: string; end: string; refType: string; refId: string }; const id = `e-${Math.random()}`; const [h1, m1] = x.start.split(":").map(Number); const [h2, m2] = x.end.split(":").map(Number); await ctx.events.emit("calendar.time.tracked", { entryId: id, minutes: h2! * 60 + m2! - (h1! * 60 + m1!), ref: { type: x.refType, id: x.refId } }); return { id }; } },
    { name: "calendar_add", description: "", mutates: true, input: z.any(), execute: async (i) => { added.push(i); return { id: "ev1" }; } },
    { name: "calendar_blocks_for", description: "", mutates: false, input: z.any(), execute: async (i) => ((i as { type: string }).type === "vocal-program" ? [{ id: "program", eventId: "ev1", date: "2026-12-19", start: "18:00", end: "18:30", title: "التدريب الصوتي", status: "planned" }, { id: "program", eventId: "ev1", date: "2026-12-18", start: "18:00", end: "18:30", title: "التدريب الصوتي", status: "done" }] : []) },
  ] }),
];
const make = async () => {
  const kernel = await createKernel({ modules: [vocalModule, ...stubs], dbName: `vocal-${Math.random()}` });
  return { kernel, s: createVocalService(kernel.context("vocal")) };
};
const AUDIO = `data:audio/webm;base64,${"QUJD".repeat(50)}`; // 150 bytes

describe("vocal service (ADR-0018)", () => {
  it("program: exercises by category, validation, scheduling through the calendar", async () => {
    const { s } = await make();
    await expect(s.saveExercise({ title: " ", category: "voice" })).rejects.toThrow();
    await expect(s.saveExercise({ title: "x", category: "dance" as never })).rejects.toThrow();
    await s.saveExercise({ title: "إيقاع الوحدة", category: "rhythm", minutes: 5 });
    await s.saveExercise({ title: "الهمهمة", category: "voice" });
    await s.saveExercise({ title: "شهيق 4-4-8", category: "breath", minutes: 8 });
    expect((await s.listExercises()).map((e) => e.category)).toEqual(["voice", "breath", "rhythm"]);
    await expect(s.scheduleProgram({ days: [], start: "18:00", minutes: 30 })).rejects.toThrow();
    await s.scheduleProgram({ days: [4, 0, 4], start: "18:00", minutes: 30, from: "2026-12-17" });
    expect(added.at(-1)).toMatchObject({ kind: "block", linkType: "vocal-program", linkId: "program", repeat: [0, 4], start: "18:00", end: "18:30", date: "2026-12-17" });
    const up = await s.upcoming(7, "2026-12-17");
    expect(up).toHaveLength(1); // the done one is not "upcoming"
  });

  it("library: nasheed fields, files on the device, links validated; removing it frees its files", async () => {
    const { s } = await make();
    await expect(s.savePiece({ title: "" })).rejects.toThrow();
    const p = await s.savePiece({ title: "طلع البدر علينا", maqam: "بياتي", mood: "مديح نبوي", status: "learning" });
    expect(p).toMatchObject({ maqam: "بياتي", status: "learning", attachments: [], links: [] });
    const a = await s.addAttachment(p.id, { name: "مرجع.webm", mime: "audio/webm", data: AUDIO });
    expect(a.size).toBe(150);
    expect(await s.mediaData(a.mediaId)).toBe(AUDIO);
    await expect(s.addAttachment(p.id, { name: "x", mime: "", data: "nonsense" })).rejects.toThrow();
    await expect(s.addLink(p.id, { title: "", url: "javascript:alert(1)" })).rejects.toThrow();
    await s.addLink(p.id, { title: "", url: "https://example.com/v" });
    expect((await s.getPiece(p.id))!.links[0]).toMatchObject({ title: "https://example.com/v" });
    await s.removePiece(p.id);
    expect(await s.getPiece(p.id)).toBeUndefined();
    expect(await s.mediaData(a.mediaId)).toBeUndefined();
  });

  it("practice log: minutes once in the calendar, timer sessions once per entry, habit gets the day's minutes", async () => {
    const { s, kernel } = await make();
    await s.saveSettings({ habitId: "sing" });
    const e = await s.saveExercise({ title: "صولفاج", category: "solfege" });
    const r = await s.logSession({ minutes: 25, date: "2026-12-16", exerciseIds: [e.id, e.id], note: "تحسّن النفس", time: { start: "18:00" } });
    let rows = await s.listSessions();
    expect(rows).toHaveLength(1);
    expect(r.session).toMatchObject({ minutes: 25, exerciseIds: [e.id], note: "تحسّن النفس", entryId: expect.stringMatching(/^e-/) });
    await s.logSession({ minutes: 10, date: "2026-12-16" });
    expect(habitLog.find((l) => l.habitId === "sing" && l.date === "2026-12-16")).toMatchObject({ value: 35 });
    await kernel.events.emit("calendar.time.tracked", { entryId: "t1", minutes: 15, ref: { type: "nasheed", id: "p1" } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "t1", minutes: 15, ref: { type: "nasheed", id: "p1" } });
    await kernel.events.emit("calendar.time.tracked", { entryId: "t2", minutes: 15, ref: { type: "task", id: "x" } });
    rows = await s.listSessions();
    expect(rows.filter((x) => x.entryId === "t1")).toMatchObject([{ minutes: 15, pieceIds: ["p1"] }]);
    expect(rows).toHaveLength(3);
    await expect(s.logSession({ minutes: 0 })).rejects.toThrow();
    habitMeasure = "binary";
    await s.logSession({ minutes: 5, date: "2026-12-17" });
    expect(habitLog.find((l) => l.date === "2026-12-17")).toMatchObject({ status: "done" });
    habitMeasure = "duration";
  });

  it("recordings: audio only, kept by month, dashboard numbers", async () => {
    const { s } = await make();
    const p = await s.savePiece({ title: "نشيد", status: "learning" });
    await expect(s.addRecording({ data: AUDIO, mime: "application/pdf" })).rejects.toThrow();
    await s.addRecording({ data: AUDIO, mime: "audio/webm", pieceId: p.id, date: "2026-11-20", duration: 61.4 });
    const r2 = await s.addRecording({ data: AUDIO, mime: "audio/webm", pieceId: p.id, date: "2026-12-10", title: "بعد شهر" });
    await s.addRecording({ data: AUDIO, mime: "audio/webm", date: "2026-12-12" });
    const recs = await s.listRecordings();
    expect(recs[recs.length - 1]).toMatchObject({ title: "نشيد", kind: "performance", duration: 61 });
    expect(recordingTimeline(recs).map((g) => [g.month, g.items.length])).toEqual([["2026-12", 2], ["2026-11", 1]]);
    await s.logSession({ minutes: 20, date: "2026-12-15", pieceIds: [p.id] });
    const o = overview(await s.listSessions(), recs, await s.listPieces(), "2026-12-17");
    expect(o).toMatchObject({ minutesWeek: 20, sessionsWeek: 1, recordingsMonth: 2, mastered: 0 });
    expect(o.learning.map((x) => x.title)).toEqual(["نشيد"]);
    expect(o.activity[0]).toMatchObject({ kind: "session" });
    await s.removeRecording(r2.id);
    expect(await s.listRecordings()).toHaveLength(2);
  });

  it("settings default to the talents area; media is device-only yet in backups", async () => {
    const { s, kernel } = await make();
    expect((await s.getSettings()).areaId).toBe(TALENTS_AREA);
    await s.toggleSkill("k1");
    expect((await s.getSettings()).skillIds).toEqual(["k1"]);
    expect(vocalModule.storage?.deviceOnly).toEqual(["media"]);
    expect(tableName("vocal", "media")).toBe("vocal_media");
    const p = await s.savePiece({ title: "أ" });
    const a = await s.addAttachment(p.id, { name: "a", mime: "audio/webm", data: AUDIO });
    const fresh = await make();
    await importBackup(fresh.kernel.db, await exportBackup(kernel.db), "replace");
    expect(await fresh.s.mediaData(a.mediaId)).toBe(AUDIO);
    expect((await kernel.entities.search("أ", 10)).some((x) => x.type === "nasheed")).toBe(true);
    expect(dataUrlBytes("data:text/plain,abc")).toBe(3);
  });
});
