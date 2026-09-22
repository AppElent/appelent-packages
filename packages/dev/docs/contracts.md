# Appelent developer contracts

This document locks the first-release contracts for `@appelent/dev`, based on
the baseline skill and sanitized Gather/Workouts snapshots inspected on
2026-09-21. Fixtures preserve source shapes and decisions, not product code.

## Scope and invariants

Version 0.3.0 adds deterministic recipes, an owned starter, workspace lifecycle
and host integration to read-only diagnostics and environment management.
It does not deploy production, rotate credentials, create accounts, or manage
Git worktrees. Recipe configuration evidence is separate from live acceptance. T3 and Orca own
worktree creation, selection, removal, settings, and placement; this package
supplies preparation, verification, and cleanup commands for host adapters.

- Legacy `appelent.json` files containing only `features` remain valid.
  `schemaVersion: 1` is optional for compatibility.
- Known manifest fields have strict shapes. Unknown top-level fields and
  unknown fields inside features and targets are retained. Unfamiliar feature
  names remain visible as unresolved; the doctor does not print arbitrary
  unknown field values.
- `targets` and `envManifest` are safe repository-relative paths. A target has
  a required `path`, optional `kind`, and optional role-to-script `scripts`.
- `env.manifest.ts` is declarative. Doctor uses bounded static inspection of
  exported arrays/objects and `satisfies` shapes; they never import arbitrary
  repo TypeScript, execute top-level code, invoke provider commands, or run
  shell commands. Dynamic declarations are reported as statically limited.
- Explicit effectful operations (`env apply/generate`, `host apply`,
  `workspace prepare/clean`, and `gc --apply`) can write files or mutate providers.
  Requested read-only checks/plans may make bounded provider reads and tool
  version probes. `--dry-run` never writes or provisions.
- Generated files, managed keys/ranges, and app-owned source are distinct.
  Matching generated/managed state may be updated; customized app-owned
  source becomes a conflict.
- Results contain names, ownership, changes, conflicts, and evidence, never
  secret values, raw provider output, deploy keys, or credential-bearing args.

## Manifest and result envelopes

The declaration keeps the existing `features` map and accepts these additions:

```json
{
  "schemaVersion": 1,
  "features": { "baseline": { "version": 7, "steps": [6, 14, 15, 16] } },
  "targets": {
    "web": { "path": ".", "kind": "web", "scripts": { "check": "check" } }
  },
  "workspace": { "policy": "host-owned" },
  "envManifest": "env.manifest.ts",
  "guidelines": ["native-ux"]
}
```

`workspace` declares application setup policy (backend, prerequisites, outputs and ports). Host preferences, worktree mode, icons,
and setup actions stay in T3 or Orca settings. `targets` describe app paths
and script roles; they do not select providers or deployments.

Doctor uses `pass`, `warn`, `fail`, and `info` statuses. Environment findings
use `error`, `warning`, and `note` levels; both output modes share the same
findings and exit outcome. The stable JSON envelope is:

```json
{
  "schemaVersion": 1,
  "command": "doctor",
  "ok": true,
  "exitCode": 0,
  "projectRoot": "C:/work/example",
  "result": {
    "summary": { "pass": 1, "warn": 0, "fail": 0, "info": 0 },
    "checks": [{ "id": "manifest", "status": "pass" }]
  }
}
```

Exit codes: `0` means success (warnings are allowed), `1` means findings,
conflicts, invalid configuration, or failed checks, `2` means usage error, and
`3` is reserved for compatibility with earlier versions; implemented command namespaces do not use it.

## Credential and environment contract

The fixed sequence reuses Gather's mechanism:

1. Read the nonsecret `.infisical.json` project reference.
2. Capture Infisical JSON on stdout for the selected environment/folder; parse
   in memory, normalize array/object shapes, and merge root values with the
   app-folder override.
3. Resolve logical entries and placements from the app-owned typed manifest.
4. Produce a redacted check/plan naming missing values and destinations only.
5. On explicit apply, use destination writers for generated `.env.local`,
   `.dev.vars`, Convex env, Worker secrets, GitHub values, or EAS variables.

There are no Infisical-generated dotenv files and no `infisical run` wrapper.
Missing values are named prerequisites, never fabricated. Generated outputs
remain valid; human-owned files are refused until ownership is transferred.
Public client values, private build credentials, runtime secrets, and
provider-generated URLs remain distinct classes. Providers exposing only
names cannot prove secret equality; checks must say so. Local preparation cannot write
shared EAS/GitHub settings or inherit a parent deployment accidentally.

## Command contract

| Command | Contract | Status |
| --- | --- | --- |
| `doctor [path] [--json]` | Read-only prerequisites, paths, scripts, manifest consistency, and declared capability state. | Implemented; static evidence only. |
| `scan [path] [--json]` | Bounded, sanitized inventory and review candidates. | Implemented; findings require source and product review. |
| `env check/plan/apply [environment]`, `env generate` | Captured source, explicit placements, redacted results, owned destination writers. | Implemented; production and pruning retain explicit safeguards. |
| `workspace prepare` | Install/build, canonical environment, isolated backend, scoped credential, backend environment, push, outputs, optional seed, readiness. | Implemented; provider/host pilots remain app adoption work. |
| `workspace clean` | Reconcile resources proven owned by the workspace; preserve modified files and unresolved resources. | Implemented; unsupported provider deletion remains pending or manual. |
| `workspace gc --dry-run/--apply` | Reconcile durable records after checkout removal. | Implemented; dry run is the inspection path. |
| `host plan/apply t3` | Merge native T3 actions while preserving user settings and refusing ambiguous replacements. | Implemented; pinned CLI must be available before dependencies exist. |
| `host plan/apply orca` | Produce setup/archive commands and register through a version-matched native adapter. | Registration required when no adapter is supplied; public Orca CLI has no settings setter. |
| `capabilities`, `recipe list/plan/apply/verify` | Detect, plan, apply and verify selected capability recipes. | Implemented; configuration receipts never prove live UX/provider acceptance. |
| `create <directory> --name <name>` | Scaffold the owned starter in an empty destination. | Implemented; infrastructure, branding, credentials and live acceptance remain explicit prerequisites. |
| `adopt`, `add <capability>`, `upgrade` | Apply selected recipes with ownership and conflict checks. | Implemented; customized app source needs deliberate resolution. |

`--json` changes presentation only. `--dry-run` returns the normal result
shape with proposed changes and performs no writes.

## Baseline ownership and verification map

Steps 1-12 and 14-16 are default baseline behavior. Step 13 (i18n) remains
explicit opt-in. App source, identity, and product behavior remain app-owned.

| Step | Default/opt-in | Owner | Verification |
| ---: | --- | --- | --- |
| 1. Package manager | Default pnpm; detect before migration. | CLI recipe/check | Lockfile detection, safe conversion plan, frozen install. |
| 2. Supply-chain settings | Default pnpm 11 policy; app-specific audited build allowlist. | Config recipe/check | Merge workspace policy, cooldown, private-scope exclusion, audit overrides. |
| 3. Package scripts | Default roles; custom ports, seeds, and build chains stay local. | Config recipe/check | Required role detection, conflict reporting, ordered build/deploy checks. |
| 4. Convex env | Default local/dev; preview/stg/production explicit targets. | Env CLI + app manifest | Consumer/placement consistency, issuer-domain name, selected-target checks, no empty writes. |
| 5. Cloudflare deploy | Default Workers shape for new config; preserve existing names/vars/date. | Wrangler recipe/check | JSONC structure, env-name preservation, generated types, URL propagation. |
| 6. Editor/Biome/Claude | Default hygiene merge; customized settings preserved. | Config recipe + host adapter | LF/editor/test exclusions, managed merge, parent-env contamination audit. |
| 7. Shared packages/registry | Auth when needed; CLI/i18n app opt-ins. | Dependency recipe/docs | Registry has no committed token; clean install with user-level auth. |
| 8. PR previews | Default where app has preview delivery; names/secrets/seeds configurable. | Workflow recipe + env CLI | Isolated backend/Worker, minted URL at build, preview-only seed, comment/cleanup. |
| 9. Issue reporter | Default capability; preserve existing API/UI and report unsupported shapes. | App recipe/check | Server-only token, request validation, mocked GitHub outcomes, no client secret. |
| 10. Claude preview config | Default host adapter where supported; settings host-owned. | Host adapter | Correct scripts/port/watch; no duplicate provisioning. |
| 11. Workflow layer | Default managed layer; preserve local instructions/permissions. | Config recipe + plugin pointer | Idempotent hook/CI/permissions/managed-block merge and current references. |
| 12. Wrap-up | Default reporting; CLI never auto-commits. | CLI report/skill | Applicable checks, files, blockers, rollback, and receipt only after success. |
| 13. i18n | Explicit opt-in; package presence does not infer adoption. | Existing package + app recipe | Locale options, dictionary/interpolation parity, app glossary. |
| 14. Mobile viewport | Default browser CSS recipe; native behavior separate. | CSS recipe/browser check | Scoped iOS focus-zoom rule and browser review; preserve pinch zoom. |
| 15. PWA | Default capability; artwork is an explicit prerequisite. | Build recipe/browser check | Manifest, post-build service worker, client-only registration, no API precache. |
| 16. UI hygiene | Default conventions with bounded retrofit; layout/identity local. | App primitives/guidance/checks | Existing mechanisms detected, mechanism tests, separate visual review evidence. |

### Current app decisions

- Gather records baseline version 5, steps `[6, 9, 14, 15]`, auth 1, i18n 1
  (`en`, `nl`), and unknown `guidance` 2 with step 1. Preserve all records
  and unknown fields; do not infer completion from package presence.
- Workouts records baseline version 6, steps `[6, 14, 15, 16]`, auth 1, CLI 1,
  MCP 1, and i18n 1 (`en`, `nl`). Its repo-local CLI and seed scripts remain
  app-owned.
- Preserve Gather's staging/production deployment workflow and Workouts'
  production/dev Wrangler vars. Do not rename either app to a generic
  `env.dev` template; surface conflicts instead.
- Workouts' T3 action copies root/mobile `.env.local` from the parent. Step 01
  captures it only. Step 06 may replace it after isolated backend/output
  preparation is proven, preserving mode, icons, unknown keys, and actions.
- Preserve app/mobile identifiers, routes, branding, translations, and domain
  logic. Shared routing must not hardcode either app's paths or deployments.
- Host metadata observed 2026-09-21: T3 Code (Alpha) `0.0.42`; Orca `1.4.206`.
  Orca's guide exposes repo-owned setup policy (`create --setup
  run|skip|inherit`, `--run-hooks`) and host-owned settings/placement, but no
  repository settings update command. Keep that verification for step 06; do
  not invent an `orca.json`.

## Sanitized fixtures

Fixtures are under `packages/dev/tests/fixtures/` and are representative, not
whole app copies:

| Fixture | Captures |
| --- | --- |
| `gather-legacy/` | Legacy record, pnpm/package roles, current declarative env shape, custom stg/production and preview workflows, host absence, and wiring decisions. |
| `workouts-legacy/` | Legacy record, custom scripts, absent env manifest marker, T3 action, Wrangler dev/prod vars, mobile/EAS identity, preview/CI/CLI workflow shapes, and wiring decisions. |
| `workouts-proposed/` | Original proposed step 04 fixture, retained as historical input; current Workouts adoption is documented separately. |

App/provider identifiers, URLs, and example values are invented; relevant
dependency names, script roles, and version shapes are retained. No
`.env`, `.env.local`, `.dev.vars`, Infisical export, provider response, deploy
key, or token was read into a fixture. Workouts currently has no checked-in
`env.manifest.ts`; its legacy fixture records that absence, while the separate
`workouts-proposed/` fixture holds the future step 04 declaration.

## Evidence and remaining verification

Source evidence came from Gather's `env.manifest.ts`, `scripts/env.mjs`,
`scripts/env-source.mjs`, package/workspace/workflow files, and Workouts'
`scripts/setup-worktree.mjs`, `t3.json`, package/mobile/EAS/Wrangler/workflow
files. Actual source `.env*` files were not read.

Remaining work is to validate T3's schema and a host-created worktree, verify
Orca's machine-owned setup/archive registration, confirm provider CLI
delete/expiry behavior with isolated resources, and implement env/workspace/
host behavior and checks in later steps. Step 01 performed no live provider
operation.

## Drift decisions from the plan

- The original snapshot had baseline descriptor version 6 and skill prose hardcoding version 4. The current skill derives adoption from `FEATURE.md` (now version 7); historical app fixtures remain unchanged.
- Baseline per-provider credential steps overlap Gather's manifest routing. Provider authentication and setup remain prerequisites; environment routing is delegated to the shared manifest engine after authentication.
- Baseline's broad env-copy defaults overlap Workouts' T3 copy action and can transfer a parent deployment. Keep the existing action in the fixture; migrate it only after isolated preparation owns backend selection and final client outputs.
- Gather's staging/production deployment workflow intentionally differs from the baseline `env.dev` example. Preserve those environment names and report a conflict when a generic recipe would rename them.
- Stale workflow/plugin pointers are a step 11 concern. Thin skills should point to the installed plugin and current package README; they must not duplicate or silently delete app-specific guidance.
