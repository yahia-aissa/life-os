import { addDays, localDate, matchesSearch, nowIso, uuidv7, type ModuleContext } from "@life-os/kernel";

import { MASTERY, SUGGESTED_INTERESTS, type Highlight, type Interest, type LearningSettings, type Mastery, type NewsSource, type ReadingStatus, type Resource, type ResourceKind, type RoadmapStage, type Session, type Skill, type SkillStatus } from "./types";

const MAX_COVER_CHARS = 400_000;
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);
/** A local day stored the way startedAt/finishedAt always were (an instant), at local noon. */
const dayToIso = (d: string) => new Date(`${d}T12:00:00`).toISOString();
export const isoDay = (iso: string | null | undefined) => (iso ? localDate(new Date(iso)) : null);

/** Library fields filled in for rows written before ADR-0016. */
export function normalizeResource(r: Resource): Resource & Required<Pick<Resource, "category" | "language" | "summary" | "benefits">> & { cover: string | null } {
  return { ...r, cover: r.cover ?? null, category: r.category ?? "", language: r.language ?? "", summary: r.summary ?? "", benefits: r.benefits ?? [] };
}
export type Book = ReturnType<typeof normalizeResource>;

/* ------------------------------ skills (ADR-0017) ------------------------------ */
/** First-version skills (level 1–5) read as mastery levels; nothing is rewritten. */
export function normalizeSkill(s: Skill) {
  const legacy: Mastery = s.level >= 5 ? "expert" : s.level >= 4 ? "advanced" : s.level >= 3 ? "intermediate" : "beginner";
  return {
    ...s, category: s.category ?? "", current: s.current ?? legacy, target: s.target ?? null, status: s.status ?? ("active" as SkillStatus),
    priority: !!s.priority, description: s.description ?? "", assessments: s.assessments ?? [], roadmap: s.roadmap ?? [],
  };
}
export type FullSkill = ReturnType<typeof normalizeSkill>;
export const masteryIndex = (m: Mastery) => MASTERY.indexOf(m);

/** Roadmap progress: topics done ÷ topics (null without topics). Level and roadmap are shown apart, never mixed. */
export function roadmapProgress(s: Pick<FullSkill, "roadmap">): { done: number; total: number; percent: number | null; next: { stage: string; topic: string } | null } {
  const topics = s.roadmap.flatMap((st) => st.topics.map((t) => ({ ...t, stage: st.title })));
  const done = topics.filter((t) => t.done).length;
  const next = topics.find((t) => !t.done);
  return { done, total: topics.length, percent: topics.length ? Math.round((done / topics.length) * 100) : null, next: next ? { stage: next.stage, topic: next.title } : null };
}

/** Dashboard numbers from the skills and sessions only. */
export function skillsStats(skills: FullSkill[], sessions: Session[], today: string) {
  const s = sessions.filter((x) => x.skillId);
  const sum = (from: string, id?: string) => s.filter((x) => x.date >= from && x.date <= today && (!id || x.skillId === id)).reduce((t, x) => t + x.minutes, 0);
  return {
    active: skills.filter((k) => k.status === "active").length,
    priorities: skills.filter((k) => k.priority && k.status !== "paused"),
    minutesWeek: sum(addDays(today, -6)),
    minutesMonth: sum(`${today.slice(0, 7)}-01`),
    perSkill: (id: string) => ({ week: sum(addDays(today, -6), id), total: s.filter((x) => x.skillId === id).reduce((t, x) => t + x.minutes, 0), sessions: s.filter((x) => x.skillId === id).length }),
  };
}

export interface BookInput {
  id?: string;
  title: string;
  author?: string;
  total: number;
  status?: ReadingStatus;
  cover?: string | null;
  category?: string;
  language?: string;
  summary?: string;
  benefits?: string[];
  rating?: number | null;
  /** local days */
  startedOn?: string | null;
  finishedOn?: string | null;
}

/* --------------------------- news & knowledge (ADR-0021) --------------------------- */
const isHttp = (u: string) => /^https?:\/\/[^\s]+$/i.test(u);
const isDayStr = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T00:00:00Z`).getTime()) && new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;

/** Article fields filled in for rows saved before ADR-0021 (or from the skills page). */
export function normalizeArticle(r: Resource) {
  return { ...normalizeResource(r), url: r.url ?? "", sourceId: r.sourceId ?? null, publishedAt: r.publishedAt ?? null, interestIds: r.interestIds ?? [], favorite: !!r.favorite };
}
export type Article = ReturnType<typeof normalizeArticle>;
/** The day an article belongs to: its publication day, else the day it was saved. */
export const articleDay = (a: Article) => a.publishedAt ?? localDate(new Date(a.createdAt));

export interface ArticleFilter { q: string; interestId: string; sourceId: string; status: "" | "want" | "done" | "favorite"; period: "" | "7" | "30" | "365" }
export function filterArticles(list: Article[], f: ArticleFilter, today: string) {
  const from = f.period ? addDays(today, -Number(f.period) + 1) : "";
  return list.filter((a) =>
    (!f.interestId || a.interestIds.includes(f.interestId)) && (!f.sourceId || a.sourceId === f.sourceId) &&
    (!f.status || (f.status === "favorite" ? a.favorite : f.status === "done" ? a.status === "done" : a.status !== "done")) &&
    (!from || articleDay(a) >= from) && (!f.q || matchesSearch(`${a.title} ${a.author} ${a.summary} ${a.benefits.join(" ")}`, f.q)),
  ).sort((a, b) => articleDay(b).localeCompare(articleDay(a)) || b.createdAt.localeCompare(a.createdAt));
}

/* A small, tolerant RSS 2.0 / Atom reader (no DOM needed): titles, links and dates only. */
export interface FeedItem { title: string; url: string; date: string | null; summary: string }
const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
  .replace(/<[^>]+>/g, " ")
  .replace(/&#x([0-9a-f]+);/gi, (_, h: string) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d: string) => String.fromCodePoint(Number(d)))
  .replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
  .replace(/\s+/g, " ").trim();
const tag = (block: string, names: string[]) => {
  for (const n of names) {
    const m = new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i").exec(block);
    if (m) return m[1]!;
  }
  return "";
};
export function parseFeed(xml: string, feedUrl = ""): { title: string; items: FeedItem[] } {
  if (!/<(rss|feed|rdf:RDF)[\s>]/i.test(xml)) throw new Error("هذا الرابط ليس خلاصة RSS أو Atom");
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? xml.match(/<entry[\s>][\s\S]*?<\/entry>/gi) ?? [];
  const head = xml.split(/<item[\s>]|<entry[\s>]/i)[0] ?? "";
  const items: FeedItem[] = [];
  for (const b of blocks.slice(0, 60)) {
    const title = decode(tag(b, ["title"]));
    let link = decode(tag(b, ["link"]));
    if (!link) {
      const alt = /<link[^>]*rel=["']alternate["'][^>]*href=["']([^"']+)["']/i.exec(b) ?? /<link[^>]*href=["']([^"']+)["']/i.exec(b);
      link = alt ? decode(alt[1]!) : decode(tag(b, ["guid", "id"]));
    }
    if (!link) continue; // an item without an address is skipped, never pointed at the feed itself
    try { link = new URL(link, feedUrl || undefined).href; } catch { continue; }
    if (!title || !isHttp(link)) continue;
    const raw = decode(tag(b, ["pubDate", "published", "updated", "dc:date"]));
    const t = raw ? new Date(raw) : null;
    items.push({ title, url: link, date: t && !Number.isNaN(t.getTime()) ? localDate(t) : null, summary: decode(tag(b, ["description", "summary"])).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 280) });
  }
  return { title: decode(tag(head, ["title"])), items };
}

/**
 * Reads a feed straight from the browser. Many sites refuse that (CORS); then
 * the error says so plainly — no paid proxy, no made-up items.
 */
export async function readFeed(url: string, fetchImpl: typeof fetch = fetch) {
  if (!isHttp(url)) throw new Error("رابط الخلاصة يبدأ بـ https://");
  let text: string;
  try {
    const res = await fetchImpl(url, { headers: { Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml" } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    text = await res.text();
  } catch {
    throw new Error("تعذّر قراءة الخلاصة من المتصفح: الموقع لا يسمح بذلك أو لا يوجد اتصال. افتح الموقع واحفظ المقالات يدوياً.");
  }
  return parseFeed(text, url);
}

export function createLearningService(ctx: ModuleContext) {
  const resources = ctx.repository<Resource>("resources", "resource");
  const skills = ctx.repository<Skill>("skills", "skill");
  const sessions = ctx.repository<Session>("sessions", "learning-session");
  const highlights = ctx.repository<Highlight>("highlights", "highlight");
  const settings = ctx.table<LearningSettings>("settings");
  const interests = ctx.repository<Interest>("interests", "interest");
  const sources = ctx.repository<NewsSource>("sources", "news-source");

  const service = {
    resources,
    skills,
    sessions,
    highlights,

    async addResource(input: { kind: ResourceKind; title: string; author?: string; total: number; status?: Resource["status"] }) {
      const status = input.status ?? "want";
      return resources.create({
        kind: input.kind, title: input.title.trim(), author: input.author?.trim() ?? "", total: Math.max(1, input.total), progress: 0,
        status, startedAt: status === "active" ? nowIso() : null, finishedAt: null, rating: null,
      });
    },

    updateResource: (id: string, patch: Partial<Pick<Resource, "title" | "author" | "total" | "kind" | "rating">>) => resources.update(id, patch),

    /* ---------------------------- personal library --------------------------- */
    listBooks: async () => (await resources.list((r) => r.kind === "book")).map(normalizeResource),
    async getBook(id: string) {
      const r = await resources.get(id);
      return r && !r.deletedAt ? normalizeResource(r) : undefined;
    },
    /** Adds or edits a book (a resource of kind "book" — the same row the rest of the app knows). */
    async saveBook(input: BookInput): Promise<Book> {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب عنوان الكتاب");
      if (!(input.total >= 1 && input.total <= 20000)) throw new Error("عدد الصفحات بين 1 و20000");
      if (input.cover && (!input.cover.startsWith("data:image/") || input.cover.length > MAX_COVER_CHARS)) throw new Error("صورة الغلاف غير صالحة أو كبيرة جداً");
      if (input.rating != null && !(input.rating >= 1 && input.rating <= 5)) throw new Error("التقييم من 1 إلى 5");
      for (const d of [input.startedOn, input.finishedOn]) if (d && !isDay(d)) throw new Error("التاريخ غير صالح");
      if (input.startedOn && input.finishedOn && input.finishedOn < input.startedOn) throw new Error("تاريخ الإنهاء قبل تاريخ البداية");
      const existing = input.id ? await resources.get(input.id) : undefined;
      const status = input.status ?? existing?.status ?? "want";
      const data: Partial<Resource> = {
        kind: "book", title, author: (input.author ?? "").trim(), total: Math.round(input.total),
        cover: input.cover ?? null, category: (input.category ?? "").trim(), language: (input.language ?? "").trim(),
        summary: (input.summary ?? "").trim(), benefits: (input.benefits ?? []).map((b) => b.trim()).filter(Boolean),
        rating: input.rating ?? null, status,
        startedAt: input.startedOn !== undefined ? (input.startedOn ? dayToIso(input.startedOn) : null) : existing?.startedAt ?? (status === "active" || status === "done" ? nowIso() : null),
        finishedAt: input.finishedOn !== undefined ? (input.finishedOn ? dayToIso(input.finishedOn) : null) : existing?.finishedAt ?? (status === "done" ? nowIso() : null),
      };
      if (status === "done") data.progress = Math.round(input.total);
      else if (existing) data.progress = Math.min(existing.progress, Math.round(input.total));
      const row = existing ? await resources.update(existing.id, data) : await resources.create({ progress: 0, ...data } as Omit<Resource, keyof import("@life-os/kernel").BaseEntity>);
      if (status === "done" && existing?.status !== "done") await ctx.events.emit("learning.resource.finished", { resourceId: row.id, title: row.title, kind: row.kind });
      return normalizeResource(row);
    },

    /**
     * Records reading: where you reached (the current page), optional minutes and note.
     * With `time`, the minutes also go to the calendar's time tracking as one entry
     * (the session then points to it — the time is recorded once).
     */
    async logReading(bookId: string, input: { toPage: number; date?: string; minutes?: number; note?: string; time?: { start: string } }): Promise<{ book: Book; habitError?: string }> {
      const r = await resources.get(bookId);
      if (!r || r.deletedAt) throw new Error("الكتاب غير موجود");
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      const minutes = Math.max(0, Math.round(input.minutes ?? 0));
      if (minutes > 1440) throw new Error("المدة غير صالحة");
      const reached = Math.max(0, Math.min(r.total, Math.round(input.toPage)));
      const units = Math.max(0, reached - r.progress);
      let session: Session | undefined;
      if (input.time && minutes > 0) {
        const [h, m] = input.time.start.split(":").map(Number);
        const start = h! * 60 + m!, end = Math.min(1439, start + minutes);
        const hh = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
        const entry = await ctx.runTool<{ id: string }>("calendar_log_time", { title: r.title, date, start: hh(start), end: hh(end), refType: "resource", refId: r.id, category: "learning" });
        // the timer event already created the session for this entry: complete it rather than adding a second
        session = (await sessions.list((x) => x.entryId === entry.id))[0];
        if (session) session = await sessions.update(session.id, { date, units, toUnit: reached, note: (input.note ?? "").trim() });
        else session = await sessions.create({ resourceId: r.id, skillId: null, date, minutes, units, toUnit: reached, note: (input.note ?? "").trim(), entryId: entry.id });
      } else {
        session = await sessions.create({ resourceId: r.id, skillId: null, date, minutes, units, toUnit: reached, note: (input.note ?? "").trim(), entryId: null });
        await ctx.events.emit("learning.session.logged", { minutes, resourceId: r.id, skillId: null });
      }
      let updated = await resources.update(r.id, { progress: Math.max(r.progress, reached), status: r.status === "want" || r.status === "dropped" ? "active" : r.status, startedAt: r.startedAt ?? dayToIso(date) });
      if (reached >= r.total && r.status !== "done") updated = await service.setStatus(updated, "done");
      const habitError = await service.syncHabit(date);
      return { book: normalizeResource(updated), habitError };
    },

    /**
     * Time from the calendar's timer for a book becomes a reading session that
     * points to the entry (once per entry). Pages can be added afterwards.
     */
    async onTimeTracked(entryId: string, minutes: number, ref: { type: string; id: string } | null, date = localDate()) {
      if (ref?.type === "skill" && minutes > 0) {
        const k = await skills.get(ref.id);
        if (!k || k.deletedAt || (await sessions.list((x) => x.entryId === entryId)).length) return;
        await sessions.create({ resourceId: null, skillId: k.id, date, minutes, units: 0, note: "", learned: "", entryId });
        return;
      }
      if (ref?.type !== "resource" || minutes <= 0) return;
      const r = await resources.get(ref.id);
      if (!r || r.deletedAt) return;
      if ((await sessions.list((x) => x.entryId === entryId)).length) return;
      await sessions.create({ resourceId: r.id, skillId: null, date, minutes, units: 0, toUnit: r.progress, note: "", entryId });
      await service.syncHabit(date);
    },

    /**
     * The linked reading habit gets the day's reading through its own record
     * (habits_log): done for a yes/no habit, the day's pages or minutes otherwise.
     */
    async syncHabit(date: string): Promise<string | undefined> {
      const s = await service.getSettings();
      if (!s.habitId) return undefined;
      try {
        const habits = await ctx.runTool<{ id: string; measure: string; unit?: string }[]>("habits_overview", {});
        const h = habits.find((x) => x.id === s.habitId);
        if (!h) return "العادة المرتبطة غير موجودة";
        const day = (await sessions.list((x) => x.date === date && !!x.resourceId));
        const pages = day.reduce((t, x) => t + x.units, 0), mins = day.reduce((t, x) => t + x.minutes, 0);
        if (h.measure === "binary") await ctx.runTool("habits_log", { habitId: h.id, date, status: "done" });
        else if (h.measure === "duration") { if (mins > 0) await ctx.runTool("habits_log", { habitId: h.id, date, value: mins }); }
        else if (pages > 0) await ctx.runTool("habits_log", { habitId: h.id, date, value: pages });
        return undefined;
      } catch (e) {
        return e instanceof Error ? e.message : "تعذّر تسجيل العادة المرتبطة";
      }
    },
    updateSessionNote: (id: string, note: string) => sessions.update(id, { note: note.slice(0, 2000) }),
    removeSession: (id: string) => sessions.remove(id),
    removeHighlight: (id: string) => highlights.remove(id),
    removeBook: (id: string) => resources.remove(id),

    /* ------------------------ news & knowledge (ADR-0021) ------------------------ */
    interests, sources,
    listInterests: async () => (await interests.list()).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "ar")),
    async saveInterest(input: { id?: string; name: string }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم الاهتمام");
      if ((await interests.list((i) => i.name === name && i.id !== input.id)).length) throw new Error("هذا الاهتمام موجود");
      return input.id ? interests.update(input.id, { name }) : interests.create({ name, order: (await interests.list()).length });
    },
    /** Adds the suggested interests that are missing — never duplicates. */
    async addSuggestedInterests() {
      const have = await interests.list();
      let order = have.length;
      for (const name of SUGGESTED_INTERESTS) if (!have.some((i) => i.name === name)) await interests.create({ name, order: order++ });
    },
    /** Removes an interest; its sources and articles stay (only the tag goes). */
    async removeInterest(id: string) {
      for (const s of await sources.list((x) => x.interestIds.includes(id))) await sources.update(s.id, { interestIds: s.interestIds.filter((i) => i !== id) });
      for (const r of await resources.list((x) => !!x.interestIds?.includes(id))) await resources.update(r.id, { interestIds: r.interestIds!.filter((i) => i !== id) });
      await interests.remove(id);
    },

    listSources: async () => (await sources.list()).sort((a, b) => a.name.localeCompare(b.name, "ar")),
    async saveSource(input: { id?: string; name: string; url: string; feedUrl?: string; interestIds?: string[]; note?: string }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم المصدر");
      const url = input.url.trim(), feedUrl = (input.feedUrl ?? "").trim();
      if (!isHttp(url)) throw new Error("رابط الموقع يبدأ بـ https://");
      if (feedUrl && !isHttp(feedUrl)) throw new Error("رابط الخلاصة (RSS) يبدأ بـ https://");
      const known = new Set((await interests.list()).map((i) => i.id));
      const data = { name, url, feedUrl, interestIds: [...new Set(input.interestIds ?? [])].filter((i) => known.has(i)), note: (input.note ?? "").trim() };
      return input.id ? sources.update(input.id, data) : sources.create(data);
    },
    /** Removes a source; its saved articles stay (without a source). */
    async removeSource(id: string) {
      for (const r of await resources.list((x) => x.sourceId === id)) await resources.update(r.id, { sourceId: null });
      await sources.remove(id);
    },

    listArticles: async () => (await resources.list((r) => r.kind === "article")).map(normalizeArticle),
    /**
     * Saves an article link (a resource of kind "article": one list with the
     * rest of learning). The same address is never saved twice.
     */
    async saveArticle(input: { id?: string; title: string; url: string; sourceId?: string | null; publishedAt?: string | null; interestIds?: string[]; status?: "want" | "done"; favorite?: boolean; summary?: string }) {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب عنوان المقال");
      const url = input.url.trim();
      if (!isHttp(url)) throw new Error("رابط المقال يبدأ بـ https://");
      if (input.publishedAt && !isDayStr(input.publishedAt)) throw new Error("تاريخ النشر غير صالح");
      if (input.sourceId) { const src = await sources.get(input.sourceId); if (!src || src.deletedAt) throw new Error("المصدر غير موجود"); }
      const same = (await resources.list((r) => r.kind === "article" && r.url === url && r.id !== input.id))[0];
      if (same) return { article: normalizeArticle(same), existed: true };
      const known = new Set((await interests.list()).map((i) => i.id));
      const status = input.status ?? "want";
      const data = {
        title, url, sourceId: input.sourceId ?? null, publishedAt: input.publishedAt || null, interestIds: [...new Set(input.interestIds ?? [])].filter((i) => known.has(i)),
        status, finishedAt: status === "done" ? nowIso() : null, progress: status === "done" ? 1 : 0, ...(input.favorite !== undefined ? { favorite: input.favorite } : {}), ...(input.summary !== undefined ? { summary: input.summary.trim() } : {}),
      };
      if (input.id) return { article: normalizeArticle(await resources.update(input.id, data)), existed: false };
      const row = await resources.create({ kind: "article", author: "", total: 1, startedAt: null, rating: null, favorite: false, summary: "", benefits: [], ...data });
      return { article: normalizeArticle(row), existed: false };
    },
    setArticleStatus: (id: string, status: "want" | "done") => resources.update(id, { status, progress: status === "done" ? 1 : 0, finishedAt: status === "done" ? nowIso() : null }),
    async toggleFavorite(id: string) {
      const r = await resources.get(id);
      if (r) await resources.update(id, { favorite: !r.favorite });
    },
    /** A takeaway kept on the article (the same `benefits` list as books). */
    async addBenefit(id: string, text: string) {
      const t = text.trim();
      if (!t) throw new Error("اكتب الفائدة");
      const r = await resources.get(id);
      if (!r) throw new Error("المقال غير موجود");
      return resources.update(id, { benefits: [...(r.benefits ?? []), t] });
    },
    async removeBenefit(id: string, index: number) {
      const r = await resources.get(id);
      if (r) await resources.update(id, { benefits: (r.benefits ?? []).filter((_, i) => i !== index) });
    },

    async setStatus(r: Resource, status: Resource["status"]) {
      const patch: Partial<Resource> = { status };
      if (status === "active" && !r.startedAt) patch.startedAt = nowIso();
      if (status === "done") {
        patch.finishedAt = nowIso();
        patch.progress = r.total;
      }
      const updated = await resources.update(r.id, patch);
      if (status === "done" && r.status !== "done") await ctx.events.emit("learning.resource.finished", { resourceId: r.id, title: r.title, kind: r.kind });
      return updated;
    },

    /** Log a session on a resource; `reachedUnit` is where you stopped (e.g. page 162). */
    async logResourceSession(r: Resource, minutes: number, reachedUnit: number, date = localDate()) {
      const reached = Math.max(r.progress, Math.min(r.total, Math.round(reachedUnit)));
      await sessions.create({ resourceId: r.id, skillId: null, date, minutes: Math.max(0, minutes), units: reached - r.progress });
      await ctx.events.emit("learning.session.logged", { minutes, resourceId: r.id, skillId: null });
      const updated = await resources.update(r.id, { progress: reached, status: r.status === "want" ? "active" : r.status, startedAt: r.startedAt ?? nowIso() });
      if (reached >= r.total && r.status !== "done") return service.setStatus(updated, "done");
      return updated;
    },

    async logSkillSession(skill: Skill, minutes: number, date = localDate()) {
      await sessions.create({ resourceId: null, skillId: skill.id, date, minutes: Math.max(0, minutes), units: 0 });
      await ctx.events.emit("learning.session.logged", { minutes, resourceId: null, skillId: skill.id });
    },

    /* -------------------------------- skills -------------------------------- */
    listSkills: async () => (await skills.list()).map(normalizeSkill).sort((a, b) => Number(b.priority) - Number(a.priority) || a.name.localeCompare(b.name, "ar")),
    async getSkill(id: string) {
      const k = await skills.get(id);
      return k && !k.deletedAt ? normalizeSkill(k) : undefined;
    },
    /** Adds or edits a skill (the same rows as before; the old 1–5 level follows the mastery level). */
    async saveSkillFull(input: { id?: string; name: string; category?: string; current: Mastery; target?: Mastery | null; status?: SkillStatus; priority?: boolean; description?: string; nextStep?: string }) {
      const name = input.name.trim();
      if (!name) throw new Error("اكتب اسم المهارة");
      if (!MASTERY.includes(input.current) || (input.target && !MASTERY.includes(input.target))) throw new Error("مستوى غير صالح");
      if (input.target && masteryIndex(input.target) < masteryIndex(input.current)) throw new Error("المستوى المستهدف أقل من الحالي");
      const data = { name, category: (input.category ?? "").trim(), current: input.current, target: input.target ?? null, status: input.status ?? "active", priority: !!input.priority, description: (input.description ?? "").trim(), nextStep: (input.nextStep ?? "").trim(), level: [1, 3, 4, 5][masteryIndex(input.current)]! };
      if (input.id) { await skills.update(input.id, data); return (await service.getSkill(input.id))!; }
      return normalizeSkill(await skills.create({ ...data, fromLabel: "", toLabel: "", assessments: [], roadmap: [] }));
    },
    /** A self-assessment: kept in the skill's history and sets its current level. */
    async assess(skillId: string, level: Mastery, note = "", date = localDate()) {
      const k = await service.getSkill(skillId);
      if (!k) throw new Error("المهارة غير موجودة");
      if (!MASTERY.includes(level)) throw new Error("مستوى غير صالح");
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      await skills.update(skillId, { current: level, level: [1, 3, 4, 5][masteryIndex(level)]!, assessments: [...k.assessments, { date, level, note: note.trim() }] });
      return (await service.getSkill(skillId))!;
    },
    /** Replaces the roadmap (stages and topics, in order). Topic states are kept by id. */
    async saveRoadmap(skillId: string, stages: { id?: string; title: string; topics: { id?: string; title: string; done?: boolean; doneAt?: string | null }[] }[]) {
      const k = await service.getSkill(skillId);
      if (!k) throw new Error("المهارة غير موجودة");
      const clean: RoadmapStage[] = stages.filter((st) => st.title.trim()).map((st) => ({
        id: st.id ?? uuidv7(), title: st.title.trim(),
        topics: st.topics.filter((t) => t.title.trim()).map((t) => ({ id: t.id ?? uuidv7(), title: t.title.trim(), done: !!t.done, doneAt: t.done ? t.doneAt ?? localDate() : null })),
      }));
      await skills.update(skillId, { roadmap: clean });
      return (await service.getSkill(skillId))!;
    },
    async toggleTopic(skillId: string, topicId: string, date = localDate()) {
      const k = await service.getSkill(skillId);
      if (!k) throw new Error("المهارة غير موجودة");
      await skills.update(skillId, { roadmap: k.roadmap.map((st) => ({ ...st, topics: st.topics.map((t) => (t.id === topicId ? { ...t, done: !t.done, doneAt: t.done ? null : date } : t)) })) });
      return (await service.getSkill(skillId))!;
    },
    removeSkill: (id: string) => skills.remove(id),

    /** A learning session on a skill: minutes, notes, what was learned; with `time`, one calendar entry (the session points to it). */
    async logSkill(skillId: string, input: { minutes: number; date?: string; note?: string; learned?: string; time?: { start: string } }) {
      const k = await skills.get(skillId);
      if (!k || k.deletedAt) throw new Error("المهارة غير موجودة");
      const date = input.date ?? localDate();
      if (!isDay(date)) throw new Error("التاريخ غير صالح");
      const minutes = Math.round(input.minutes);
      if (!(minutes >= 0 && minutes <= 1440)) throw new Error("المدة غير صالحة");
      const extra = { note: (input.note ?? "").trim(), learned: (input.learned ?? "").trim() };
      if (input.time && minutes > 0) {
        const [h, m] = input.time.start.split(":").map(Number);
        const start = h! * 60 + m!, end = Math.min(1439, start + minutes);
        const hh = (x: number) => `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
        const entry = await ctx.runTool<{ id: string }>("calendar_log_time", { title: k.name, date, start: hh(start), end: hh(end), refType: "skill", refId: k.id, category: "learning" });
        const made = (await sessions.list((x) => x.entryId === entry.id))[0];
        return made ? sessions.update(made.id, { date, ...extra }) : sessions.create({ resourceId: null, skillId: k.id, date, minutes, units: 0, entryId: entry.id, ...extra });
      }
      const row = await sessions.create({ resourceId: null, skillId: k.id, date, minutes, units: 0, entryId: null, ...extra });
      await ctx.events.emit("learning.session.logged", { minutes, resourceId: null, skillId: k.id });
      return row;
    },

    /** A resource (course, book, video, article, link) for one or more skills — the same resources table. */
    async saveSkillResource(input: { id?: string; kind: ResourceKind; title: string; author?: string; url?: string; total?: number; skillIds: string[] }) {
      const title = input.title.trim();
      if (!title) throw new Error("اكتب عنوان المورد");
      const url = (input.url ?? "").trim();
      if (url && !/^https?:\/\/\S+$/i.test(url)) throw new Error("الرابط يبدأ بـ https://");
      const data = { kind: input.kind, title, author: (input.author ?? "").trim(), url, total: Math.max(1, Math.round(input.total ?? 1)), skillIds: [...new Set(input.skillIds)] };
      return input.id ? resources.update(input.id, data) : resources.create({ ...data, progress: 0, status: "want", startedAt: null, finishedAt: null, rating: null });
    },
    /** Adds/removes a skill on an existing resource (a book from the library, a course…). */
    async toggleResourceSkill(resourceId: string, skillId: string) {
      const r = await resources.get(resourceId);
      if (!r) throw new Error("المورد غير موجود");
      const ids = r.skillIds ?? [];
      return resources.update(resourceId, { skillIds: ids.includes(skillId) ? ids.filter((x) => x !== skillId) : [...ids, skillId] });
    },

    saveSkill: (input: { id?: string; name: string; level: number; fromLabel: string; toLabel: string; nextStep: string }) =>
      input.id ? skills.update(input.id, input) : skills.create({ ...input, level: Math.min(5, Math.max(1, input.level)) }),

    addHighlight: (resourceId: string, text: string, page: number | null) => highlights.create({ resourceId, text: text.trim(), page }),

    async getSettings(): Promise<LearningSettings> {
      return { id: "settings", yearlyBooks: 12, areaId: null, habitId: null, ...((await settings.get("settings")) ?? {}) };
    },
    saveSettings: (patch: Partial<Omit<LearningSettings, "id">>) => service.getSettings().then((s) => settings.put({ ...s, ...patch })),
  };
  return service;
}

export type LearningService = ReturnType<typeof createLearningService>;

export function minutesIn(sessions: Session[], from: string, to: string, filter?: (s: Session) => boolean) {
  return sessions.filter((s) => s.date >= from && s.date <= to && (!filter || filter(s))).reduce((sum, s) => sum + s.minutes, 0);
}

export function booksFinishedIn(resources: Resource[], year: string) {
  return resources.filter((r) => r.kind === "book" && r.status === "done" && r.finishedAt && localDate(new Date(r.finishedAt)).startsWith(year));
}

/**
 * Books still needed per remaining week to hit the yearly target
 * (null when already reached).
 */
export function readingPace(finished: number, target: number, today: string): { remaining: number; weeksLeft: number; perWeek: number } | null {
  const remaining = target - finished;
  if (remaining <= 0) return null;
  const end = new Date(`${today.slice(0, 4)}-12-31T12:00:00Z`).getTime();
  const weeksLeft = Math.max(1, Math.ceil((end - new Date(`${today}T12:00:00Z`).getTime()) / (7 * 86_400_000)));
  return { remaining, weeksLeft, perWeek: Math.round((remaining / weeksLeft) * 10) / 10 };
}

/* ------------------------------- library views ------------------------------ */
export interface LibraryFilter { q: string; status: ReadingStatus | ""; category: string; language: string }
export function filterBooks(books: Book[], f: LibraryFilter): Book[] {
  return books.filter((b) => (!f.status || b.status === f.status) && (!f.category || b.category === f.category) && (!f.language || b.language === f.language) && (!f.q.trim() || matchesSearch(`${b.title} ${b.author} ${b.category}`, f.q)));
}
export const distinct = (books: Book[], key: "category" | "language") => [...new Set(books.map((b) => b[key]).filter(Boolean))].sort((a, b) => a.localeCompare(b, "ar"));

/** The numbers of the library overview — from the books and sessions only. */
export function libraryStats(books: Book[], sessions: Session[], target: number, today: string) {
  const ids = new Set(books.map((b) => b.id));
  const reading = sessions.filter((s) => s.resourceId && ids.has(s.resourceId));
  const inRange = (from: string) => reading.filter((s) => s.date >= from && s.date <= today);
  const month = inRange(`${today.slice(0, 7)}-01`), week = inRange(addDays(today, -6));
  const year = today.slice(0, 4);
  const finishedThisYear = books.filter((b) => b.status === "done" && isoDay(b.finishedAt)?.startsWith(year)).length;
  return {
    reading: books.filter((b) => b.status === "active").length,
    want: books.filter((b) => b.status === "want").length,
    done: books.filter((b) => b.status === "done").length,
    finishedThisYear, target, pace: readingPace(finishedThisYear, target, today),
    pagesMonth: month.reduce((t, s) => t + s.units, 0),
    minutesWeek: week.reduce((t, s) => t + s.minutes, 0),
    sessionsWeek: week.length,
  };
}

/** Deterministic cover colour from the title. */
export function coverHue(title: string): number {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}
