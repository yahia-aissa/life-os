import type { Kernel } from "@life-os/kernel";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { supabase, watchAccount, type Account } from "./client";
import { isBackdated, planApply, stamp, toCloud, type CloudRow } from "./merge";

/**
 * Two-way sync between this device's database (IndexedDB, always the one the
 * app reads) and the user's rows in Supabase.
 *  - push: rows changed since the last push (a local-clock watermark), in batches;
 *    the server keeps a row only if it is newer than what it has.
 *  - pull: rows the server changed since our cursor (server clock, with a
 *    minute of overlap), merged newest-wins.
 *  - live: a realtime subscription pulls as soon as another device writes.
 * Links are the only rows ever hard-deleted, so deletions are sent as tombstones.
 */

/** Never leaves the device: holds the assistant's API key. */
const EXCLUDED = new Set(["assistant_settings"]);
const SETTINGS_TABLE = "_settings";
const BATCH = 300;

/* ---------------- status ---------------- */
export type SyncStatus = "off" | "signed-out" | "syncing" | "synced" | "offline" | "error";
let status: SyncStatus = "off";
let lastSyncAt: string | null = null;
const listeners = new Set<() => void>();
const setStatus = (s: SyncStatus) => {
  status = s;
  if (s === "synced") lastSyncAt = new Date().toISOString();
  listeners.forEach((l) => l());
};
export function useSyncStatus(): { status: SyncStatus; lastSyncAt: string | null } {
  const key = useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l); },
    () => `${status}|${lastSyncAt ?? ""}`,
  );
  const [s, at] = key.split("|");
  return { status: s as SyncStatus, lastSyncAt: at || null };
}

/* ---------------- settings that follow the user (not tables) ---------------- */
export interface SyncedSetting {
  id: string;
  read(): { value: unknown; updatedAt: string } | null;
  write(value: unknown, updatedAt: string): void;
  subscribe(listener: () => void): () => void;
}
const settings = new Map<string, SyncedSetting>();
export function registerSyncedSetting(s: SyncedSetting) {
  settings.set(s.id, s);
  s.subscribe(() => engine?.schedulePush());
}

/* ---------------- full upload ---------------- */
// Set when rows arrive with old stamps (a restored backup), and once per
// device for data written before this rule existed. Kept in localStorage so
// it survives closing the window or signing in later; cleared only after a
// full upload succeeds.
const FULL_KEY = "lifeos.sync.full";
const FULL_ONCE_KEY = "lifeos.sync.fullOnce.v1";
let lastFullMark = 0;
function requestFullUpload() {
  const now = Date.now();
  if (now - lastFullMark < 1_000) return; // a restore writes thousands of rows
  lastFullMark = now;
  try { localStorage.setItem(FULL_KEY, String(now)); } catch { /* memory only */ }
}
function fullUploadMark(): string | null {
  try { return localStorage.getItem(FULL_KEY); } catch { return null; }
}
try {
  if (!localStorage.getItem(FULL_ONCE_KEY)) {
    localStorage.setItem(FULL_ONCE_KEY, "1");
    localStorage.setItem(FULL_KEY, String(Date.now()));
  }
} catch { /* memory only */ }

/* ---------------- engine ---------------- */
interface Engine { schedulePush(): void; syncNow(): Promise<void>; stop(): void }
let engine: Engine | null = null;
let applying = false;

export function syncNow() {
  return engine?.syncNow() ?? Promise.resolve();
}

export function startSync(kernel: Kernel) {
  type AnyTable = Kernel["db"]["tables"][number];
  const tables = new Map<string, AnyTable>(kernel.db.tables.filter((t) => !EXCLUDED.has(t.name)).map((t) => [t.name, t]));
  const tombstones = new Map<string, CloudRowInput>(); // links removed here, not yet pushed
  let pushTimer: ReturnType<typeof setTimeout> | undefined;

  // local changes → push soon (ignored while we apply the server's rows)
  for (const [name, table] of tables) {
    table.hook("creating", (_key: unknown, obj: unknown) => {
      if (applying) return;
      if (isBackdated(obj as Record<string, unknown>)) requestFullUpload();
      engine?.schedulePush();
    });
    table.hook("updating", (mods: unknown, _key: unknown, obj: unknown) => {
      if (applying) return;
      if (isBackdated({ ...(obj as Record<string, unknown>), ...(mods as Record<string, unknown>) })) requestFullUpload();
      engine?.schedulePush();
    });
    table.hook("deleting", (id: unknown, obj: unknown) => {
      if (applying || !obj) return;
      const row = obj as Record<string, unknown>;
      tombstones.set(`${name}:${String(id)}`, { ...toCloud(name, row, true), updated_at: new Date().toISOString() });
      engine?.schedulePush();
    });
  }

  void watchAccount((account) => {
    engine?.stop();
    engine = null;
    if (!account) return setStatus("signed-out");
    engine = run(account);
  });

  function run(account: Account): Engine {
    const stateKey = `lifeos.sync.${account.id}`;
    const load = (): { cursor: string | null; pushedAt: number } => {
      try { return { cursor: null, pushedAt: 0, ...JSON.parse(localStorage.getItem(stateKey) ?? "{}") }; } catch { return { cursor: null, pushedAt: 0 }; }
    };
    const state = load();
    const save = () => { try { localStorage.setItem(stateKey, JSON.stringify(state)); } catch { /* memory only */ } };
    let stopped = false;
    let channel: RealtimeChannel | null = null;
    let busy: Promise<void> | null = null;
    let pending = false;
    let pullTimer: ReturnType<typeof setTimeout> | undefined;

    const pull = async (sb: SupabaseClient) => {
      // a full upload also re-reads everything, so both sides end up with the newest of each row
      const from = state.cursor && !fullUploadMark() ? new Date(Date.parse(state.cursor) - 60_000).toISOString() : "1970-01-01T00:00:00Z";
      let cursor = from;
      let newest = state.cursor;
      for (;;) {
        const { data, error } = await sb
          .from("records")
          .select("tbl,id,data,updated_at,deleted,server_updated_at")
          .gt("server_updated_at", cursor)
          .order("server_updated_at", { ascending: true })
          .limit(1000);
        if (error) throw error;
        const rows = (data ?? []) as CloudRow[];
        await apply(rows);
        if (rows.length) {
          cursor = rows[rows.length - 1]!.server_updated_at;
          if (!newest || cursor > newest) newest = cursor;
        }
        if (rows.length < 1000 || stopped) break;
      }
      state.cursor = newest;
      save();
    };

    const apply = async (rows: CloudRow[]) => {
      const byTable = new Map<string, CloudRow[]>();
      for (const r of rows) byTable.set(r.tbl, [...(byTable.get(r.tbl) ?? []), r]);
      for (const [tbl, list] of byTable) {
        if (tbl === SETTINGS_TABLE) {
          for (const r of list) {
            const s = settings.get(r.id);
            const mine = s?.read();
            if (s && (!mine || mine.updatedAt < r.updated_at)) s.write(r.data.value, r.updated_at);
          }
          continue;
        }
        const table = tables.get(tbl);
        if (!table) continue; // a module this device doesn't have
        const local = await table.bulkGet(list.map((r) => r.id));
        const { put, remove } = planApply(list, local);
        if (!put.length && !remove.length) continue;
        applying = true;
        try {
          await kernel.db.transaction("rw", table, async () => {
            if (put.length) await table.bulkPut(put);
            if (remove.length) await table.bulkDelete(remove);
          });
        } finally {
          applying = false;
        }
      }
    };

    const push = async (sb: SupabaseClient) => {
      const started = Date.now();
      const full = fullUploadMark();
      // "" sorts before every stamp: a full upload sends every row
      const since = full ? "" : new Date(Math.max(0, state.pushedAt - 5_000)).toISOString();
      const out: CloudRowInput[] = [...tombstones.values()];
      const sentTombs = [...tombstones.keys()];
      for (const [name, table] of tables) {
        const rows = await table.filter((r: Record<string, unknown>) => {
          const s = stamp(r);
          return !s || s > since;
        }).toArray();
        for (const r of rows) out.push(toCloud(name, r));
      }
      for (const s of settings.values()) {
        const v = s.read();
        if (v && v.updatedAt > since) out.push({ tbl: SETTINGS_TABLE, id: s.id, data: { value: v.value }, updated_at: v.updatedAt, deleted: false });
      }
      for (let i = 0; i < out.length; i += BATCH) {
        const { error } = await sb.rpc("push_records", { rows: out.slice(i, i + BATCH) });
        if (error) throw error;
      }
      sentTombs.forEach((k) => tombstones.delete(k));
      state.pushedAt = started;
      save();
      // clear only if no newer restore asked again while we were uploading
      if (full && fullUploadMark() === full) {
        try { localStorage.removeItem(FULL_KEY); } catch { /* memory only */ }
      }
    };

    const cycle = (asked: "both" | "push" | "pull") => {
      if (busy) { pending = true; return busy; }
      const what = fullUploadMark() ? "both" : asked;
      busy = (async () => {
        try {
          if (!navigator.onLine) return setStatus("offline");
          setStatus("syncing");
          const sb = await supabase();
          if (what !== "push") await pull(sb);
          if (what !== "pull") await push(sb);
          if (!stopped) setStatus("synced");
        } catch (error) {
          console.error("[sync]", error);
          if (!stopped) setStatus(navigator.onLine ? "error" : "offline");
        } finally {
          busy = null;
          if (pending && !stopped) { pending = false; void cycle("both"); }
        }
      })();
      return busy;
    };

    const schedulePull = () => { clearTimeout(pullTimer); pullTimer = setTimeout(() => void cycle("pull"), 1_200); };
    const onVisible = () => document.visibilityState === "visible" && void cycle("both");
    const onOnline = () => void cycle("both");
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", onOnline);
    const every = setInterval(() => void cycle("both"), 5 * 60_000);

    // first: everything from the server, then everything changed here
    void cycle("both").then(async () => {
      if (stopped) return;
      const sb = await supabase();
      channel = sb
        .channel(`records-${account.id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "records", filter: `user_id=eq.${account.id}` }, schedulePull)
        .subscribe();
    });

    return {
      schedulePush() {
        clearTimeout(pushTimer);
        pushTimer = setTimeout(() => void cycle("push"), 2_000);
      },
      syncNow: () => cycle("both") ?? Promise.resolve(),
      stop() {
        stopped = true;
        clearInterval(every);
        clearTimeout(pullTimer);
        clearTimeout(pushTimer);
        document.removeEventListener("visibilitychange", onVisible);
        window.removeEventListener("online", onOnline);
        if (channel) void supabase().then((sb) => sb.removeChannel(channel!));
      },
    };
  }
}

type CloudRowInput = Omit<CloudRow, "server_updated_at">;
