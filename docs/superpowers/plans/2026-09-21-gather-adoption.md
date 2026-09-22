# Gather: adopt the shared Appelent mechanism

Status: implementation plan, not applied. Prepared 21 September 2026 against `D:/Dev/gather`. The package work is in `D:/Dev/appelent-packages`; this phase leaves Gather unchanged. Execute each numbered unit as a separate reviewable app change. Runtime/provider/device acceptance remains app work.

Read-only scanner evidence: [bounded source inventory](../../research/2026-09-21-gather-inventory.json). The scan reports limited coverage and review candidates, not confirmed product gaps.

## Starting point and constraints

- The existing baseline is recorded against shared env engine `@appelent/dev@0.2.0`. The adoption candidate is `@appelent/dev@0.3.0`; verify and publish the candidate before changing the app pin. `scripts/env.mjs` and `scripts/env-source.mjs` are compatibility delegates; keep their existing callers.
- `env.manifest.ts` defines 23 logical entries, root plus `/gather` source precedence, and local/preview/stg/production routing. Infisical JSON is captured in memory. Do not replace it with Infisical-created files or a copied parent dotenv.
- Existing baseline record is v5 steps 6, 9, 14, 15; auth/i18n v1, en/nl, and an existing guidance partial record. Preserve these until each new step passes.
- Root web app, `packages/core`, `convex`, and `apps/mobile` are distinct verification targets. Existing mobile is Expo 57/RN 0.86, `@clerk/expo` 4.2.3, with app-owned auth, locale, routes and EAS profiles.
- Last previous-pass results: environment checks/tests, root/core typecheck and production build passed. Full tests had 20 failures (1,757 passed); Biome reported 44 existing errors; mobile typecheck reported five typed-route errors around settings/labs/finance/calendar. Re-run to establish the actual current baseline; these counts are historical evidence, not a waiver for new failures.
- Preserve current dependency resolutions: Gather has `latest` declarations. A broad `pnpm add` previously refreshed unrelated dependencies. Edit the intended pin, update only its lock entries, review the lock diff and use frozen installs for verification.

## 1. Establish a clean comparison and release prerequisites

Dependencies: package implementation and packed-consumer checks complete. Effort: half a day.

1. Record `git status --short`; isolate the adoption change in the host's normal workflow without discarding current app work.
2. Verify the candidate `@appelent/dev@0.3.0`, auth/native and i18n/native exports from packed artifacts before publishing/installing. Confirm registry availability; a local version change is not a release.
3. Capture root/core/mobile verification results separately. Triage existing failing tests and typed routes into an explicit baseline; fix blockers in separate changes when they prevent acceptance of later steps.
4. Pin the reviewed tooling release. Inspect lockfile changes for unrelated refreshes. Keep app runtime versions unchanged until step 5.

Acceptance: package can be installed from the chosen source; existing env delegates run; changed dependency graph is limited; baseline failure list names files and commands. Rollback: restore only this dependency/lock change and reinstall frozen.

## 2. Declare targets and reconcile baseline configuration

Dependencies: 1. Effort: half to one day.

Files: `appelent.json`, `package.json`, `pnpm-workspace.yaml`, Biome/editor/registry config and applicable managed instruction blocks.

```sh
pnpm exec appelent doctor --json
pnpm exec appelent capabilities --json
pnpm exec appelent scan --json
pnpm exec appelent recipe plan baseline.config --json
```

Declare web `.`, core `packages/core`, mobile `apps/mobile` and backend `convex` with actual script roles. Backend code may be checked through the root target; do not invent a backend package script. Keep current dependency policy, import aliases, build/SW chain, seed functions and worker environments. Resolve recipe conflicts selectively; existing custom scripts are expected. Apply and verify the supported recipe only after reviewing its plan.

Review `baseline.ci` against existing workflows. Run core before dependents. Preserve current preview/stg/production environments and branch triggers. Keep old partial records until requirements beyond generated configuration pass.

Acceptance: reapplying selected recipes is a no-op; custom/unknown settings survive; target checks show their real coverage. Rollback: revert this unit's config changes and corresponding receipts together.

## 3. Pilot isolated workspace preparation and hosts

Dependencies: 2 and existing Infisical authentication/registry access. Effort: one to two days including host pilots.

Files: `appelent.json` workspace policy, thin setup/cleanup package scripts, reviewed T3 settings and Orca repository settings; avoid app-specific provisioning logic.

1. Run `appelent workspace --help`, choose cloud/local/none explicitly, and plan with `--dry-run`. Keep setup and persistent backend/web/Metro run actions separate.
2. Configure the existing manifest for source values and workspace-owned backend outputs. The final web/mobile URL and scoped key must come from the selected workspace backend after source routing. Validate both deploy-key variable aliases cannot redirect selection.
3. For cloud mode, use a development project and finite credential expiry. For local mode, document the persistent backend process and host-reachable URL for physical devices. Mode none must not claim an independently provisioned backend.
4. Build core before dependents, push backend code to the selected target, then run only explicitly chosen seed functions. Gather's `seed:seedCatalog`, `seed:seedTastingCatalog` and `seed:seedPreview` serve different purposes; do not replace them with a generic seed.
5. Run the native host adapter's plan. Preserve existing T3 mode/actions/icons; use synchronous setup. Register Orca hooks through native repository settings. The inspected public CLI has no hook setter; the package reports machine registration as pending. Do not invent a repo JSON file. Remove broad env-copy behavior only after setup works.
6. Create two workspaces using the host. Verify distinct identity, owned resources, selected URLs and ports. Retry setup, interrupt after provisioning then resume, and run concurrent setup to verify locking. Never print key values to compare them.

Acceptance: both workspaces launch against their intended development resources; parent env remains untouched; no GitHub/EAS shared destinations changed; setup retry is safe. Rollback: disable new host hooks, clean owned development resources, restore wrappers/settings; do not copy backend credentials as a fallback.

## 4. Prove cleanup before normal use

Dependencies: 3. Effort: half a day.

1. Inspect the external resource ledger and cleanup dry run. Verify metadata contains identities/status/digests only.
2. Clean one live workspace, then remove another through the host and run GC dry run against its missing checkout. Apply GC only to the reviewed owned resources.
3. Simulate an inaccessible checkout and a provider failure: the former must not count as deleted, the latter must retain retryable evidence. Shared backend resources and host worktrees must not be deleted by Appelent.
4. Where provider deletion/revocation is unavailable, record pending expiry and its timestamp. Confirm expiry through the provider before declaring disposal complete.

Acceptance: cleanup can be retried after checkout deletion, and every resource is deleted, retained intentionally, or explicitly pending expiry. Rollback: stop automatic cleanup hooks while retaining the external ledger for manual recovery.

## 5. Adopt native runtime helpers without redesign

Dependencies: 1–2; 3 for realistic development runs. Effort: one to two days.

Files: `apps/mobile/src/auth/{usePasswordSignIn,clerkErrors,config,useSignOut}`, auth routes/layouts, `apps/mobile/src/i18n/index.tsx`, and mobile package manifest/lockfile.

Compare the published `@appelent/auth/native` API with existing password sign-in, session finalization, error mapping and sign-out. Replace only matching reusable behavior. Preserve Gather's signup/verification/reset flows, copy, route destinations and user provisioning gates. Keep Clerk's official native token cache and secure-store wiring app-owned; the shared adapter receives app-owned sign-in/error ports and never logs values.

Adopt `@appelent/i18n/native` for the shared locale preference mechanics where compatible. Keep English/Dutch dictionaries, glossary, storage key and user-facing language control app-owned. Its injected locale and preference readers are synchronous for the first native frame; async hydration is app-owned and outside this helper. Test explicit preference winning over device defaults, missing/unsupported locale and persistence failure (the in-memory locale remains usable when persistence fails).

Acceptance: root web imports contain no Expo dependency; mobile typecheck and auth/locale tests pass; no new-user provisioning loop or sign-out regression. Device check both locales and session restoration. Rollback: restore old helpers and dependency pins together; preserve stored preferences.

## 6. Reconcile mobile development and release configuration

Dependencies: 5. Effort: one day plus build queue/device time.

```sh
pnpm exec appelent recipe plan mobile.foundation --json
pnpm exec appelent recipe plan mobile.release --json
```

Preserve current bundle/package identifiers, URL scheme, EAS project and Expo SDK. Reconcile the existing development, preview, preview-internal and production profiles rather than adding duplicates. Keep `SHARP_IGNORE_GLOBAL_LIBVIPS` and intentional platform choices.

Replace the shell-specific `eas-build-pre-install` credential echo with the reviewed cross-platform mechanism, without committing registry tokens. Ensure EAS workspace package resolution and core build order work from a clean checkout. Keep profile environment and OTA channel aligned. The pure OTA guard requires an actual resolved runtime from the selected binary and an exact match; it does not calculate a fingerprint or contact EAS. Split any build-and-submit convenience script into clearly distinct documented operations; existing `deploy:preview` currently includes auto-submit and needs explicit review before use.

Acceptance: clean development-client build, physical-device reachable backend, both-platform config checks, and internal distribution pilot. OTA only when native runtime compatibility is established. Store signing/account membership and store submission remain separate app/operator steps.

## 7. Reconcile existing web capabilities and review UI

Dependencies: 2; can run beside native steps. Effort: one to two days.

Plan preview, reporter, viewport, PWA and UI-hygiene recipes separately. Preserve the current reporter route/token boundary, PWA artwork and build chain. Do not add a second toast/confirm system. Review preview source routing, dynamic backend URLs, seed choice, close/cleanup behavior, and the existing workflow's path filter (including lockfile-only changes) before changing CI. A cleanup failure must remain visible.

Use the scan skill for source-backed candidates and UI guidance for actual screens: initial loading, empty/error, refresh and mutation states. Retain useful content while refreshing. Match skeleton shape to app content. Fix only the agreed route set; keep layout and branding local.

Acceptance: build emits correct manifest/SW assets; API/Convex traffic is excluded from caching; reporter rejects invalid/unauthorized requests and handles provider failure; preview has a development lifecycle proof; reviewed routes have accessible state feedback.

## 8. Final acceptance, receipts and next backlog

Dependencies: 3–7. Effort: half a day.

Run sequentially where core output is rebuilt:

```sh
pnpm run env:check
pnpm --filter @gather/core build
pnpm --filter @gather/core typecheck
pnpm run typecheck
pnpm --filter @gather/mobile typecheck
pnpm test
pnpm run check
pnpm run build
pnpm exec appelent doctor --json
```

Add the app's available native UI/pure-logic tests and an actual device matrix: cold launch, returning/new-user login, logout, both locales, deep links, keyboard, network loss/recovery and one full core user journey. Report unavailable checks. Compare with step 1; no new failures may be dismissed as baseline.

Update only completed feature steps using current catalog versions. Keep recipe `configured` receipts, guideline review evidence and device results distinct. Run the new capture/scan skills to produce a small ranked follow-up list; product additions need source/user-flow evidence and remain proposals until selected.

Completion: reviewed app changes, reproducible checks, two-host/workspace lifecycle evidence, native development pilot, and explicit remaining store/provider prerequisites. Publishing to production or a store is not implied by this migration plan.
