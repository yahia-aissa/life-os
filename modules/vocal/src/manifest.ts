import { defineModule, localDate, matchesSearch } from "@life-os/kernel";
import { z } from "zod";
import { createVocalService, overview } from "./service";
import { CATEGORY_LABEL, EXERCISE_ENTITY, MODULE_ID, PIECE_ENTITY, PIECE_STATUS_LABEL, PROGRAM_ENTITY, PROGRAM_ID, type Exercise, type Piece } from "./types";
import { VOCAL_TABS, VocalPage } from "./VocalPage";

const programInfo = { type: PROGRAM_ENTITY, id: PROGRAM_ID, title: "البرنامج التدريبي الصوتي", icon: "mic", path: "/vocal?tab=program", subtitle: "الإنشاد والتطوير الفني" };
const pieceInfo = (p: Piece) => ({ type: PIECE_ENTITY, id: p.id, title: p.title, icon: "music", path: `/vocal?tab=library&piece=${p.id}`, subtitle: ["نشيد", p.maqam && `مقام ${p.maqam}`, PIECE_STATUS_LABEL[p.status ?? "planned"]].filter(Boolean).join(" · ") });
const exerciseInfo = (e: Exercise) => ({ type: EXERCISE_ENTITY, id: e.id, title: e.title, icon: "mic", path: "/vocal?tab=program", subtitle: `تمرين · ${CATEGORY_LABEL[e.category]}` });

/**
 * Vocal & artistic development (ADR-0018) — a specialized module (no sidebar
 * heading). Training program, nasheed library, practice log, personal
 * recordings. Skills and their roadmaps stay in learning (ADR-0017); schedule
 * and time in the calendar; practice habit in habits; goals/projects by links.
 */
export const vocalModule = defineModule({
  id: MODULE_ID,
  name: "الإنشاد والتطوير الفني",
  version: "0.1.0",
  description: "البرنامج التدريبي، المكتبة الإنشادية، سجل التدريبات والتسجيلات",

  storage: {
    tables: {
      exercises: "id, category",
      pieces: "id, status",
      sessions: "id, date, entryId",
      recordings: "id, date, pieceId",
      media: "id",
      settings: "id",
    },
    // audio and files stay on this device (large); they are still in backups
    deviceOnly: ["media"],
  },

  nav: [{
    label: "الإنشاد والتطوير الفني", icon: "mic", path: "/vocal", order: 12, sidebar: false,
    keywords: ["إنشاد", "نشيد", "أناشيد", "صوت", "مقام", "مقامات", "صولفاج", "إيقاع", "تنفس", "تسجيل", "فن"],
    children: VOCAL_TABS.map((t) => ({ id: t.value, label: t.label, path: t.value === "overview" ? "/vocal" : `/vocal?tab=${t.value}` })),
  }],
  routes: [{ path: "/vocal", component: VocalPage }],

  subscriptions: (ctx) => ({
    "calendar.time.tracked": async ({ entryId, minutes, ref }) => {
      await createVocalService(ctx).onTimeTracked(entryId, minutes, ref);
    },
  }),

  areaItems: (ctx) => {
    const service = createVocalService(ctx);
    return {
      items: async () => {
        const s = await service.getSettings();
        if (!s.areaId) return [];
        const pieces = await service.listPieces();
        const o = overview(await service.listSessions(), [], pieces, localDate());
        return [
          { areaId: s.areaId, type: "page", id: "vocal", title: "الإنشاد والتطوير الفني", icon: "mic", path: "/vocal", subtitle: `${o.minutesWeek} د تدريب هذا الأسبوع · ${o.learning.length} نشيد قيد التعلم`, status: "active" },
          ...o.learning.map((p) => ({ areaId: s.areaId!, ...pieceInfo(p), status: "active" })),
        ];
      },
    };
  },

  entities: (ctx) => {
    const service = createVocalService(ctx);
    return [
      {
        type: PROGRAM_ENTITY, label: "برنامج تدريبي", plural: "البرنامج التدريبي", icon: "mic",
        get: async (id) => (id === PROGRAM_ID ? programInfo : undefined),
        search: async (q) => (matchesSearch(`${programInfo.title} تدريب صوت إنشاد`, q) ? [programInfo] : []),
      },
      {
        type: PIECE_ENTITY, label: "نشيد", plural: "الأناشيد", icon: "music",
        get: async (id) => { const p = await service.getPiece(id); return p ? pieceInfo(p) : undefined; },
        search: async (q, limit) => (await service.listPieces()).filter((p) => matchesSearch(`${p.title} ${p.author} ${p.maqam} ${p.mood}`, q)).slice(0, limit).map(pieceInfo),
      },
      {
        type: EXERCISE_ENTITY, label: "تمرين صوتي", plural: "التمارين الصوتية", icon: "mic",
        get: async (id) => { const e = await service.exercises.get(id); return e && !e.deletedAt ? exerciseInfo(e) : undefined; },
        search: async (q, limit) => (await service.listExercises()).filter((e) => matchesSearch(`${e.title} ${CATEGORY_LABEL[e.category]}`, q)).slice(0, limit).map(exerciseInfo),
      },
    ];
  },

  aiTools: (ctx) => {
    const service = createVocalService(ctx);
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    return [
      {
        name: "vocal_overview",
        description: "الإنشاد والتطوير الفني: تمارين البرنامج التدريبي، الأناشيد وحالاتها ومقاماتها، دقائق التدريب هذا الأسبوع، آخر الحصص والتسجيلات",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const [exercises, pieces, sessions, recordings] = await Promise.all([service.listExercises(), service.listPieces(), service.listSessions(), service.listRecordings()]);
          const o = overview(sessions, recordings, pieces, localDate());
          return {
            program: exercises.filter((e) => e.active).map((e) => ({ id: e.id, title: e.title, category: CATEGORY_LABEL[e.category], minutes: e.minutes })),
            pieces: pieces.map((p) => ({ id: p.id, title: p.title, maqam: p.maqam || undefined, mood: p.mood || undefined, status: PIECE_STATUS_LABEL[p.status] })),
            minutesThisWeek: o.minutesWeek, sessionsThisWeek: o.sessionsWeek,
            lastSessions: sessions.slice(0, 5).map((s) => ({ date: s.date, minutes: s.minutes, note: s.note || undefined })),
            lastRecordings: recordings.slice(0, 5).map((r) => ({ date: r.date, title: r.title })),
          };
        },
      },
      {
        name: "vocal_log_session",
        description: "تسجيل حصة تدريب صوتي: المدة بالدقائق، والتاريخ، ومعرّفات التمارين والأناشيد التي تدربت عليها، وملاحظات",
        mutates: true,
        input: z.object({ minutes: z.number().int().min(1).max(600), date: day.optional(), exerciseIds: z.array(z.string()).optional(), pieceIds: z.array(z.string()).optional(), note: z.string().max(2000).optional() }),
        execute: async (input) => (await service.logSession(input as { minutes: number })).session,
      },
    ];
  },
});
