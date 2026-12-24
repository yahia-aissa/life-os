# Handoff — state of Life OS (2026-12-13)

Read this first, then `CLAUDE.md` (rules) and `docs/ARCHITECTURE.md`.
The project was built in a claude.ai chat; this note carries what that chat knew.

## Direction (2026-12-21)
Life OS is Yahia's personal app only — not a SaaS or a future business. Simple, practical, integrated; nothing built
for other users or for scale; never remove a feature without his approval; no restructuring unless he asks.
See CLAUDE.md «Product direction» and docs/ARCHITECTURE.md §0.

## The user
- Yahia (GitHub `yahia-aissa`), Algeria (Africa/Algiers, UTC+1). Speaks Arabic (MSA + Algerian darija); answer in Arabic.
- Wants to be asked before each significant step, then work to continue without stopping until done.
- Not a developer: explain in plain Arabic, give exact clicks, avoid jargon.
- Uses the app daily on a Windows PC and an iPhone (iOS 18).

## What exists and where it runs
| Piece | Where | Notes |
|---|---|---|
| Standalone app (PWA) | https://yahia-aissa.github.io/life-os/ | Built by `.github/workflows/pages.yml` on every push to `main` (`pnpm --filter ./apps/web build:pwa`, Vite mode `pwa`, hash routes). |
| Supabase project | ref `yjkhmzdkrpcepsbquwnn`, org "Personal life os", free plan | Auth (email + password), sync, push, AI gateway. |
| Older hosted version | claude.ai artifact `249b10f2-fe9a-46f6-9b10-e3a08879f73e` (public) | Vite mode `hosted`, memory history, uses claude.ai `sample` for AI and the `desktop` capability. Out of date (no cloud, old icon). The user now uses the PWA; the artifact can be retired. |
| CI | `.github/workflows/ci.yml` | `pnpm verify`. |

Build modes (`apps/web/src/platform.ts`): `HOSTED` (claude.ai artifact) and `PWA`. Cloud code (`apps/web/src/cloud/`) runs only when `CLOUD = PWA && VITE_SUPABASE_URL && VITE_SUPABASE_KEY`.

Public build values (also in `pages.yml`; safe to commit, they are publishable):
```
VITE_SUPABASE_URL=https://yjkhmzdkrpcepsbquwnn.supabase.co
VITE_SUPABASE_KEY=sb_publishable_XANMjiqQ7umnLdNLaBUhRA_mrM1Z_g1
VITE_VAPID_PUBLIC_KEY=BIC9q4dNn6VSbjXbHQdNiL7Hd26oS7MYMW5-HImE2fYrZxKF-dZJjVdCZb0SMy5t1n-1wYMqSd-rBpStr3ggzBg
```
Local run of the standalone app: put these in `apps/web/.env.pwa.local`, then `pnpm --filter @life-os/web dev --mode pwa`.
Plain `pnpm dev` runs the local-only app (no account, no sync).

## Server side (Supabase)
- Migrations in `supabase/migrations/` (all applied):
  `0001_sync_and_push.sql` (records, push_subscriptions, scheduled_notifications, RLS, RPCs push_records / replace_schedule / queue_test_push / claim_due_notifications / push_config),
  `0002_cron.sql` (pg_cron job `life-os-send-due` every minute → `send-due`, only when something is due),
  `0003_ai_key.sql` (Vault-stored Claude key per user: ai_key_get / ai_key_set, service_role only).
- Edge Functions in `supabase/functions/`: `send-due` (Web Push via npm:web-push, checks `x-cron-token`), `ai` (Claude API gateway, ADR-0006). Both deployed with `verify_jwt = false` (they authenticate themselves).
- Vault secrets: `vapid_public`, `vapid_private`, `vapid_subject`, `cron_token`, `send_due_url`, `ai_key:<user id>`. The VAPID private key and cron token exist only in Vault.
- Auth settings now: **sign-ups disabled**, **Confirm email on**, Site URL = the Pages URL. Default Supabase SMTP: it only delivers to members of the project's team (about 2 mails/hour).
- Known lint: extension `pg_net` sits in schema `public` (moving it was skipped).
- Maintenance announced by Supabase: 15 Dec 15:15–16:15.

## Data and sync (apps/web/src/cloud/sync.ts)
- Every module table except `assistant_settings` and tables a module declares `storage.deviceOnly` (e.g. `vocal_media`, audio bytes) syncs to `public.records` (`tbl`, `id`, `data`, `updated_at`, `deleted`), last-writer-wins on `updatedAt`. Pulls by `server_updated_at` cursor, plus realtime.
- Hard deletes become tombstones. Settings shared across devices use `_settings` rows.
- Rows written with old stamps (a restored backup) trigger one full upload and re-read (`lifeos.sync.full` in localStorage).

## Notifications
- Modules declare reminders (`reminders` extension point). The app delivers them: desktop capability, Web Notification, server Web Push, or in-app toast.
- The PWA uploads 3 days of upcoming reminders (`replace_schedule`). The cron job and `send-due` push them. The iPhone is subscribed and receives pushes. The PC was not subscribed yet.

## Assistant (modules/assistant)
- Model order: a key typed on this device → the account's key through the `ai` gateway (`registerAiGateway` in `cloud/index.ts`) → hosted claude.ai `sample`.
- The user's key is saved in Vault and works on PC and iPhone. Cost is about $0.011 per message on Sonnet 5.5 and $0.0013 on Haiku 5.5. The monthly cap defaults to $10 and is enforced on the device from synced `assistant_usage`.
- Voice: dictation (`SpeechRecognition`) and read-aloud (`speechSynthesis`) in `packages/ui/src/speech.ts`. The mic works on the iPhone. Arabic read-aloud on the iPhone sounds poor (built-in voices).
- Conversations can be deleted (soft delete; spending kept).

## Open items (in the order the user was working)
0. **Unpublished work, waiting for one combined release.** The user asked to finish all pending changes, then publish once.
   - Branch `claude/goals-hierarchy` (built on `claude/life-vision`): Life Vision module (ADR-0008) + Hierarchical Goals (ADR-0009, `docs/specs/goals.md`)
     + navigation registry, grouped/collapsible sidebar, quick access, projects page, command palette actions (ADR-0010, `docs/NAVIGATION.md`)
     + time system (ADR-0011) — all published to `main` on 2026-12-13.
   - Branch `claude/habits-system`: advanced habits (ADR-0012, `docs/specs/habits.md`) — not published yet.
   - Branch `claude/routine-system` (built on `claude/habits-system`, so it contains it): the routine system (ADR-0013,
     `docs/specs/routines.md`) and the foundation integration review (`docs/FOUNDATION-REVIEW.md`) — not published yet.
     Merging this one branch publishes both.
   - Habits, routines and the system audit were published to `main` on 2026-12-14.
   - Quran (ADR-0014) and Adhkar (ADR-0015) were published to `main` on 2026-12-14.
   - Reading & personal library (ADR-0016, `docs/specs/reading.md`) and skills management (ADR-0017, `docs/specs/skills.md`),
     both inside learning, were published to `main` on 2026-12-17.
   - Vocal & artistic development module (ADR-0018, `docs/specs/vocal.md`), plus `storage.deviceOnly` (audio files stay on
     the device, not synced, kept in backups) and the `learning_create_skill` tool — published to `main` on 2026-12-17.
   - System audit phase B (docs/SYSTEM_AUDIT.md §23): AUD-01/02/03/04/05/07/09/18 fixed,
     AUD-08/11/14 partly; browser scenarios now in `e2e/` (`pnpm e2e`) — published to `main` on 2026-12-17.
   - Personal finance (ADR-0019), family & relationships (ADR-0020), news & general knowledge (ADR-0021) and the home page
     command center (ADR-0022) were published to `main` on 2026-12-17.
   - Fixed weekly program (ADR-0024, `docs/specs/weekly-program.md`): the calendar's templates as a wall sheet — published to
     `main` on 2026-12-24. The redesigned sheet (one drawing for screen and paper) is on `claude/weekly-sheet-design`.
   - Ask the user before merging to `main` (merging deploys).
1. **Friends' accounts — on hold (2026-12-21).** Conflicts with the personal-only direction (CLAUDE.md «Product direction»):
   do not work on it unless the user brings it up again. Kept here for the record:
   The user wanted friends (Telegram) to install the app, each with their own account.
   - Blocker: the default SMTP won't send confirmation mails to them.
   - Options put to the user, no answer yet:
     - (a) turn off "Confirm email". The user does this himself in the dashboard; an automated attempt was refused as weakening security. Then enable sign-ups.
     - (b) connect a free SMTP such as Brevo, keep confirmation on, then enable sign-ups.
   - Each friend would add their own Claude key; keys are per account.
   - Check the free-plan limits before inviting many people.
2. **Android APK** to send on Telegram. Proposed: PWABuilder (pwabuilder.com) Android package (TWA).
   - Needs the user's OK to download the zip, and keep its signing key safe.
   - To hide the URL bar, serve `/.well-known/assetlinks.json` from the domain root. That means a `yahia-aissa.github.io` user-site repo, or a custom domain.
   - iPhone stays on "Add to Home Screen" (App Store would need a $99/yr Apple developer account).
3. **Better Arabic voices.** Proposed: Azure Speech neural voices, with free tier 0.5M chars/month and Algerian voices `ar-DZ-AminaNeural` / `ar-DZ-IsmaelNeural`.
   - Plan: the key lives in Vault like the Claude key; a gateway op returns audio; fall back to `speechSynthesis`.
   - Waiting on the user to create an Azure account. Quick tip already given: download the enhanced Arabic voice on the iPhone.
4. **PC notifications.** The user should allow notifications in the installed PWA on Windows (Edge/Chrome).
5. Optional: retire or republish the claude.ai artifact.
6. Optional: move `pg_net` out of `public`.
7. Optional: disable sign-ups again if friends are done.

## Working notes
- `pnpm verify` must pass before every commit (124 tests at handoff).
- Pushing to `main` deploys the site in about 1–2 minutes. The installed app picks it up on next open: the service worker uses network-first for pages.
- Commit messages end with the co-author line used in history.
- Do not reopen decisions in `docs/adr/` unless asked. Relevant here:
  - 0004: AI provider.
  - 0005: theme.
  - 0006: AI gateway.
