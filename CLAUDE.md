# CLAUDE.md — Rules for AI agents working on Life OS

**Start here:** read `docs/HANDOFF.md` — current state, servers, and open items.

Life OS is a personal operating system (tasks, goals, habits, learning, notes,
reviews, analytics, AI assistant). Arabic-first, RTL, web + mobile, local-first.

## Commands
- `pnpm dev` — run the web app (http://localhost:5173)
- `pnpm test` — unit tests (Vitest, fake IndexedDB)
- `pnpm typecheck` — TypeScript across all packages
- `pnpm check:boundaries` — architectural boundary rules
- `pnpm verify` — everything above + production build. **Must pass before any commit.**

## Layout
```
packages/kernel   Module contract, registry, event bus, links, storage, repositories (framework-agnostic; React bindings in ./react)
packages/ui       Design system (Tailwind + RTL-safe components, icons)
modules/<name>    One feature area per package. modules/planning is the REFERENCE MODULE.
apps/web          App shell, router, module registration (src/modules.ts)
docs/             ARCHITECTURE.md, MVP.md, adr/
```

## Hard rules (CI enforces the first three)
1. **A module never imports another module.** Use kernel events (`ctx.events`),
   links (`ctx.links`), or a kernel-defined interface.
2. `packages/kernel` and `packages/ui` never import from modules or apps.
3. No circular imports.
4. Modules touch only their own tables via `ctx.table()` / `ctx.repository()`.
   Never hard-delete rows — use `repo.remove()` (soft delete, needed for sync).
5. Business logic lives in `service.ts` (pure, tested). Components and AI tools
   call the service, never the table directly.
6. Every entity extends `BaseEntity`. IDs are UUID v7 generated on the device.
7. Dates the user thinks of as "a day" are stored as local `YYYY-MM-DD` (`localDate()`), never UTC slices.
8. New events are declared by augmenting `KernelEvents` in the module's `types.ts`,
   named `<moduleId>.<entity>.<pastTenseVerb>`.
9. To act on another module, call its public tool: `ctx.runTool(name, input)` / `kernel.runTool`.
   Every module's `aiTools` ARE its public API — keep them small, validated (Zod) and in Arabic.
10. Metrics use `metricsProvider(load, compute)` so analytics can batch many ranges in one read.
    Timed nudges (prayer, appointment, daily summary) are a module's `reminders` provider;
    the app delivers them (system notification or in-app toast). Modules never call notification APIs.
11. Never return a value from a `useEffect` arrow except a cleanup function
    (e.g. `scrollIntoView` returns a Promise in modern browsers). Debounced saves must
    flush on unmount, never just clear the timer.

## UI rules
- All UI text in Arabic. `dir="rtl"` is global.
- Use logical utilities only: `ms- me- ps- pe- start- end- text-start border-s`.
  Never `ml- mr- pl- pr- left- right- text-left`.
- Colors only through tokens: `bg-surface text-ink text-muted bg-accent border-line …` (dark "evening glass" theme, ADR-0005).
- Panels that float over content use the `glass` class. Tinted number tiles use `<Stat tone>`:
  tasks `amber`, habits `violet`, goals `sky`, journal `rose` — the same everywhere.
- Reuse `@life-os/ui` components; add new shared components there, not in modules.
- Numbers use Latin digits (`-u-nu-latn`).

## Adding a module (checklist)
1. Copy the structure of `modules/planning`: `types.ts → service.ts (+ .test.ts) → hooks.ts → components → manifest.ts → index.ts`.
2. Declare tables in `manifest.storage.tables` (first index must be `id`).
3. Plug into the extension points that apply: `entities` (search/linking), `agenda` (calendar),
   `metrics` (reviews/analytics), `aiTools` (assistant + other modules), `widgets` (Today),
   `reviewQuestions`. See docs/ARCHITECTURE.md.
4. Add it to `apps/web/src/modules.ts`. Nothing else in the app changes.
5. Write tests for the service and for any event the module publishes or consumes.
6. Run `pnpm verify`.

## Workflow
Spec first (`docs/specs/<module>.md`), then plan, then small steps with tests.
Record significant decisions as a new ADR in `docs/adr/`. Do not reopen
decisions recorded in an ADR without being asked.
