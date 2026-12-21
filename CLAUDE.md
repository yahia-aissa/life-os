# CLAUDE.md — Rules for AI agents working on Life OS

**Start here:** read `docs/HANDOFF.md` — current state, servers, and open items.

**Before any change:** read `docs/ARCHITECTURE.md` (module map, single sources of truth, relations) and
`docs/NAVIGATION.md` (pages and groups). Find the module that owns the data you touch and extend it —
never build a parallel system (a second tasks list, a copy of goals, another search engine, a hard-coded menu).
If a change needs a data migration or moves data between modules, write the proposal (why, impact, plan,
rollback) and wait for the user's approval.

Life OS is a personal operating system (tasks, goals, habits, learning, notes,
reviews, analytics, AI assistant). Arabic-first, RTL, web + mobile, local-first.

## Product direction — read before every change (decided by the user, 2026-12-21, ADR-0023)
Life OS is **one person's app** (Yahia), built only for his real needs. It is **not a SaaS, not a product, not
a future business**. Every change is judged by one question: *does it make Yahia's daily life simpler or better?*
- **Simple and practical first.** Prefer the smallest solution that works well; few screens, few clicks, few
  settings. No feature "for later", no option nobody asked for, no generality beyond his use.
- **Do not build for other users or for scale.** No multi-user/multi-tenant features, roles, teams, sharing,
  invitations, onboarding, plans/billing, marketing, telemetry, i18n beyond Arabic, white-labelling or plugin
  marketplaces. Do not add abstraction layers, configurability or infrastructure "in case it grows".
  (Existing account/sync exists so his own devices share his data — keep it, do not widen it.)
- **Integration over new systems.** Extend the module that owns the data and connect modules through the
  kernel (links, agenda, metrics, widgets, tools) — never a parallel system (rule 12).
- **Keep what exists.** Keep the architecture, the data, the features and the visual identity. **Never remove
  or replace an existing feature without the user's explicit approval** — propose, explain the trade-off, wait.
- **No restructuring on your own.** Refactors, renames and moves only when the user asks, or when a task cannot
  be done otherwise — then propose first.
- **Real needs only.** Build what he asks for; mark ideas as "deferred" instead of building them; when a request
  is ambiguous, ask in plain Arabic rather than guess big.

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
docs/             ARCHITECTURE.md, NAVIGATION.md, adr/, specs/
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
12. **One source of truth per entity.** Other modules show it by reference (`entities`, links, `areaItems`),
    never by copying rows. Relations stay optional (a goal/project/task may stand alone); prevent cycles and
    handle missing references when reading.
13. **Navigation is declared, not hand-written.** Pages come from `manifest.nav` (`group`, `children` = tabs as
    `?tab=` links, `match` for old paths). The sidebar, phone menu, Ctrl+K and shortcuts read `kernel.nav` —
    never add a page to `Shell.tsx`/`CommandPalette.tsx` directly. Don't list unimplemented features. (ADR-0010)
14. **Read in batches, share heavy queries.** Never one database read per item in a loop: use `links.toMany`,
    `ctx.resolveMany` (providers add `getMany`), and read history by date range (index) when a day or a week is enough.
    Data many components need on one screen goes through `useSharedLiveQuery` (one query, one index), and a
    component that only needs the service takes the service, not the data hook. Secrets (API keys) are
    `storage.secretFields`: never in a backup file.
15. **Protect user data.** No hard deletes, no id changes, no destructive migrations without approval; old rows
    are normalized on read (see `modules/goals/src/service.ts` `normalizeGoal`). Backups must keep working:
    every new table is a `storage.tables` entry (or a documented kernel table). No fake data or numbers, no
    buttons that do nothing.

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
1. Check docs/ARCHITECTURE.md first: does an existing module already own this data? Extend it instead.
2. Copy the structure of `modules/planning`: `types.ts → service.ts (+ .test.ts) → hooks.ts → components → manifest.ts → index.ts`.
3. Declare tables in `manifest.storage.tables` (first index must be `id`).
4. Declare its pages in `nav` with the right `group` (no group = specialized module, e.g. Quran, finance; specialized modules
   also set `sidebar: false` — no new sidebar heading; reached via quick access, Ctrl+K, their life area and Today — ADR-0014)
   and `children` for its tabs; read tabs from `?tab=`. See docs/NAVIGATION.md.
5. Plug into the extension points that apply: `entities` (search/linking/pinning, with `plural`), `commands`
   (Ctrl+K quick actions), `agenda` (calendar), `metrics` (reviews/analytics), `aiTools` (assistant + other
   modules), `widgets` (home page: slot `today` or `overview`; read `WidgetProps.date`/`period`, set `anyDay` if the widget follows the chosen day — ADR-0022), `reviewQuestions`, `areaItems`. Link to life areas by id or link, never by name.
6. Add it to `apps/web/src/modules.ts`. Nothing else in the app changes.
7. Write tests for the service and for any event the module publishes or consumes.
8. Run `pnpm verify`, then check the pages in a browser (desktop, phone, light and dark).

## Workflow
Review the architecture, then spec first (`docs/specs/<module>.md`), then plan, then small steps with tests.
Keep docs/ARCHITECTURE.md and docs/NAVIGATION.md true to what is implemented (mark planned work as planned).
Record significant decisions as a new ADR in `docs/adr/`. Do not reopen
decisions recorded in an ADR without being asked.
