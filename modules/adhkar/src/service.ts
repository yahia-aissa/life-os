import { localDate, type ModuleContext } from "@life-os/kernel";
import { setById } from "./catalog";
import type { AdhkarSettings, Favorite, PersonalDua } from "./types";

const SETTINGS_ID = "settings";

/**
 * Adhkar (ADR-0015): favorites, personal duas and settings are this module's;
 * the narrated texts are read-only data; practice is recorded in the habits
 * module (one record per habit and day) — the module keeps no practice log.
 */
export function createAdhkarService(ctx: ModuleContext) {
  const favorites = ctx.repository<Favorite>("favorites", "adhkar-favorite");
  const duas = ctx.repository<PersonalDua>("duas", "adhkar-dua");
  const settings = ctx.repository<AdhkarSettings>("settings", "adhkar-settings");

  const service = {
    favorites, duas,
    async getSettings(): Promise<AdhkarSettings> {
      const s = await settings.get(SETTINGS_ID);
      return { id: SETTINGS_ID, createdAt: "", updatedAt: "", deletedAt: null, areaId: null, habits: {}, ...(s && !s.deletedAt ? s : {}) };
    },
    async saveSettings(patch: Partial<Pick<AdhkarSettings, "areaId" | "habits">>) {
      if (patch.habits) for (const k of Object.keys(patch.habits)) if (!setById(k)) throw new Error("مجموعة أذكار غير معروفة");
      if (await settings.get(SETTINGS_ID)) return settings.update(SETTINGS_ID, patch);
      const now = new Date().toISOString();
      await settings.table.put({ id: SETTINGS_ID, createdAt: now, updatedAt: now, deletedAt: null, areaId: null, habits: {}, ...patch } as AdhkarSettings);
      return service.getSettings();
    },

    listFavorites: async () => (await favorites.list()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)).map((f) => f.ref),
    /** Stars or un-stars an item (one row per item, never two). */
    async toggleFavorite(ref: string) {
      const rows = await favorites.list((f) => f.ref === ref);
      if (rows.length) { for (const r of rows) await favorites.remove(r.id); return false; }
      await favorites.create({ ref });
      return true;
    },

    listDuas: async () => (await duas.list()).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    async saveDua(input: { id?: string; title: string; text: string; topic?: string; note?: string }) {
      const text = input.text.trim();
      if (!text) throw new Error("اكتب نص الدعاء");
      const data = { title: input.title.trim() || text.slice(0, 40), text: text.slice(0, 4000), topic: (input.topic ?? "").trim(), note: (input.note ?? "").trim() };
      return input.id ? duas.update(input.id, data) : duas.create(data);
    },
    async removeDua(id: string) {
      await duas.remove(id);
      for (const f of await favorites.list((x) => x.ref === `personal:${id}`)) await favorites.remove(f.id);
    },

    /**
     * A whole set was read: the linked habit (if any) is marked practiced for
     * the day through the habits module — the one practice record.
     */
    async completeSet(setId: string, date = localDate()): Promise<{ habitLogged: boolean; error?: string }> {
      if (!setById(setId)) throw new Error("مجموعة أذكار غير معروفة");
      await ctx.events.emit("adhkar.set.completed", { setId, date });
      const habitId = (await service.getSettings()).habits[setId];
      if (!habitId) return { habitLogged: false };
      try {
        await ctx.runTool("habits_log", { habitId, date, status: "done" });
        return { habitLogged: true };
      } catch (e) {
        return { habitLogged: false, error: e instanceof Error ? e.message : "تعذّر تسجيل العادة المرتبطة" };
      }
    },
  };
  return service;
}
export type AdhkarService = ReturnType<typeof createAdhkarService>;
