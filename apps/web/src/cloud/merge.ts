/**
 * Pure rules of cloud sync (tested): which version of a row wins, and what a
 * batch from the server changes locally.
 */

import { tableName, type ModuleManifest } from "@life-os/kernel";

/** Never leaves the device: holds the assistant's API key. */
const EXCLUDED = new Set(["assistant_settings"]);

/**
 * Tables that sync: every table except the excluded ones and those a module
 * keeps on the device (`storage.deviceOnly`, e.g. audio files — ADR-0018).
 */
export function syncedTableNames(names: string[], modules: readonly ModuleManifest[]): string[] {
  const deviceOnly = new Set(modules.flatMap((m) => (m.storage?.deviceOnly ?? []).map((t) => tableName(m.id, t))));
  return names.filter((n) => !EXCLUDED.has(n) && !deviceOnly.has(n));
}

/** A server row: one local database row, by table and id. */
export interface CloudRow {
  tbl: string;
  id: string;
  data: Record<string, unknown>;
  updated_at: string;
  deleted: boolean;
  server_updated_at: string;
}

/** When a row last changed: entities have updatedAt; links createdAt; activity `at`. */
export function stamp(row: Record<string, unknown> | undefined | null): string {
  if (!row) return "";
  const v = row.updatedAt ?? row.createdAt ?? row.at;
  return typeof v === "string" ? v : "";
}

const time = (iso: string) => {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
};

/**
 * For one table: given the server rows and the matching local rows (same
 * order, undefined when missing), what to write and what to remove locally.
 * Newest wins; a server tombstone removes a row that only existed as a hard
 * row (links), while soft-deleted entities simply arrive with deletedAt set.
 */
export function planApply(remote: CloudRow[], local: (Record<string, unknown> | undefined)[]) {
  const put: Record<string, unknown>[] = [];
  const remove: string[] = [];
  remote.forEach((r, i) => {
    const mine = local[i];
    const theirs = time(r.updated_at);
    if (mine && time(stamp(mine)) >= theirs) return; // ours is as new or newer
    if (r.deleted && r.data.deletedAt == null) {
      if (mine) remove.push(r.id);
      return;
    }
    put.push(r.data);
  });
  return { put, remove };
}

/**
 * A row written now but stamped well in the past: a restored backup, not an
 * edit. The usual "changed since the last push" watermark would skip it, so
 * such writes call for one full upload.
 */
export function isBackdated(row: Record<string, unknown> | undefined | null, now = Date.now(), slackMs = 10 * 60_000) {
  const s = stamp(row);
  return s !== "" && time(s) > 0 && time(s) < now - slackMs;
}

/** A local row as a server row (what push sends). */
export function toCloud(tbl: string, row: Record<string, unknown>, deleted = false) {
  const s = stamp(row) || new Date(0).toISOString();
  return { tbl, id: String(row.id), data: row, updated_at: s, deleted: deleted || row.deletedAt != null };
}
