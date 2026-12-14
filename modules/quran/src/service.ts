import { localDate, type ModuleContext } from "@life-os/kernel";
import { ayahCount, compare, globalOf, isRef, nextRef, TOTAL, versesIn, wirdEnd } from "./engine";
import type { ActivityKind, Khatma, Mastery, QuranSettings, Ref, Segment, Session, WirdUnit } from "./types";

const SETTINGS_ID = "settings";
export const DEFAULT_SETTINGS: Omit<QuranSettings, "id" | "createdAt" | "updatedAt" | "deletedAt"> = { wird: null, areaId: null, habitId: null, reminderAt: null };
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

function checkRange(from: Ref, to: Ref) {
  if (!isRef(from) || !isRef(to)) throw new Error("اختر سورة وآيات صحيحة (حسب عدّ رواية ورش)");
  if (compare(from, to) > 0) throw new Error("بداية المقطع بعد نهايته");
}

/**
 * The Quran module's records (ADR-0014): memorized segments, sessions
 * (memorization, review, recitation), khatmas and settings. Habits, goals,
 * notes and the calendar are reached through their public tools and links only.
 */
export function createQuranService(ctx: ModuleContext) {
  const segments = ctx.repository<Segment>("segments", "quran-segment");
  const sessions = ctx.repository<Session>("sessions", "quran-session");
  const khatmas = ctx.repository<Khatma>("khatmas", "quran-khatma");
  const settings = ctx.repository<QuranSettings>("settings", "quran-settings");

  const service = {
    segments, sessions, khatmas,

    async getSettings(): Promise<QuranSettings> {
      const s = await settings.get(SETTINGS_ID);
      return { id: SETTINGS_ID, createdAt: "", updatedAt: "", deletedAt: null, ...DEFAULT_SETTINGS, ...(s && !s.deletedAt ? s : {}) };
    },
    async saveSettings(patch: Partial<Omit<QuranSettings, "id" | "createdAt" | "updatedAt" | "deletedAt">>) {
      if (patch.wird && !(patch.wird.amount >= 1 && patch.wird.amount <= (patch.wird.unit === "ayah" ? TOTAL : patch.wird.unit === "hizb" ? 60 : 30))) throw new Error("مقدار الورد غير صالح");
      if (patch.reminderAt != null && !(patch.reminderAt >= 0 && patch.reminderAt < 1440)) throw new Error("وقت التذكير غير صالح");
      const cur = await settings.get(SETTINGS_ID);
      if (cur) return settings.update(SETTINGS_ID, patch);
      return settings.table.put({ ...DEFAULT_SETTINGS, ...patch, id: SETTINGS_ID, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), deletedAt: null } as QuranSettings).then(() => service.getSettings());
    },

    /* ----------------------------- memorization ----------------------------- */
    listSegments: async () => (await segments.list()).sort((a, b) => a.surah - b.surah || a.from - b.from),

    /** Marks memorized ayahs (whole surahs or a range). Prior memorization has no session. */
    async addMemorized(input: { surah: number; from?: number; to?: number; origin: "prior" | "new"; date?: string; mastery?: Mastery | null; note?: string }) {
      const from = input.from ?? 1, to = input.to ?? ayahCount(input.surah);
      checkRange({ s: input.surah, a: from }, { s: input.surah, a: to });
      if (input.date && !isDay(input.date)) throw new Error("التاريخ غير صالح");
      return segments.create({ surah: input.surah, from, to, origin: input.origin, memorizedAt: input.date ?? (input.origin === "new" ? localDate() : null), mastery: input.mastery ?? null, lastReviewedAt: null, review: false, note: input.note ?? "" });
    },
    updateSegment: (id: string, patch: Partial<Pick<Segment, "mastery" | "review" | "note">>) => segments.update(id, patch),
    removeSegment: (id: string) => segments.remove(id),

    /* ------------------------------- sessions ------------------------------- */
    /**
     * Records a session. New memorization also adds a memorized segment;
     * a review updates the reviewed segments' mastery and date; a recitation in
     * a khatma moves its position to the next ayah. With a linked habit, a
     * recitation marks that habit practiced for the day (its one record).
     */
    async log(input: { kind: ActivityKind; date?: string; from: Ref; to: Ref; mastery?: Mastery | null; khatmaId?: string | null; minutes?: number | null; note?: string }): Promise<{ session: Session; habitError?: string }> {
      checkRange(input.from, input.to);
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      if (input.minutes != null && !(input.minutes >= 0 && input.minutes <= 1440)) throw new Error("المدة غير صالحة");
      if (input.kind === "memorize" && input.from.s !== input.to.s) throw new Error("سجّل الحفظ لكل سورة على حدة");
      const session = await sessions.create({ date, kind: input.kind, from: input.from, to: input.to, mastery: input.kind === "review" ? input.mastery ?? null : null, khatmaId: input.kind === "recite" ? input.khatmaId ?? null : null, minutes: input.minutes ?? null, note: (input.note ?? "").slice(0, 2000) });
      if (input.kind === "memorize") await service.addMemorized({ surah: input.from.s, from: input.from.a, to: input.to.a, origin: "new", date, mastery: input.mastery ?? null });
      if (input.kind === "review") {
        const lo = globalOf(input.from), hi = globalOf(input.to);
        for (const seg of await segments.list()) {
          const a = globalOf({ s: seg.surah, a: seg.from }), b = globalOf({ s: seg.surah, a: seg.to });
          if (a <= hi && b >= lo) await segments.update(seg.id, { lastReviewedAt: date, ...(input.mastery ? { mastery: input.mastery } : {}) });
        }
      }
      if (input.kind === "recite" && session.khatmaId) {
        const k = await khatmas.get(session.khatmaId);
        if (k && !k.completedAt && (!k.position || compare(input.to, k.position) >= 0)) {
          const next = nextRef(input.to);
          await khatmas.update(k.id, next ? { position: next } : { position: null, completedAt: date });
        }
      }
      let habitError: string | undefined;
      const s = await service.getSettings();
      if (input.kind === "recite" && s.habitId) {
        try {
          await ctx.runTool("habits_log", { habitId: s.habitId, date, status: "done" });
        } catch (e) {
          habitError = e instanceof Error ? e.message : "تعذّر تسجيل العادة المرتبطة";
        }
      }
      await ctx.events.emit("quran.session.logged", { sessionId: session.id, kind: session.kind, date, verses: versesIn(session.from, session.to) });
      return { session, habitError };
    },
    /** Today's wird from the khatma position (or a given start). */
    async logWird(khatmaId: string, opts: { date?: string; minutes?: number | null; note?: string } = {}) {
      const [k, s] = await Promise.all([khatmas.get(khatmaId), service.getSettings()]);
      if (!k || k.completedAt) throw new Error("الختمة غير موجودة أو مكتملة");
      if (!s.wird) throw new Error("حدد وردك أولاً");
      const from = k.position ?? { s: 1, a: 1 };
      return service.log({ kind: "recite", from, to: wirdEnd(from, s.wird), khatmaId, ...opts });
    },
    listSessions: async (filter?: (x: Session) => boolean) => (await sessions.list(filter)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)),
    updateSessionNote: (id: string, note: string) => sessions.update(id, { note: note.slice(0, 2000) }),
    /** Removes a session from the log (soft). Its effects on segments and khatma position are not undone automatically. */
    removeSession: (id: string) => sessions.remove(id),

    /* -------------------------------- khatma -------------------------------- */
    listKhatmas: async () => (await khatmas.list()).sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    async startKhatma(input: { name?: string; date?: string; position?: Ref | null } = {}) {
      if (input.position && !isRef(input.position)) throw new Error("موضع البداية غير صالح");
      const n = (await khatmas.table.count()) + 1;
      return khatmas.create({ name: input.name?.trim() || `الختمة ${n}`, startedAt: input.date ?? localDate(), position: input.position ?? null, completedAt: null });
    },
    async setPosition(khatmaId: string, position: Ref) {
      if (!isRef(position)) throw new Error("الموضع غير صالح");
      return khatmas.update(khatmaId, { position, completedAt: null });
    },
    completeKhatma: (khatmaId: string, date = localDate()) => khatmas.update(khatmaId, { completedAt: date, position: null }),
    removeKhatma: (id: string) => khatmas.remove(id),
  };
  return service;
}
export type QuranService = ReturnType<typeof createQuranService>;
export type { WirdUnit };
