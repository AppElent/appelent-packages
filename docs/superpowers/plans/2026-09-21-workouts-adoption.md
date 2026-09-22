# Workouts: adopt the shared Appelent mechanism

Status: implementation plan, not applied. Prepared 21 September 2026 against `D:/Dev/workouts`. The reusable implementation is in `D:/Dev/appelent-packages`; this phase leaves Workouts unchanged. Execute each numbered unit as a separate reviewable change.

Read-only scanner evidence: [bounded source inventory](../../research/2026-09-21-workouts-inventory.json). The scan reports limited coverage and review candidates, not confirmed product gaps.

## Starting point and constraints

- The existing baseline is recorded against `@appelent/dev@0.2.0`; the adoption candidate is `@appelent/dev@0.3.0` and must be verified and published before changing the app pin. The new `env.manifest.ts` and `scripts/env.mjs` delegate preserve existing app workflows. Eleven logical entries route to local/preview/dev/production.
- User decision: use Gather's existing Infisical project with root then `/workouts` folder precedence. `.infisical.json` is a nonsecret reference. Actual `/workouts` values have not yet been checked or populated as part of this work.
- Existing `scripts/setup-worktree.mjs` is the source of the extracted lifecycle, with install/push/seed/scoped-key/expiry/backend options. Keep its compatibility until the replacement is proven. Current `t3.json` creates worktrees and synchronously copies root/mobile `.env.local`; replace that specific action after shared setup works.
- Existing baseline is v6 steps 6, 14, 15, 16, plus auth/cli/mcp/i18n v1 and en/nl. Preserve partial adoption and app CLI/MCP behavior.
- Web, `packages/core`, `convex`, and `apps/mobile` are separate targets. Native uses Expo 57/RN 0.86, `@clerk/expo` 4.2.3, existing auth/i18n and EAS profiles.
- Previous-pass verification: 344 tests, root/core/mobile typecheck, Biome and production build passed. Re-establish this on the current checkout. Running tests while the core build removes/recreates dist caused transient failures previously; build core first and run dependents sequentially.

## 1. Establish baseline and candidate package versions

Dependencies: package packed-consumer verification. Effort: half a day.

Record existing changes and isolate migration work using the host. Confirm candidate `@appelent/dev@0.3.0` and native runtime exports are actually available from the chosen package source. Do not mistake local version bumps for a published release. Pin the reviewed tooling version and update only its lockfile resolution; review for dependency churn.

Run current env and setup tests, build core, then root/core/mobile typechecks, tests, Biome and production build. Keep current app work intact. Record target-specific evidence so later migration regressions have a clear comparison.

Acceptance: clean installation from the chosen source, existing env compatibility scripts still function, baseline evidence is recorded. Rollback: restore this unit's dependency/lock change only.

## 2. Verify the Workouts source folder and routing

Dependencies: 1 and existing Infisical access. Effort: half a day.

Files: `.infisical.json`, `env.manifest.ts`, `docs/environment.md`, generated name-only `.env.example`.

```sh
pnpm run env:check
pnpm run env:plan local --only file
```

Review the source names and placement plan without printing values. The selected project is Gather's project; Workouts-specific overrides live in `/workouts`. Reuse canonical logical keys such as `clerk-publishable-key`, `clerk-jwt-issuer-domain`, `convex-url`, `convex-deployment` and `convex-deploy-key`. Required values must be present before applying. Keep optional test credentials restricted to non-production destinations.

Preserve existing environment semantics: local uses dev source; preview/dev use staging source; production uses prod source. Preview Clerk public key is `PREVIEW_CLERK_PUBLISHABLE_KEY` in repo variables. Workspace setup supplies deployment selection, scoped deploy key and web/mobile backend URLs; preview deploy supplies its dynamic URL. Keep explicit named deployment choices for existing dev/production destinations; never let an inherited key select another backend.

Apply only file outputs after reviewing the plan; verify root/mobile outputs reference the selected development workspace. Provider/GitHub/EAS destinations are separate adoption actions and require their own reviewed plans. Do not add Worker runtime secrets when the manifest has no such consumer.

Acceptance: missing required source keys fail before writes; values remain redacted; 11-entry contract/placement tests pass; source and generated-output ownership is explicit. Rollback: restore manifest changes and regenerate only owned outputs from the previous reviewed contract.

## 3. Replace workspace internals behind the existing command

Dependencies: 2. Effort: one to two days.

Files: `scripts/setup-worktree.mjs`, its tests, `package.json`, `appelent.json`, `docs/worktree-setup.md`.

1. Compare the shared CLI/library options with every existing setup flag and test. Keep `pnpm setup:worktree` as a thin compatibility delegate. Translate legacy flags explicitly; reject unsupported combinations instead of silently changing their meaning.
2. Declare workspace policy: explicit none/local/cloud backend mode, project, finite scoped-credential expiry, install/build prerequisites, optional push and app-owned seed hook. Core builds before dependent checks. Keep seed disabled by default; `seed:clear` and `seed:reset` are not generic setup hooks.
3. Plan preparation with `--dry-run`. Verify source routing precedes final backend-owned URL/key outputs and only local files/selected backend are affected. Strip both inherited Convex deploy-key aliases and isolate dotenv discovery.
4. Pilot cloud development with a finite expiry and two workspace paths, including equal directory basenames in different locations. Identity must use canonical repo/worktree context rather than basename alone. Repeat on the alternate host if available.
5. Interrupt after provisioning; resume without creating another resource. Run concurrent setup and verify one lock owner. Verify URLs and resource IDs without dumping credentials.
6. If supporting local mode, configure the persistent local backend run action and reachable device URL explicitly; setup must not report a stopped local backend as device-ready.

Acceptance: old command behavior is preserved where supported; retry/concurrency/identity tests pass; two workspaces point at isolated development resources; parent/shared destinations remain untouched. Rollback: restore the old wrapper implementation and settings, clean only newly owned resources, retain ledger evidence.

## 4. Replace env-copy host action and prove cleanup

Dependencies: 3. Effort: one day.

Plan native T3 settings changes. Preserve `$schema`, `defaultThreadEnvMode`, custom actions/icons and unrelated settings. Replace the existing `Copy .env.local into worktree` action with a synchronous call to shared setup; do not leave both automatic actions active. Add web/backend/Metro run actions separately with the prepared ports and URL.

For Orca, register setup/archive hooks in native repository settings. The inspected public CLI has no hook setter, so the package reports registration as pending until the operator completes it. Keep machine registration separate from committed app policy. Do not invent an `orca.json` teardown format. Verify both setup and archive through an actual host lifecycle.

Use cleanup dry runs and an external metadata-only ledger. Clean one live workspace. Remove another using the host, then inspect GC and apply only reviewed owned cleanup. Verify inaccessible checkout vs missing checkout, provider failure/retry, and retention of shared resources. Appelent does not remove the host's Git worktree. If revocation/deletion falls back to expiry, keep it pending until verified expired.

Acceptance: new workspaces do not inherit parent env selection; native actions still work; cleanup remains possible after checkout deletion; failures retain recoverable records. Rollback: disable only added/changed hooks, preserve external ledger and restore previous app command until fixed; never silently restore unsafe credential copying as the migration result.

## 5. Declare targets and reconcile mechanical baseline

Dependencies: 1; can run alongside 3–4. Effort: half to one day.

```sh
pnpm exec appelent doctor --json
pnpm exec appelent scan --json
pnpm exec appelent recipe plan baseline.config --json
pnpm exec appelent recipe plan baseline.ci --json
```

Declare root web, core and mobile package paths and backend coverage. Preserve current `build:packages`, root typecheck ordering, CLI smoke commands, imports and existing GitHub CI/CLI/preview workflows. Add missing native/core coverage to the appropriate workflow rather than duplicating CI. Preserve pnpm policy and lockfile.

Plan preview/reporter/viewport/PWA/UI hygiene independently. Existing PWA post-build behavior and app toast/confirm primitives should be reconciled, not duplicated. Keep `workouts-pr-N`, `workouts-dev` and production Worker identity semantics; seed previews only through an actual app-owned function. Report cleanup failures rather than swallowing them.

Acceptance: supported recipe reapply is a no-op; intentional custom source is a conflict; app builds and app-user CLI/MCP smoke checks pass. Update only the baseline steps whose full acceptance passed, using current catalog version.

## 6. Adopt shared native auth and locale helpers

Dependencies: 1 and 5; isolated runtime pilot after 3. Effort: one to two days.

Files: `apps/mobile/src/auth/{usePasswordSignIn,clerkErrors,config}`, root/auth/app layouts, `apps/mobile/src/i18n/index.tsx`, and relevant tests/package manifests.

Compare existing Clerk sign-in/finalization/error handling with the published `@appelent/auth/native` interface. Replace only duplicated stable mechanics, using Workouts' copy and app-owned Clerk token-cache/secure-store wiring. Keep routes, coach/training navigation, account provisioning and sign-out side effects local. Returning and first-time users must not see provisioning races or redirect loops.

Adopt `@appelent/i18n/native` preference resolution where it matches existing behavior. Preserve dictionaries, permission translations, storage keys and `src/i18n` tests. The native helper resolves synchronously for the first frame: explicit stored choice wins over device language, while async hydration remains app-owned. Exercise missing/unsupported values and failed persistence; a failed write must leave the in-memory locale usable.

Acceptance: native unit/UI tests cover incomplete auth, failed finalization, known/unknown errors and locale persistence; web builds do not gain Expo imports; both locales pass device login/logout and a core workout journey. Rollback: restore prior local helper calls and package pins together without wiping app data.

## 7. Reconcile native foundation and release controls

Dependencies: 6. Effort: one day plus build/device time.

```sh
pnpm exec appelent recipe plan mobile.foundation --json
pnpm exec appelent recipe plan mobile.release --json
```

Preserve bundle/package IDs, scheme, EAS project, SDK and route structure. Merge supported settings into existing development/preview/preview-internal/production profiles. Existing `scripts/eas-build-pre-install.mjs` is already the cross-platform mechanism: inspect and preserve its useful behavior rather than reverting to shell token echo.

Verify clean EAS install, registry access, workspace/core build resolution, selected backend URL and Metro port. Check profile environment/channel alignment and pass an actual selected-binary runtime to the pure OTA guard before any update; the guard fails closed for policy/placeholders and does not discover runtime compatibility itself. Keep build, update and submit as separate actions. Signing/store credentials stay provider-managed.

Acceptance: internal development-client build and physical-device run; Android/iOS config coverage; native dependencies require a rebuild rather than an unsafe OTA; store prerequisites are listed. No production/store release is implied by this adoption.

## 8. Final evidence, guideline review and next features

Dependencies: 2–7. Effort: half a day.

Run core build before dependent tests:

```sh
pnpm run env:check
pnpm run build:packages
pnpm --filter @workouts/core typecheck
pnpm run typecheck
pnpm --filter @workouts/mobile typecheck
pnpm test
pnpm run check
pnpm run build
pnpm run cli:smoke
pnpm exec appelent doctor --json
```

Run mobile Jest/native tests with the app's documented command. Device matrix: cold start, returning/new-user auth, logout, en/nl, locale restoration, workout/training flow, keyboard, deep links, safe areas, network loss/recovery, permissions and media where used. State unavailable platforms explicitly.

Review a bounded route set against initial-loading/empty/error/refresh/mutation guidance, preserving Workouts' design contract. Record guideline review and device acceptance separately from recipe configuration receipts. Preserve current feature/options fields and mark only completed changes.

Use `scan-codebase` for a ranked backlog with source evidence and `capture-feature` for reusable contributions. Domain additions need actual workout/coach user-flow evidence and a validation step; missing dependencies are not proof of product demand.

Completion: reviewable app changes, successful repeatable verification, host/workspace cleanup evidence, native pilot and clearly separated remaining provider/store prerequisites.
