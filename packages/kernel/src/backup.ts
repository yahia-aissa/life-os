import type Dexie from "dexie";

/**
 * Full-data backup and restore. Covers every table in the local database,
 * including tables of modules that are not installed anymore.
 */
export const BACKUP_FORMAT = "life-os-backup";
export const BACKUP_VERSION = 1;

export interface Backup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface ImportResult {
  /** rows written per table */
  written: Record<string, number>;
  /** tables in the file that don't exist in this install (skipped) */
  skippedTables: string[];
}

/**
 * Fields that never go into a backup file (e.g. an API key typed on this
 * device), by full table name — see `ModuleStorage.secretFields` and
 * `kernel.secretFields`. On import, the values already on this device are kept.
 */
export interface BackupOptions {
  secrets?: Record<string, string[]>;
}

const strip = (row: Record<string, unknown>, fields: string[]) => {
  const copy = { ...row };
  for (const f of fields) delete copy[f];
  return copy;
};

export async function exportBackup(db: Dexie, options: BackupOptions = {}): Promise<Backup> {
  const tables: Backup["tables"] = {};
  await db.transaction("r", db.tables, async () => {
    for (const table of db.tables) {
      const rows = (await table.toArray()) as Record<string, unknown>[];
      const secret = options.secrets?.[table.name];
      tables[table.name] = secret?.length ? rows.map((r) => strip(r, secret)) : rows;
    }
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: new Date().toISOString(), tables };
}

export function parseBackup(raw: unknown): Backup {
  const data = raw as Partial<Backup> | null;
  if (!data || data.format !== BACKUP_FORMAT) {
    throw new Error("الملف ليس نسخة احتياطية من نظام حياتي");
  }
  if (typeof data.version !== "number" || data.version > BACKUP_VERSION) {
    throw new Error("إصدار النسخة الاحتياطية أحدث من هذا التطبيق — حدّث التطبيق أولاً");
  }
  if (!data.tables || typeof data.tables !== "object") {
    throw new Error("النسخة الاحتياطية تالفة: لا توجد جداول");
  }
  for (const [name, rows] of Object.entries(data.tables)) {
    if (!Array.isArray(rows)) throw new Error(`النسخة الاحتياطية تالفة: الجدول ${name}`);
  }
  return data as Backup;
}

/**
 * merge   — keep everything; for the same id the row with the newer
 *           `updatedAt` (or `createdAt`) wins.
 * replace — wipe the tables present in the file, then load them.
 */
export async function importBackup(
  db: Dexie,
  backup: Backup,
  mode: "merge" | "replace" = "merge",
  options: BackupOptions = {},
): Promise<ImportResult> {
  const known = new Set(db.tables.map((t) => t.name));
  const result: ImportResult = { written: {}, skippedTables: [] };
  const targets = Object.keys(backup.tables).filter((name) => {
    if (known.has(name)) return true;
    result.skippedTables.push(name);
    return false;
  });

  if (targets.length === 0) return result;

  const stamp = (row: Record<string, unknown> | undefined) =>
    String(row?.updatedAt ?? row?.createdAt ?? row?.at ?? "");

  await db.transaction("rw", targets.map((n) => db.table(n)), async () => {
    for (const name of targets) {
      const table = db.table(name);
      let rows = backup.tables[name]!.filter((r) => r && typeof r.id === "string");
      // a file never carries secrets: keep the ones already on this device
      const secret = options.secrets?.[name];
      if (secret?.length) {
        const here = await table.bulkGet(rows.map((r) => r.id as string));
        rows = rows.map((r, i) => {
          const cur = here[i] as Record<string, unknown> | undefined;
          const kept = Object.fromEntries(secret.filter((f) => cur && cur[f] !== undefined).map((f) => [f, cur![f]]));
          return { ...strip(r, secret), ...kept };
        });
      }
      if (mode === "replace") {
        await table.clear();
        await table.bulkPut(rows);
        result.written[name] = rows.length;
        continue;
      }
      const existing = await table.bulkGet(rows.map((r) => r.id as string));
      const newer = rows.filter((row, i) => {
        const current = existing[i] as Record<string, unknown> | undefined;
        return !current || stamp(row) > stamp(current);
      });
      await table.bulkPut(newer);
      result.written[name] = newer.length;
    }
  });
  return result;
}

export async function tableCounts(db: Dexie): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of db.tables) counts[table.name] = await table.count();
  return counts;
}
