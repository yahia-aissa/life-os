import Dexie from "dexie";

/**
 * Local-first storage (IndexedDB via Dexie).
 *
 * The schema is assembled at boot from the kernel + every installed module.
 * We open the existing database, compare its schema with the desired one and
 * bump the version only when something changed. Tables of modules that are no
 * longer installed are kept, so disabling a module never destroys data.
 *
 * Sync with the server (Supabase/PowerSync) will plug in behind this layer —
 * see docs/adr/0003-local-first-storage.md.
 */
export type Schema = Record<string, string>;

function normalizeSchema(spec: string): string {
  const [primary = "", ...indexes] = spec.split(",").map((s) => s.trim()).filter(Boolean);
  return [primary, ...indexes.sort()].join(",");
}

async function readExisting(name: string): Promise<{ version: number; schema: Schema } | null> {
  if (!(await Dexie.exists(name))) return null;
  const probe = new Dexie(name);
  try {
    await probe.open();
    const schema: Schema = {};
    for (const table of probe.tables) {
      schema[table.name] = [
        table.schema.primKey.src,
        ...table.schema.indexes.map((i) => i.src),
      ].join(",");
    }
    return { version: probe.verno, schema };
  } finally {
    probe.close();
  }
}

export async function openDatabase(name: string, desired: Schema): Promise<Dexie> {
  const existing = await readExisting(name);

  let version = 1;
  let schema: Schema = { ...desired };

  if (existing) {
    // keep tables we don't know about (uninstalled modules)
    schema = { ...existing.schema, ...desired };
    const changed =
      Object.keys(schema).length !== Object.keys(existing.schema).length ||
      Object.entries(schema).some(
        ([table, spec]) =>
          normalizeSchema(spec) !== normalizeSchema(existing.schema[table] ?? ""),
      );
    version = changed ? Math.floor(existing.version) + 1 : existing.version;
  }

  const db = new Dexie(name);
  db.version(version).stores(schema);
  await db.open();
  return db;
}
