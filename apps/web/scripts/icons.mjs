// Writes the app icons (kept as base64 text in ./icons) into public/icons.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(join(root, "public/icons"), { recursive: true });
for (const f of readdirSync(join(root, "icons")).filter((n) => n.endsWith(".b64"))) {
  writeFileSync(join(root, "public/icons", f.replace(/\.b64$/, "")), Buffer.from(readFileSync(join(root, "icons", f), "utf8"), "base64"));
}
