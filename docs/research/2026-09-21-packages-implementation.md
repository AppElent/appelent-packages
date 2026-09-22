# Package-side implementation and adoption handoff

This records the reusable implementation for the standardization plan. Versions are local release candidates: `@appelent/dev`, `@appelent/auth`, and `@appelent/i18n` 0.3.0; both skill/plugin manifests 0.4.1. This phase does not publish them or migrate the consuming applications.

## Implemented forms

| Form | Implementation | Evidence boundary |
| --- | --- | --- |
| Hard runtime packages | `@appelent/auth/native` and `@appelent/i18n/native` | Pure behavior and clean native-only consumer checks; app copy, routes, token cache and device adapters stay app-owned. Locale persistence adapter is synchronous. |
| Developer commands | `doctor`, `scan`, `env`, `workspace prepare/clean/gc`, host integration | Static/fixture/process evidence is distinct from provider authentication and a live two-workspace pilot. |
| Recipes and configuration | Owned web starter; `create/adopt/add/upgrade`; web baseline and opt-in mobile capabilities | Plan/apply/verify, path containment, stale-plan preflight, customized-file conflicts, and separate configured receipts. |
| Guidelines | Initial loading, refresh, empty/error/mutation states, accessibility, web/native acceptance | Reviewed screen behavior, not a package import or blanket lint claim. |
| Agent skills | `capture-feature`, `scan-codebase`, `dev`, `mobile-foundation`; updated baseline/catalog routing | Capture delivers a reusable implementation; scan produces evidence-ranked candidates and product hypotheses for deliberate selection. |
| Checks | Unit/fixture/process tests, packed consumers, generated app checks, catalog validation, CI matrix | Windows checks run locally; the configured Linux/Node matrix still needs CI execution. |

## Remaining app and machine work

Follow the [Gather plan](../superpowers/plans/2026-09-21-gather-adoption.md) and [Workouts plan](../superpowers/plans/2026-09-21-workouts-adoption.md). Both include prerequisites, dependencies, acceptance, and rollback. Existing environment adoption from steps 03–04 remains in place, including Workouts using Gather's Infisical project with the `/workouts` folder.

- Publish/install reviewed candidate artifacts before changing consuming-app pins.

- T3 settings can be merged directly. Orca native hook registration requires the installed host's settings or a version-matched adapter; the inspected public CLI has no hook setter.

- Prove isolated backend selection, retry/concurrency, host setup and cleanup in each app. Unsupported provider deletion remains recorded as pending/manual, never as deleted.

- Complete real credential-routing, preview, native development-client/internal-build, device and browser acceptance. Recipe receipts cannot complete these checks.

- Supply app identities, actual production artwork, authenticated reporter wiring, translations and domain logic. The scaffold does not fabricate them.

## Read-only app inventories

The bounded scanner reports [Gather](2026-09-21-gather-inventory.json) and [Workouts](2026-09-21-workouts-inventory.json) with explicit coverage limits. These are candidate inventories, not exhaustive audits or evidence of unmet product demand. The scan skill follows them with source and user-journey review.

## Validation

Verified locally on Windows with Node 26 and pnpm 11:

- Auth: 33 tests passed; i18n: 18 tests passed.
- Catalog and plugin manifests: 27 tests passed.
- Developer package: 143 tests passed; build, TypeScript and Biome checks passed.
- Packed developer CLI installs in a clean consumer; executable, public exports, typed manifest, environment checks, scanner and recipe planning passed.
- Fresh web scaffold: dry run, create, clean install, typecheck, 3 generated behavior tests, Biome, and production web/Worker build passed.
- Fresh mobile scaffold: dry run, create, mobile recipe, clean install, and mobile/core typechecks passed.
- Packed native-only consumer imports both native exports without web framework dependencies.

The persisted generated-consumer check runs `create`, installs packed local candidates, and executes app checks. Its `--mobile` variant applies the mobile foundation and typechecks both mobile and core. These checks are part of the configured Windows/Linux CI matrix; CI itself has not run in this phase.
