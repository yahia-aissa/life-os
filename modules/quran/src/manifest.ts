import { defineModule, localDate, matchesSearch, metricsProvider } from "@life-os/kernel";
import { z } from "zod";
import { isRef, surahName, versesIn } from "./engine";
import { QURAN_TABS, QuranPage } from "./QuranPage";
import { createQuranService } from "./service";
import { summarize } from "./summary";
import { TodayQuranWidget } from "./TodayQuranWidget";
import { ACTIVITY_ENTITY, KIND_LABEL, MODULE_ID, type ActivityKind } from "./types";

const ACTIVITIES: { id: ActivityKind; title: string; icon: string; tab: string }[] = [
  { id: "memorize", title: "حفظ القرآن", icon: "brain", tab: "memorize" },
  { id: "review", title: "مراجعة المحفوظ", icon: "history", tab: "review" },
  { id: "recite", title: "ورد التلاوة", icon: "book", tab: "recite" },
];
const activityInfo = (a: (typeof ACTIVITIES)[number]) => ({ type: ACTIVITY_ENTITY, id: a.id, title: a.title, icon: a.icon, path: `/quran?tab=${a.tab}`, subtitle: "القرآن الكريم" });

/**
 * Quran (ADR-0014) — a specialized module: Warsh ʿan Nāfiʿ, verified metadata,
 * no Quranic text. Not listed in the sidebar (no new heading): reached through
 * quick access, search, its life area and Today.
 */
export const quranModule = defineModule({
  id: MODULE_ID,
  name: "القرآن الكريم",
  version: "0.1.0",
  description: "الحفظ والمراجعة والتلاوة والختمة برواية ورش عن نافع",

  storage: {
    tables: {
      segments: "id, surah",
      sessions: "id, date, kind",
      khatmas: "id",
      settings: "id",
    },
  },

  nav: [{
    label: "القرآن الكريم", icon: "book", path: "/quran", order: 10, sidebar: false,
    keywords: ["قرآن", "حفظ", "مراجعة", "تلاوة", "ختمة", "ورد", "ورش"],
    children: QURAN_TABS.map((t) => ({ id: t.value, label: t.label, path: t.value === "overview" ? "/quran" : `/quran?tab=${t.value}` })),
  }],
  routes: [{ path: "/quran", component: QuranPage }],
  widgets: [{ id: "today-quran", title: "القرآن اليوم", slots: ["today"], size: "md", order: 19, component: TodayQuranWidget }],

  reviewQuestions: [{ id: "quran-week", prompt: "كيف كانت صلتك بالقرآن هذا الأسبوع؟ ما المقطع الذي يحتاج تثبيتاً؟", periods: ["weekly"] }],

  reminders: (ctx) => {
    const service = createQuranService(ctx);
    return {
      groups: [{ id: "wird", label: "ورد القرآن", description: "في الوقت الذي تحدده في إعدادات القرآن، إن لم تسجل تلاوة اليوم", icon: "book", defaultLead: 0 }],
      items: async (date) => {
        const s = await service.getSettings();
        if (s.reminderAt === null) return [];
        const done = (await service.listSessions((x) => x.date === date && x.kind === "recite")).length > 0;
        return done ? [] : [{ key: `quran-wird:${date}`, date, at: s.reminderAt, group: "wird", text: "وقت وردك من القرآن", label: "القرآن الكريم", path: "/quran?tab=recite" }];
      },
    };
  },

  metrics: (ctx) => {
    const service = createQuranService(ctx);
    return metricsProvider(
      () => service.listSessions(),
      (all, from, to) => {
        const list = all.filter((s) => s.date >= from && s.date <= to);
        if (!list.length) return { metrics: [] };
        const sum = (k: ActivityKind) => list.filter((s) => s.kind === k).reduce((t, s) => t + versesIn(s.from, s.to), 0);
        return {
          metrics: [
            { id: "quran-recited", label: "آيات مقروءة", icon: "book", value: sum("recite"), format: "count" },
            { id: "quran-memorized", label: "آيات حفظ جديد", icon: "brain", value: sum("memorize"), format: "count" },
            { id: "quran-reviews", label: "جلسات مراجعة", icon: "history", value: list.filter((s) => s.kind === "review").length, format: "count" },
          ],
        };
      },
    );
  },

  areaItems: (ctx) => {
    const service = createQuranService(ctx);
    return {
      items: async () => {
        const s = await service.getSettings();
        if (!s.areaId) return [];
        const [segments, sessions, khatmas] = await Promise.all([service.listSegments(), service.listSessions(), service.listKhatmas()]);
        const sum = summarize(segments, sessions, khatmas, localDate());
        return [{ areaId: s.areaId, type: "page", id: "quran", title: "القرآن الكريم", icon: "book", path: "/quran", subtitle: `المحفوظ ${sum.memorized} آية${sum.active ? ` · الختمة ${sum.activeProgress!.percent}%` : ""}`, status: "active" }];
      },
    };
  },

  entities: () => [{
    type: ACTIVITY_ENTITY, label: "نشاط قرآني", plural: "أنشطة القرآن", icon: "book",
    get: async (id) => { const a = ACTIVITIES.find((x) => x.id === id); return a ? activityInfo(a) : undefined; },
    search: async (q) => ACTIVITIES.filter((a) => matchesSearch(`${a.title} القرآن الكريم ورد حفظ مراجعة تلاوة`, q)).map(activityInfo),
  }],

  aiTools: (ctx) => {
    const service = createQuranService(ctx);
    const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
    const ref = z.object({ s: z.number().int(), a: z.number().int() });
    return [
      {
        name: "quran_overview",
        description: "حال المستخدم مع القرآن (رواية ورش، العدد المدني الأخير 6214 آية): المحفوظ، الختمة الحالية وموضعها، الورد، قائمة المراجعة، آخر الجلسات. لا يتضمن نص القرآن",
        mutates: false,
        input: z.object({}),
        execute: async () => {
          const [segments, sessions, khatmas, s] = await Promise.all([service.listSegments(), service.listSessions(), service.listKhatmas(), service.getSettings()]);
          const sum = summarize(segments, sessions, khatmas, localDate());
          return {
            riwaya: "ورش عن نافع", memorizedAyahs: sum.memorized, memorizedPercent: sum.memorizedPercent, wird: s.wird,
            khatma: sum.active ? { name: sum.active.name, nextAyah: sum.active.position ? `${surahName(sum.active.position.s)} ${sum.active.position.a}` : "الفاتحة 1", percent: sum.activeProgress!.percent } : null,
            reviewList: sum.reviewList.map((x) => ({ surah: surahName(x.surah), from: x.from, to: x.to, mastery: x.mastery, lastReviewedAt: x.lastReviewedAt })),
            last: sum.lastSessions.map((x) => ({ date: x.date, kind: KIND_LABEL[x.kind], ayahs: versesIn(x.from, x.to), from: `${surahName(x.from.s)} ${x.from.a}`, to: `${surahName(x.to.s)} ${x.to.a}` })),
          };
        },
      },
      {
        name: "quran_progress",
        description: "ما سُجّل بين تاريخين: آيات مقروءة، آيات حفظ جديد، عدد جلسات المراجعة",
        mutates: false,
        input: z.object({ from: day, to: day }),
        execute: async (input) => {
          const { from, to } = input as { from: string; to: string };
          const list = await service.listSessions((s) => s.date >= from && s.date <= to);
          const sum = (k: ActivityKind) => list.filter((s) => s.kind === k).reduce((t, s) => t + versesIn(s.from, s.to), 0);
          return { recited: sum("recite"), memorized: sum("memorize"), reviews: list.filter((s) => s.kind === "review").length };
        },
      },
      {
        name: "quran_log",
        description: "تسجيل جلسة قرآن: kind = memorize | review | recite، والمقطع من {s,a} إلى {s,a} بعدّ رواية ورش",
        mutates: true,
        input: z.object({ kind: z.enum(["memorize", "review", "recite"]), from: ref, to: ref, date: day.optional(), note: z.string().optional() }),
        execute: async (input) => {
          const i = input as { kind: ActivityKind; from: { s: number; a: number }; to: { s: number; a: number }; date?: string; note?: string };
          if (!isRef(i.from) || !isRef(i.to)) throw new Error("آية غير موجودة في عدّ رواية ورش");
          const active = (await service.listKhatmas()).find((k) => !k.completedAt);
          return (await service.log({ ...i, khatmaId: i.kind === "recite" ? active?.id ?? null : null })).session;
        },
      },
    ];
  },
});
