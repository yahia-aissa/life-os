import { uuidv7, type ModuleContext } from "@life-os/kernel";
import { STATEMENT_ID, type LifeValue, type VisionStatement } from "./types";

export type StatementPatch = Partial<Pick<VisionStatement, "mission" | "vision" | "values">>;

export const EMPTY_STATEMENT = { mission: "", vision: "", values: [] as LifeValue[] };

/** Adds a value unless one with the same name exists (names are trimmed). */
export function addValue(values: LifeValue[], name: string, meaning = ""): LifeValue[] {
  const n = name.trim();
  if (!n || values.some((v) => v.name === n)) return values;
  return [...values, { id: uuidv7(), name: n, meaning: meaning.trim() }];
}

export function createVisionService(ctx: ModuleContext) {
  const statements = ctx.repository<VisionStatement>("statements", "vision-statement");

  const get = async () => {
    const row = await statements.get(STATEMENT_ID);
    return row && !row.deletedAt ? row : undefined;
  };

  return {
    statements,
    get,

    /** Create-or-update the single statement row. Unchanged values are not written. */
    async save(patch: StatementPatch): Promise<VisionStatement> {
      const clean: StatementPatch = { ...patch };
      if (clean.mission !== undefined) clean.mission = clean.mission.trim();
      if (clean.vision !== undefined) clean.vision = clean.vision.trim();
      const existing = await statements.get(STATEMENT_ID);
      let row: VisionStatement;
      if (!existing) {
        row = await statements.create({ id: STATEMENT_ID, ...EMPTY_STATEMENT, ...clean });
      } else {
        const changed = (Object.keys(clean) as (keyof StatementPatch)[]).some((k) => JSON.stringify(existing[k]) !== JSON.stringify(clean[k]));
        if (!changed && !existing.deletedAt) return existing;
        if (existing.deletedAt) await statements.restore(STATEMENT_ID);
        row = await statements.update(STATEMENT_ID, clean);
      }
      await ctx.events.emit("vision.statement.saved", { mission: row.mission });
      return row;
    },

    async addValue(name: string, meaning = "") {
      const current = (await get())?.values ?? [];
      const next = addValue(current, name, meaning);
      return next === current ? undefined : this.save({ values: next });
    },

    async removeValue(id: string) {
      const current = (await get())?.values ?? [];
      return this.save({ values: current.filter((v) => v.id !== id) });
    },
  };
}

export type VisionService = ReturnType<typeof createVisionService>;
