# Appelent standardization: packages, recipes, operations, and guidance

Research and proposal, 21 September 2026. This is a discussion document, not an adopted architecture, implementation specification, or agent instruction source. Proposed command and package names below do not exist yet.

## Recommendation

Keep skills for judgment and explanation. Move repeatable setup, inspection, and lifecycle operations into a small Appelent developer CLI. Keep reusable behavior in versioned runtime packages. Generate code when the app should own it. Make standards independently checkable where that is possible.

The useful organizing unit is a **capability** such as mobile auth or environment management. A capability can have several delivery forms; it need not progress from prose to a package. A good guideline may remain a guideline permanently.

Start by combining Gather's environment tooling and Workouts' worktree setup into a shared developer tool. Prove it in both existing apps before building a general scaffolding framework.

## What exists today

The catalog lists five features: baseline, auth, cli, i18n, and mcp. Its three runtime packages are auth, cli, and i18n. Baseline mixes dependency configuration, CI, previews, PWA, issue reporting, UI mechanisms, and agent instructions in one apply procedure of over 1,100 lines. [Catalog README](/D:/Dev/appelent-packages/README.md), [baseline procedure](/D:/Dev/appelent-packages/skills/baseline/SKILL.md).

The project manifests record versions, options, and some numbered baseline steps. Gather records baseline 5 with selected steps and a `guidance` feature absent from the current five-feature catalog. Workouts records baseline 6 with selected steps. Neither manifest describes the mobile client, environment routing, or worktree lifecycle. These are adoption records rather than a complete, verified description of each app. [Gather manifest](/D:/Dev/gather/appelent.json), [Workouts manifest](/D:/Dev/workouts/appelent.json).

Gather has already implemented a substantial environment-management engine: a typed consumer manifest, Infisical root/app overrides, generated examples, checks, and writes to files, GitHub, Convex, Workers, and EAS. Workouts has a tested Node setup command that selects or creates a worktree-specific Convex deployment, can mint a scoped key, propagates the URL to mobile, and supports expiry and reruns. [Environment contract](/D:/Dev/gather/env.manifest.ts), [environment engine](/D:/Dev/gather/scripts/env.mjs), [worktree engine](/D:/Dev/workouts/scripts/setup-worktree.mjs), [worktree documentation](/D:/Dev/workouts/docs/worktree-setup.md).

Both apps already have Expo clients and app-local core packages. Mobile is absent from this catalog, although mobile guidance is available through separate installed skills. Incorporating mobile should connect that guidance to concrete installation, configuration, and verification rather than copy all of it into another skill.

## The delivery forms and their ownership

| Form | What it owns | Examples | Update mechanism |
| --- | --- | --- | --- |
| Runtime package: a hard dependency | Shared behavior used by a running app | Auth state handling; locale resolution; eventually stable native primitives | Semver package release, dependency bump, compatibility tests |
| Recipe: generated app-owned code | Initial wiring and code expected to diverge | Route layout, themed screen, provider composition, app configuration | Explicit migration with a reviewable diff; never blindly regenerate customized code |
| Developer CLI operation | Repeatable work on a repo or its resources | Environment routing, worktree preparation, resource cleanup, installing a recipe | Pinned tool version; repeatable operations with plans and structured results |
| Shared configuration or CI workflow | Mechanical rules and execution structure | TypeScript presets, lint configuration, required workspace checks, preview workflow | Versioned preset/workflow or a reviewed config migration |
| Guideline | A decision rule that needs context | Match skeletons to content; retain input after failure; prefer native controls | Versioned guidance with examples and scoped adoption; human/agent review |
| Skill | How an agent discovers, selects, and combines the above | Assess an existing app, choose a capability, interpret conflicts, perform device review | Thin plugin skill referencing the canonical capability and executable commands |
| Verification | Evidence that a rule or capability is satisfied | Secret exposure checks, locale completeness, configured release environment, loading-state tests | Tests, static checks, CLI doctor, or explicit manual review evidence |

A CLI is itself distributed as a package, but that does not make it an application runtime dependency. A preset is also often an npm package; the important distinction is ownership and how an upgrade reaches consumers.

**Example: loading screens.** The guideline says that an initial content load should show a skeleton matching the expected layout, keep already loaded content during refresh where appropriate, and avoid repetitive screen-reader announcements. A primitive supplies accessible skeleton blocks. The app composes the skeleton for its own screen. A recipe can create an initial loading branch. A behavior test can exercise the branch. A screenshot/device review judges whether its shape actually matches the content. A lint rule finding a `Skeleton` import cannot prove that the UX is good.

This division already appears in [Workouts' skeleton primitives](/D:/Dev/workouts/apps/mobile/src/ui/skeleton.tsx), its [loading-state test](/D:/Dev/workouts/apps/mobile/src/screens/nutrition-day-loading.test.tsx), and its [screen/device contract](/D:/Dev/workouts/apps/mobile/DESIGN_SYSTEM.md). Extract the common rule and stable mechanics; leave the nutrition layout and Workouts visual identity in the app.

## Candidates, prioritized

| Candidate | Evidence in the apps | Recommended form and priority |
| --- | --- | --- |
| Environment and credential routing | Gather's typed manifest and Infisical tooling route values to several consumers | **First:** developer CLI engine + typed app manifest + provider adapters. App declares requirements; Infisical owns secret values. |
| Worktree preparation and cleanup | Workouts' setup script; both repos use `.worktreeinclude`; setup metadata currently lives inside the checkout | **First:** lifecycle CLI + small editor hooks + durable resource ownership records. Add cleanup and recovery, not just setup. |
| Verification across web, core, backend, and mobile | Workouts explicitly runs mobile typecheck/Jest in CI; Gather's CI runs root checks and env validation | **First:** declared verification targets + CI recipe + doctor. Inspect actual coverage instead of treating a green root command as sufficient evidence. |
| Mobile foundation | Both `apps/mobile/package.json` files and `eas.json` files contain similar Expo/dev-client/build setup | **Next:** recipe for Expo Router, identifiers, providers, native config, deep links, dev builds, and workspace scripts. Keep app shell/navigation app-owned. |
| Native auth | Both apps have `src/auth/usePasswordSignIn.ts`, `clerkErrors.ts`, configuration, and Convex providers | **Next:** small native/headless auth package for stable shared behavior, plus wiring recipe. Inject app copy and config; app owns routes, tenant policy, and user provisioning. |
| Native localization and preferences | Both mobile clients implement a locale provider and persistence. Workouts already imports `@appelent/i18n/core`; Gather combines core messages with mobile messages | **Next:** extend i18n with a native adapter if its interface fits both apps. Keep translations and domain vocabulary app-local. Ensure the web entry does not import Expo. |
| Mobile release configuration | Both EAS configs name environments/channels; Gather includes explicit OTA update scripts | **Next:** release recipe + executable checks + CLI operations. Validate build/update environment, native compatibility, and signing readiness. Store submission remains an explicit operation. |
| Core workspace structure | Both use `packages/core`; Workouts builds its core for backend consumption | **Next:** workspace recipe and build-order checks. Share the arrangement; do not merge household and workout domain code. |
| UI states, forms, and native interactions | Existing baseline step 16; Workouts' form interface, native platform files, and design system | **Next:** split guidelines, primitives, recipes, and evidence. Start with guidance and app-owned examples; package only repeated stable behavior. |
| CI, deploy, and preview lifecycle | Both preview workflows provision Convex and Workers, then remove the Worker on close | **Next:** common orchestration/workflow with app parameters and seed callbacks; reconcile resource cleanup. This improves an existing baseline capability. |
| Reference seeds versus sample data | Gather separates catalog and household seeds; Workouts has reference and test-user seeds | **Next:** execution contract and environment checks. Seed content and domain-specific deletion remain in each app. |
| Image preparation and storage lifecycle | Gather's photo presets and typed stored-file registry; Workouts' native photo manager | **Later:** small image-preparation helpers if semantics converge; recipes/guidelines for upload and cleanup. App owns retention, file references, and authorization. |
| Account lifecycle | Gather has account deletion and group cascades; Workouts has data export | **Later:** feature checklist and integration recipe. Each app owns what deletion/export means for shared or personal data. |
| Issue reporting and PWA | Already present in baseline, with app-local code and SW generators | **Later:** extract named capabilities and checks; package only mechanisms whose interfaces actually match. |
| Offline operation processing | Workouts has a persistent nutrition operation service; Gather has a separate availability model | **Research:** guidelines now. A universal offline sync package would prematurely encode app-specific conflict and ownership rules. |

Additional sources: [Gather mobile](/D:/Dev/gather/apps/mobile/package.json), [Workouts mobile](/D:/Dev/workouts/apps/mobile/package.json), [Gather CI](/D:/Dev/gather/.github/workflows/ci.yml), [Workouts CI](/D:/Dev/workouts/.github/workflows/ci.yml), [Gather previews](/D:/Dev/gather/.github/workflows/preview.yml), [Workouts previews](/D:/Dev/workouts/.github/workflows/preview.yml), [Gather file registry](/D:/Dev/gather/convex/lib/storedFiles.ts), [Workouts photo manager](/D:/Dev/workouts/apps/mobile/src/data/food-photo-manager.ts), [Workouts operation service](/D:/Dev/workouts/apps/mobile/src/data/nutrition-operation-service.tsx).

The CI observation is about different structures, not a claim that Gather checks no mobile code: Gather's root TypeScript configuration includes TS/TSX recursively, and mobile pure tests can run under a root test configuration. A target-aware check must establish which native behavior and native configuration are actually exercised.

## Proposed mechanism

Introduce a separately named developer tool, provisionally `@appelent/dev` exposing `appelent`. Preserve `@appelent/cli` as the library for an app's own user-facing CLI: it currently provides app login/config and domain command extension. It has a different credential model and audience. [Existing CLI contract](/D:/Dev/appelent-packages/packages/cli/README.md).

Keep the first implementation in this repo, with a small set of built-in capabilities. Avoid a plugin framework or a new orchestration service. Publish compiled Node code, pin it in consuming apps, and run it through stable repo scripts. Bootstrap must work before app dependencies are installed: use an explicitly versioned standalone tool installation/bootstrap path with GitHub Packages authentication already established. Do not create a loop where installing the tool requires the environment that only the tool can prepare.

Extend the existing `appelent.json` rather than introduce another competing project manifest. It should declare app identity, targets, enabled capabilities, nonsecret provider references, selected guideline sets, and intended workspace isolation. Keep detailed typed environment entries in `env.manifest.ts`; the project manifest references it. Native identifiers and EAS settings should have one canonical owner; generated projections can be checked for drift.

A capability descriptor declares supported targets, prerequisites, package dependencies, recipe/migration revision, config ownership, check identifiers, and guidance references. Baseline becomes a composition of named capabilities such as workspace, web, previews, PWA, and UI states. Migrate old numbered-step records explicitly. Unknown entries such as Gather's `guidance` should be reported as legacy/unresolved, not silently deleted.

Distinguish these statuses: desired, detected, verified, outdated, customized, and blocked. Track package semver, recipe revision, and guidance revision separately. A recorded feature version is not proof of installation or compliance. A recent manual review is evidence with scope and a timestamp, not an everlasting green check.

Illustrative command surface:

```text
appelent doctor
appelent env check local
appelent env plan local
appelent env apply local
appelent workspace prepare
appelent workspace clean
appelent workspace gc --dry-run
appelent add mobile --dry-run
appelent upgrade mobile --dry-run
```

Every mutating operation should expose a reviewable plan, have structured output/exit codes for agents and CI, preserve unrelated edits, and recover after partial failure. Use machine-readable JSON/config edits or narrowly supported transforms. If customized TSX cannot be changed confidently, return a precise conflict for a skill/human to resolve. Start with a small supported set of migrations; do not build a universal AST transformation system.

Recipes need explicit file ownership: fully generated, managed block/keys, or app-owned. Maintain an installation receipt for generated files and revisions. Reapplying unchanged state should produce no new diff; upgrading customized files should never overwrite them silently.

## Credentials and environment routing

Separate three kinds of state:

1. Persistent secret values and shared environment configuration in Infisical.
2. App-owned requirements and mappings in the committed manifest.
3. Ephemeral worktree outputs such as backend URLs, deployment-scoped credentials, and ports in ignored local state.

Resolve shared defaults, app overrides, then declared worktree outputs. Protect deployment selection from stale inherited values: applying shared dev secrets must never replace a worktree's isolated Convex URL or key. Limit every process to the consumers it needs. Worktree preparation must not synchronize its ephemeral values into shared EAS/GitHub environments.

Infisical supports child-process injection and explicit file export; prefer injection where tooling permits it and materialize only the required files. Developer login uses the provider's keyring-backed flow; CI should use scoped machine identities, preferably OIDC where supported. Appelent supplies routing and validation, not a second secret vault. [Infisical run](https://infisical.com/docs/cli/commands/run), [export](https://infisical.com/docs/cli/commands/export), [login](https://infisical.com/docs/cli/commands/login).

Gather's consumer distinction is worth preserving: public web/mobile build values, private build-tool credentials, server-runtime secrets, and developer-tool configuration have different destinations. Reject secret entries mapped to public bundle consumers. Generate examples without secret values. Never print credentials, blank missing destinations, or prune unrelated keys. Remote secret stores may expose names without values; doctor must report that it verified presence, not claim equality it cannot observe.

Extracting Gather's script requires engineering, not just parameterizing `gather`: its process runner uses a Windows shell, some writes pass values as arguments, and its destination routing is app-specific. Adopt shell-free argument handling where supported, prefer stdin/protected inputs for secrets, and test failure redaction and destination scoping. This is a source observation, not evidence of an observed credential leak.

## Worktree lifecycle

Let T3, Orca, or another host own Git checkout creation. Their hooks call the same Appelent preparation command inside the checkout.

Preparation should resolve a stable workspace identity, authenticate/bootstrap package access, install dependencies, select/create the intended backend, set required backend env before pushing functions, render web/mobile configuration, build shared packages when required, reserve ports, optionally seed isolated sample data, and verify readiness. Persist progress after each resource creation. A rerun resumes rather than creating another backend. Use a canonical repository/worktree identity with a collision-resistant identifier; basename and editor label alone are insufficient across multiple checkout roots.

Choose per-worktree backend isolation for concurrent backend work. Provide explicit shared-backend mode for situations where that tradeoff is intentional. Cloud dev deployments are attractive for physical mobile devices and inbound integrations; local backends need a persistent process and device-reachable addressing. Copying localhost to a phone is not sufficient. Convex documents both isolated local and cloud-agent deployments, expiring cloud deployments, and scoped keys. [Convex agent mode](https://docs.convex.dev/cli/agent-mode).

Cleanup stops only owned processes, releases owned ports, removes or expires owned remote resources using supported provider operations, revokes owned credentials where applicable, and removes generated local files. The host still owns checkout removal. Repeated cleanup should tolerate resources already absent and retain failures for retry. Do not treat a provider lookup error as proof that a resource is gone.

Store a nonsecret resource ledger outside disposable checkouts, with locking and references to workspace-local state. When a worktree vanishes without a hook, `gc --dry-run` can reconcile candidates against live Git worktrees and provider state. Require positive ownership evidence before deletion; remote expiry is a backstop, not the whole cleanup design. Keep credentials out of the ledger.

T3 supports automatic worktree setup actions; current upstream has an `async: false` setting for setup that must finish before agent work. Orca supports setup/archive hooks, but its current removal implementation can continue after archive-hook failure. Therefore cleanup needs an independent retry/reconciliation path. A supported T3 teardown hook was not established in this research. Installed versions and capabilities still need verification when implementing adapters. [T3 config](https://github.com/pingdotgg/t3code/blob/main/t3.json), [T3 script schema](https://github.com/pingdotgg/t3code/blob/main/packages/contracts/src/orchestration.ts), [Orca hooks](https://www.onorca.dev/docs/agents/hooks-memory), [Orca removal implementation](https://github.com/stablyai/orca/blob/main/src/main/ipc/worktrees/removal/execute-worktree-removal.ts).

Mobile adds two operational constraints: Metro/Expo ports must distinguish simultaneous workspaces, and opening a shared development build should explicitly select the intended Metro session. Installing every worktree as a separate signed app variant should be optional rather than the default.

## Mobile scope

Split mobile into foundation, auth, localization, UI guidance, verification, and release capabilities. Allow a web-only app to opt out without pulling native dependencies into its build.

Use native subpath exports or separate packages according to dependency isolation; test that importing a web entry never loads React Native/Expo. Align supported versions with a tested compatibility set. Keep app-specific provider composition, navigation, copy, backend schema, and theme tokens under app ownership.

Carry forward the EAS profile/environment contract already present in both apps. Bind update publishing to an explicit environment, and verify runtime compatibility before presenting OTA as available. A native dependency/configuration change needs a compatible native build; a successful JS typecheck cannot establish that. EAS signing remains managed through its provider rather than copied into worktrees by a generic secret export. [EAS environments](https://docs.expo.dev/eas/environment-variables/), [Expo runtime versions](https://docs.expo.dev/eas-update/runtime-versions/).

Use Workouts' device acceptance contract as a source for shared guidance: populated/empty/loading/error states, keyboard, safe areas, translations, accessibility sizing, and platform interaction. Keep its lime palette, nutrition forms, and fitness navigation local. Automated checks can verify configuration and behavior; device review remains responsible for visual hierarchy and interaction quality.

## Migration and validation

1. **Read-only inventory and doctor.** Normalize both apps' recorded capabilities without reapplying them. Add checks for environment declarations, target verification coverage, and selected backend identity. Report unsupported/customized states honestly.
2. **Shared environment and workspace engine.** Extract the existing scripts behind their current app commands, preserving behavior. Add cleanup/recovery and host hooks. Validate two simultaneous worktrees with distinct backends and ports; repeated setup; setup interrupted after resource creation; cleanup after checkout removal; secret absence from output; and no production destination touched by local preparation.
3. **Mobile foundation and release recipes.** Adopt both existing apps first, preserve their app IDs and UX, then verify a fresh fixture app. Test package installation/build order, authentication, locale persistence, device connection, CI coverage, and build/update environment pairing.
4. **Selective runtime extraction.** Compare native auth and locale behavior, extract only the common implementation, and keep app adapters small. Prove changes through both consumers. Defer broad UI and offline-sync packages until their variation is understood.
5. **Named capabilities and upgrades.** Split baseline gradually, add reviewed migrations and guidance adoption, and keep existing skill entry points as wrappers around the new tool. Skills focus on choices, exceptions, and review.

Prefer supported templates/config edits plus targeted migrations over a wholesale catalog rewrite. Packaging everything would create unnecessary coupling; leaving everything in skills would retain repeated, nondeterministic execution. A CLI-only generator would still leave runtime fixes and post-generation drift unsolved.

## Limits of this investigation

This review inspected local source/configuration and current upstream documentation. It did not execute environment apply, provision or delete resources, run either app, or validate live credentials. Local agent documentation contains some stale references; source/configuration was preferred when they differed. Package extraction candidates still require behavioral comparison and compatibility tests before promotion. Existing unrelated changes in the catalog checkout were left intact.
