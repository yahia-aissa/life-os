import { addDays, localDate, uuidv7, type ModuleContext } from "@life-os/kernel";
import { EXERCISE_CATEGORIES, MAX_MEDIA_BYTES, PIECE_ENTITY, PROGRAM_ENTITY, PROGRAM_ID, EXERCISE_ENTITY, type Attachment, type Exercise, type ExerciseCategory, type Media, type Piece, type PieceStatus, type PracticeSession, type Recording, type RecordingKind, type VocalSettings } from "./types";

const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
const isUrl = (u: string) => /^https?:\/\/\S+$/i.test(u);
const CATEGORIES = EXERCISE_CATEGORIES.map((c) => c.id);
const STATUSES: PieceStatus[] = ["planned", "learning", "mastered"];
const PIECE_ORDER: PieceStatus[] = ["learning", "planned", "mastered"];
/** The built-in life area «المواهب والهوايات» (by id, never by name). */
export const TALENTS_AREA = "talents";
export const DEFAULT_SETTINGS: Omit<VocalSettings, "id"> = { areaId: TALENTS_AREA, habitId: null, skillIds: [] };

/** Rows read with defaults for fields added later. */
export const normalizePiece = (p: Piece): Piece => ({ ...p, author: p.author ?? "", maqam: p.maqam ?? "", mood: p.mood ?? "", status: p.status ?? "planned", lyrics: p.lyrics ?? "", note: p.note ?? "", attachments: p.attachments ?? [], links: p.links ?? [] });

/** Bytes of a data URL (base64 or plain). */
export function dataUrlBytes(data: string): number {
  const i = data.indexOf(",");
  if (!data.startsWith("data:") || i < 0) return 0;
  const body = data.slice(i + 1);
  return data.slice(0, i).endsWith(";base64") ? Math.floor((body.length * 3) / 4) - (body.endsWith("==") ? 2 : body.endsWith("=") ? 1 : 0) : decodeURIComponent(body).length;
}

/** Dashboard numbers and the recent activity (sessions and recordings, newest first). */
export function overview(sessions: PracticeSession[], recordings: Recording[], pieces: Piece[], today: string) {
  const week = sessions.filter((s) => s.date >= addDays(today, -6) && s.date <= today);
  const activity = [
    ...sessions.map((s) => ({ kind: "session" as const, date: s.date, at: s.createdAt, id: s.id, session: s })),
    ...recordings.map((r) => ({ kind: "recording" as const, date: r.date, at: r.createdAt, id: r.id, recording: r })),
  ].sort((a, b) => b.date.localeCompare(a.date) || b.at.localeCompare(a.at));
  return {
    minutesWeek: week.reduce((t, s) => t + s.minutes, 0),
    sessionsWeek: week.length,
    learning: pieces.filter((p) => p.status === "learning"),
    mastered: pieces.filter((p) => p.status === "mastered").length,
    recordingsMonth: recordings.filter((r) => r.date.slice(0, 7) === today.slice(0, 7)).length,
    activity,
  };
}

/** Recordings by month (newest first) — the timeline that shows progress. */
export function recordingTimeline(recordings: Recording[]) {
  const months = new Map<string, Recording[]>();
  for (const r of [...recordings].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt))) {
    const k = r.date.slice(0, 7);
    months.set(k, [...(months.get(k) ?? []), r]);
  }
  return [...months].map(([month, items]) => ({ month, items }));
}

export function createVocalService(ctx: ModuleContext) {
  const exercises = ctx.repository<Exercise>("exercises", EXERCISE_ENTITY);
  const pieces = ctx.repository<Piece>("pieces", PIECE_ENTITY);
  const sessions = ctx.repository<PracticeSession>("sessions", "vocal-session");
  const recordings = ctx.repository<Recording>("recordings", "vocal-recording");
  const media = ctx.repository<Media>("media", "vocal-media");
  const settings = ctx.table<VocalSettings>("settings");

  /** Stores the bytes of one file on the device; returns the media row. */
  async function addMedia(data: string, mime: string) {
    const size = dataUrlBytes(data);
    if (!size) throw new Error("الملف فارغ أو غير مقروء");
    if (size > MAX_MEDIA_BYTES) throw new Error(`الملف أكبر من ${Math.round(MAX_MEDIA_BYTES / 1048576)} ميغابايت`);
    return media.create({ data, mime: mime || "application/octet-stream", size });
  }
  /** Frees the bytes and leaves a small tombstone (soft delete). */
  async function dropMedia(id: string) {
    if (!(await media.get(id))) return;
    await media.update(id, { data: "" });
    await media.remove(id);
  }

  const service = {
    exercises, pieces, sessions, recordings, media,

    /* ------------------------------ program ------------------------------ */
    listExercises: async () => (await exercises.list()).sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category) || a.title.localeCompare(b.title, "ar")),
    async saveExercise(input: { id?: string; title: string; category: ExerciseCategory; description?: string; minutes?: number; active?: boolean }) {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب اسم التمرين");
      if (!CATEGORIES.includes(input.category)) throw new Error("نوع تمرين غير صالح");
      const minutes = Math.round(input.minutes ?? 10);
      if (!(minutes >= 1 && minutes <= 240)) throw new Error("المدة بين 1 و240 دقيقة");
      const data = { title, category: input.category, description: (input.description ?? "").trim(), minutes, active: input.active ?? true };
      return input.id ? exercises.update(input.id, data) : exercises.create(data);
    },
    removeExercise: (id: string) => exercises.remove(id),

    /**
     * Puts the program in the calendar as one repeating time block that points
     * to it (calendar_add); the calendar stays the only place of the schedule.
     */
    async scheduleProgram(input: { days: number[]; start: string; minutes: number; from?: string }) {
      if (!input.days.length || input.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) throw new Error("اختر يوماً واحداً على الأقل");
      const m = /^(\d{2}):(\d{2})$/.exec(input.start);
      if (!m) throw new Error("الوقت بصيغة HH:MM");
      const startMin = Number(m[1]) * 60 + Number(m[2]);
      const end = Math.min(23 * 60 + 59, startMin + Math.max(5, Math.round(input.minutes)));
      const hh = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
      return ctx.runTool<{ id: string }>("calendar_add", { title: "التدريب الصوتي", date: input.from ?? localDate(), start: input.start, end: hh(end), kind: "block", flex: "flexible", linkType: PROGRAM_ENTITY, linkId: PROGRAM_ID, repeat: [...new Set(input.days)].sort(), category: "personal" });
    },
    /** Upcoming training times from the calendar (blocks pointing to the program, a nasheed or an exercise). */
    async upcoming(days = 7, from = localDate()) {
      type Block = { id: string; eventId: string; date: string; start: string | null; end: string | null; title: string; status: string };
      const lists = await Promise.all([PROGRAM_ENTITY, PIECE_ENTITY, EXERCISE_ENTITY].map((type) => ctx.runTool<Block[]>("calendar_blocks_for", { type, days, from }).catch(() => [] as Block[])));
      return lists.flat().filter((b) => b.status !== "done" && b.status !== "skipped").sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? "").localeCompare(b.start ?? ""));
    },

    /* ------------------------------ library ------------------------------ */
    listPieces: async () => (await pieces.list()).map(normalizePiece).sort((a, b) => PIECE_ORDER.indexOf(a.status) - PIECE_ORDER.indexOf(b.status) || a.title.localeCompare(b.title, "ar")),
    async getPiece(id: string) {
      const p = await pieces.get(id);
      return p && !p.deletedAt ? normalizePiece(p) : undefined;
    },
    async savePiece(input: { id?: string; title: string; author?: string; maqam?: string; mood?: string; status?: PieceStatus; lyrics?: string; note?: string }) {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب عنوان النشيد");
      if (input.status && !STATUSES.includes(input.status)) throw new Error("حالة غير صالحة");
      const data = { title, author: (input.author ?? "").trim(), maqam: (input.maqam ?? "").trim(), mood: (input.mood ?? "").trim(), status: input.status ?? "planned", lyrics: (input.lyrics ?? "").slice(0, 20000), note: (input.note ?? "").trim() };
      if (input.id) { await pieces.update(input.id, data); return (await service.getPiece(input.id))!; }
      return normalizePiece(await pieces.create({ ...data, attachments: [], links: [] }));
    },
    setPieceStatus: (id: string, status: PieceStatus) => pieces.update(id, { status }),
    async addAttachment(pieceId: string, file: { name: string; mime: string; data: string }) {
      const p = await service.getPiece(pieceId);
      if (!p) throw new Error("النشيد غير موجود");
      const m = await addMedia(file.data, file.mime);
      const a: Attachment = { id: uuidv7(), name: file.name.trim() || "ملف", mime: m.mime, size: m.size, mediaId: m.id };
      await pieces.update(pieceId, { attachments: [...p.attachments, a] });
      return a;
    },
    async removeAttachment(pieceId: string, attachmentId: string) {
      const p = await service.getPiece(pieceId);
      const a = p?.attachments.find((x) => x.id === attachmentId);
      if (!p || !a) return;
      await pieces.update(pieceId, { attachments: p.attachments.filter((x) => x.id !== attachmentId) });
      await dropMedia(a.mediaId);
    },
    async addLink(pieceId: string, link: { title: string; url: string }) {
      const p = await service.getPiece(pieceId);
      if (!p) throw new Error("النشيد غير موجود");
      const url = link.url.trim();
      if (!isUrl(url)) throw new Error("الرابط يبدأ بـ https://");
      await pieces.update(pieceId, { links: [...p.links, { id: uuidv7(), title: link.title.trim() || url, url }] });
    },
    async removeLink(pieceId: string, linkId: string) {
      const p = await service.getPiece(pieceId);
      if (p) await pieces.update(pieceId, { links: p.links.filter((x) => x.id !== linkId) });
    },
    /** Removes the nasheed and its attached files; personal recordings stay (they are the history). */
    async removePiece(id: string) {
      const p = await service.getPiece(id);
      if (!p) return;
      for (const a of p.attachments) await dropMedia(a.mediaId);
      await pieces.remove(id);
    },

    /* ------------------------------ practice log ------------------------------ */
    listSessions: async () => (await sessions.list()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    /** A practice session; with `time`, one calendar time entry (the session points to it). */
    async logSession(input: { minutes: number; date?: string; exerciseIds?: string[]; pieceIds?: string[]; note?: string; time?: { start: string } }) {
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      const minutes = Math.round(input.minutes);
      if (!(minutes >= 1 && minutes <= 1440)) throw new Error("المدة غير صالحة");
      const extra = { exerciseIds: [...new Set(input.exerciseIds ?? [])], pieceIds: [...new Set(input.pieceIds ?? [])], note: (input.note ?? "").trim() };
      let row: PracticeSession;
      if (input.time) {
        const m = /^(\d{2}):(\d{2})$/.exec(input.time.start);
        if (!m) throw new Error("الوقت بصيغة HH:MM");
        const start = Number(m[1]) * 60 + Number(m[2]), end = Math.min(1439, start + minutes);
        const hh = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
        const entry = await ctx.runTool<{ id: string }>("calendar_log_time", { title: "التدريب الصوتي", date, start: hh(start), end: hh(end), refType: PROGRAM_ENTITY, refId: PROGRAM_ID, category: "personal" });
        // the calendar's event has already made the session (onTimeTracked): complete it
        const made = (await sessions.list((x) => x.entryId === entry.id))[0];
        row = made ? await sessions.update(made.id, { date, minutes, ...extra }) : await sessions.create({ date, minutes, entryId: entry.id, ...extra });
      } else {
        row = await sessions.create({ date, minutes, entryId: null, ...extra });
      }
      await ctx.events.emit("vocal.session.logged", { sessionId: row.id, minutes, date });
      const habitError = await service.syncHabit(date);
      return { session: row, habitError };
    },
    /** The calendar's timer stopped on the program, a nasheed or an exercise → one session per entry. */
    async onTimeTracked(entryId: string, minutes: number, ref: { type: string; id: string } | null, date = localDate()) {
      if (!ref || minutes <= 0 || ![PROGRAM_ENTITY, PIECE_ENTITY, EXERCISE_ENTITY].includes(ref.type)) return;
      if ((await sessions.list((x) => x.entryId === entryId)).length) return;
      await sessions.create({ date, minutes, entryId, note: "", exerciseIds: ref.type === EXERCISE_ENTITY ? [ref.id] : [], pieceIds: ref.type === PIECE_ENTITY ? [ref.id] : [] });
      await service.syncHabit(date);
    },
    updateSession: (id: string, patch: Partial<Pick<PracticeSession, "note" | "exerciseIds" | "pieceIds">>) => sessions.update(id, patch),
    removeSession: (id: string) => sessions.remove(id),

    /** The linked practice habit gets the day through its one record: done, or the day's minutes. */
    async syncHabit(date: string): Promise<string | undefined> {
      const s = await service.getSettings();
      if (!s.habitId) return undefined;
      try {
        const habits = await ctx.runTool<{ id: string; measure: string }[]>("habits_overview", {});
        const h = habits.find((x) => x.id === s.habitId);
        if (!h) return "العادة المرتبطة غير موجودة";
        const mins = (await sessions.list((x) => x.date === date)).reduce((t, x) => t + x.minutes, 0);
        if (h.measure === "binary") await ctx.runTool("habits_log", { habitId: h.id, date, status: "done" });
        else if (mins > 0) await ctx.runTool("habits_log", { habitId: h.id, date, value: mins });
        return undefined;
      } catch (e) {
        return e instanceof Error ? e.message : "تعذّر تسجيل العادة المرتبطة";
      }
    },

    /* ------------------------------ recordings ------------------------------ */
    listRecordings: async () => (await recordings.list()).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    async addRecording(input: { data: string; mime: string; title?: string; date?: string; kind?: RecordingKind; pieceId?: string | null; duration?: number | null; note?: string }) {
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      if (input.mime && !input.mime.startsWith("audio/") && !input.mime.startsWith("video/")) throw new Error("اختر ملفاً صوتياً");
      const piece = input.pieceId ? await service.getPiece(input.pieceId) : undefined;
      if (input.pieceId && !piece) throw new Error("النشيد غير موجود");
      const m = await addMedia(input.data, input.mime);
      return recordings.create({
        date, title: (input.title ?? "").trim() || (piece ? piece.title : "تسجيل"), kind: input.kind ?? (piece ? "performance" : "exercise"), pieceId: piece?.id ?? null,
        mediaId: m.id, mime: m.mime, size: m.size, duration: input.duration && input.duration > 0 ? Math.round(input.duration) : null, note: (input.note ?? "").trim(),
      });
    },
    updateRecording: (id: string, patch: Partial<Pick<Recording, "title" | "note" | "pieceId" | "kind" | "date">>) => recordings.update(id, patch),
    async removeRecording(id: string) {
      const r = await recordings.get(id);
      if (!r) return;
      await dropMedia(r.mediaId);
      await recordings.remove(id);
    },
    /** The file's data URL (undefined when it lives on another device or was removed). */
    async mediaData(id: string) {
      const m = await media.get(id);
      return m && !m.deletedAt && m.data ? m.data : undefined;
    },

    /* ------------------------------ settings ------------------------------ */
    async getSettings(): Promise<VocalSettings> {
      return { id: "settings", ...DEFAULT_SETTINGS, ...((await settings.get("settings")) ?? {}) };
    },
    saveSettings: (patch: Partial<Omit<VocalSettings, "id">>) => service.getSettings().then((s) => settings.put({ ...s, ...patch })),
    /** Adds/removes an artistic skill (a learning skill, by reference). */
    async toggleSkill(skillId: string) {
      const s = await service.getSettings();
      await service.saveSettings({ skillIds: s.skillIds.includes(skillId) ? s.skillIds.filter((x) => x !== skillId) : [...s.skillIds, skillId] });
    },
  };
  return service;
}
