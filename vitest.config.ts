import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "modules/*/src/**/*.test.ts", "apps/web/src/**/*.test.ts"],
    setupFiles: ["fake-indexeddb/auto"],
    environment: "node",
  },
});
