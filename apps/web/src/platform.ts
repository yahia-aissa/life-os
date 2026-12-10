/**
 * Access to claude.ai page capabilities (db, user, downloads, sample…) when
 * the app runs as a hosted page. Everything degrades to `null` elsewhere.
 */
type ClaudeHost = { use(name: string): Promise<unknown> };

/** Built with `pnpm build:hosted` for publishing as a claude.ai page. */
export const HOSTED = import.meta.env.MODE === "hosted";

/** Built with `pnpm build:pwa`: the standalone web app (own link, installable, cloud sync). */
export const PWA = import.meta.env.MODE === "pwa";

export function host(): ClaudeHost | null {
  const c = (window as unknown as { claude?: ClaudeHost }).claude;
  return c && typeof c.use === "function" ? c : null;
}

export async function useCapability<T>(name: string): Promise<T | null> {
  const h = host();
  if (!h) return null;
  try {
    return ((await h.use(name)) as T | null) ?? null;
  } catch {
    return null;
  }
}

export interface Downloads {
  save(file: { filename: string; data: string | Blob }): Promise<unknown>;
}

/** Save a file: platform downloads when hosted, a normal browser download otherwise. */
export async function saveFile(filename: string, text: string, type = "application/json"): Promise<boolean> {
  const downloads = await useCapability<Downloads>("downloads");
  if (downloads) {
    try {
      await downloads.save({ filename, data: new Blob([text], { type }) });
      return true;
    } catch {
      return false;
    }
  }
  if (host()) return false; // hosted but downloads unavailable
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
