import { exportBackup, importBackup, type Backup, type Kernel } from "@life-os/kernel";
import { useSyncExternalStore } from "react";
import { useCapability } from "./platform";

/**
 * Cloud mirror for the hosted app.
 *
 * IndexedDB stays the primary store (fast, offline). When the app runs as a
 * claude.ai page, every change is also written — debounced, table by table —
 * to the viewer's private `db` space (`data/users/<id>/…`, readable by nobody
 * else). On start, and whenever another device saves, the mirror is merged
 * back in (newer `updatedAt` wins per row), so data survives a cleared
 * browser and follows the user across devices.
 *
 * Safety rule: nothing is ever written before a successful, non-cached read
 * of what is already stored.
 */

type Status = "off" | "connecting" | "synced" | "saving" | "error";
const CHUNK = 120_000; // characters per document
/** Tables never mirrored (secrets / device-only) */
const EXCLUDED = new Set(["assistant_settings"]);

let status: Status = "off";
let lastSavedAt: string | null = null;
const listeners = new Set<() => void>();
const setStatus = (s: Status) => {
  status = s;
  listeners.forEach((l) => l());
};

export function useMirrorStatus() {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => `${status}|${lastSavedAt ?? ""}`,
  ).split("|") as [Status, string];
}

interface Snap { exists: boolean; data(): Record<string, unknown>; metadata?: { fromCache?: boolean } }
interface DocRef { get(): Promise<Snap>; set(v: Record<string, unknown>): Promise<void>; delete(): Promise<void>; onSnapshot(cb: (s: Snap) => void, err?: (e: unknown) => void): () => void }
interface Db { collection(path: string): { doc(id: string): DocRef } }
interface User { id(): Promise<string> }

const deviceId = (() => {
  try {
    const k = "life-os:device";
    const v = localStorage.getItem(k) ?? crypto.randomUUID();
    localStorage.setItem(k, v);
    return v;
  } catch {
    return crypto.randomUUID();
  }
})();

export async function startCloudMirror(kernel: Kernel): Promise<void> {
  const [db, user] = await Promise.all([useCapability<Db>("db"), useCapability<User>("user")]);
  if (!db || !user) return setStatus("off");
  setStatus("connecting");

  let col: ReturnType<Db["collection"]>;
  try {
    col = db.collection(`data/users/${await user.id()}`);
  } catch {
    return setStatus("error");
  }
  const meta = col.doc("mirror-meta");
  const pushed = new Map<string, string>(); // table → last JSON written
  let ready = false;
  let pushing = false;
  let again = false;
  let lastRemote = "";

  const pull = async (): Promise<boolean> => {
    const snap = await meta.get();
    if (snap.metadata?.fromCache) return false; // not authoritative
    if (!snap.exists) return true; // nothing stored yet
    const m = snap.data() as { tables: Record<string, number>; savedAt: string };
    lastRemote = m.savedAt;
    const tables: Backup["tables"] = {};
    for (const [name, chunks] of Object.entries(m.tables)) {
      let json = "";
      for (let i = 0; i < chunks; i++) {
        const part = await col.doc(`mirror-${name}-${i}`).get();
        json += part.exists ? String(part.data().json ?? "") : "";
      }
      try {
        tables[name] = JSON.parse(json || "[]");
        pushed.set(name, json);
      } catch {
        /* a half-written table is skipped; the next push repairs it */
      }
    }
    await importBackup(kernel.db, { format: "life-os-backup", version: 1, exportedAt: m.savedAt, tables }, "merge", { secrets: kernel.secretFields });
    return true;
  };

  const push = async () => {
    if (!ready) return;
    if (pushing) { again = true; return; }
    pushing = true;
    setStatus("saving");
    try {
      const backup = await exportBackup(kernel.db, { secrets: kernel.secretFields });
      const tables: Record<string, number> = {};
      for (const [name, rows] of Object.entries(backup.tables)) {
        if (EXCLUDED.has(name)) continue;
        const json = JSON.stringify(rows);
        const chunks = Math.max(1, Math.ceil(json.length / CHUNK));
        tables[name] = chunks;
        if (pushed.get(name) === json) continue;
        const before = Math.max(1, Math.ceil((pushed.get(name)?.length ?? 0) / CHUNK));
        for (let i = 0; i < chunks; i++) await col.doc(`mirror-${name}-${i}`).set({ json: json.slice(i * CHUNK, (i + 1) * CHUNK) });
        for (let i = chunks; i < before; i++) await col.doc(`mirror-${name}-${i}`).delete().catch(() => undefined);
        pushed.set(name, json);
      }
      lastRemote = new Date().toISOString();
      await meta.set({ tables, savedAt: lastRemote, device: deviceId });
      lastSavedAt = lastRemote;
      setStatus("synced");
    } catch (error) {
      console.error("[mirror] push failed", error);
      setStatus("error");
    } finally {
      pushing = false;
      if (again) { again = false; void push(); }
    }
  };

  // debounce local changes
  let timer: ReturnType<typeof setTimeout> | undefined;
  const schedule = () => { clearTimeout(timer); timer = setTimeout(() => void push(), 2500); };
  for (const table of kernel.db.tables) {
    if (EXCLUDED.has(table.name)) continue;
    table.hook("creating", () => { schedule(); });
    table.hook("updating", () => { schedule(); });
    table.hook("deleting", () => { schedule(); });
  }

  // first read, with a time limit; never write before it succeeds
  for (let attempt = 0; attempt < 5 && !ready; attempt++) {
    try {
      ready = await Promise.race([pull(), new Promise<boolean>((r) => setTimeout(() => r(false), 10_000))]);
    } catch (error) {
      console.error("[mirror] pull failed", error);
    }
    if (!ready) await new Promise((r) => setTimeout(r, 3000 * (attempt + 1)));
  }
  if (!ready) return setStatus("error");
  setStatus("synced");
  void push();

  // another device saved → merge its changes in
  meta.onSnapshot(
    (snap) => {
      if (!snap.exists || snap.metadata?.fromCache) return;
      const m = snap.data() as { savedAt: string; device: string };
      if (m.device !== deviceId && m.savedAt > lastRemote) void pull().catch(() => setStatus("error"));
    },
    () => setStatus("error"),
  );
}
