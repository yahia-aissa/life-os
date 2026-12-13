# Audit tools (phase A of the system audit — see docs/SYSTEM_AUDIT.md)

Isolated: in-memory database (Vitest + fake-indexeddb) or a fresh browser profile. They never touch real data.

- `npx vitest run --config audit/vitest.audit.config.ts` — integration scenarios, backup, engine timings.
- With `pnpm dev` running: `node audit/browser/audit-crawl.cjs` (empty) or `node audit/browser/audit-crawl.cjs seed` (large dataset),
  `node audit/browser/audit-today.cjs` (interaction timings), `node audit/browser/audit-phone.cjs` (phone overflow, light/dark).

Some tests record today's behaviour of a known finding (e.g. AUD-01); they change when the finding is fixed.
