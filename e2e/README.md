# Browser scenarios (E2E)

Real-browser checks of each area of the app (Playwright, Chromium). They were run by hand during
development; they now live here (AUD-11).

```bash
pnpm dev          # in one terminal
pnpm e2e          # all scenarios, or: pnpm e2e habits vocal
```

- `E2E_BASE` — app address (default `http://localhost:5173`); `E2E_OUT` — where failure screenshots go (default `e2e/.out`).
- Each scenario uses a fresh browser profile (empty local database).
- `habits` and `calendar` fix the clock to 2026-12-13 (their dates are written for that week).
- Not run in CI yet: it needs a running app and a browser; `pnpm verify` stays the required gate.
