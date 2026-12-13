import { defineConfig } from "vitest/config";
// Audit-only tests (phase A): real modules on an isolated in-memory database.
export default defineConfig({ test: { include: ["audit/**/*.audit.test.ts"], setupFiles: ["fake-indexeddb/auto"], environment: "node", testTimeout: 60000 } });
