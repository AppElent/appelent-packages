# Appelent standardization execution plan

Status: steps 01–04 completed and locally verified on 21 September 2026. Reusable package implementation for steps 05-14 is present as an unpublished candidate; local package and generated-consumer checks pass; app/provider/host/device pilots are tracked separately. See the [implementation record](../../research/2026-09-21-packages-implementation.md).

This plan supersedes the credential and workspace suggestions in the earlier [research proposal](D:/Dev/appelent-packages/docs/research/2026-09-21-standardization-proposal.md). It incorporates the user's corrections and the complete current baseline procedure. It is an execution artifact, not an additional standing agent-instruction surface. Feature behavior continues to live in skills and their referenced material; package consumption remains documented in package READMEs.

## Outcome and fixed constraints

An existing or newly created Appelent app can adopt a capability through a repeatable, reviewable operation. Shared behavior ships as packages; app-owned wiring ships as recipes; operating procedures run through a developer CLI; context-dependent decisions remain guidance. Each capability identifies how it is verified and upgraded.

The first release proves environment and workspace preparation in Gather and Workouts. Subsequent releases cover the current web baseline, new-project creation, and mobile.

Preserve these constraints throughout execution:

- **Credential flow:** reuse Gather's existing mechanism: Infisical JSON on captured stdout → in-memory values → app-owned typed manifest → explicit destination writers. No Infisical-generated dotenv files as intermediate input; no replacement with an `infisical run` wrapper. Existing Appelent-generated `.env.local`, `.dev.vars`, and mobile `.env.local` remain valid outputs where the manifest requires them. `.infisical.json` is a nonsecret project reference, not a credentials file.
- **Workspace host:** T3/Orca create, select, and remove worktrees and own their settings/actions. Appelent supplies the application preparation, verification, and resource-cleanup commands invoked by those settings. There is no new Appelent worktree manager.
- **Ownership:** preserve current app routes, branding, identifiers, translations, and domain logic. Expose conflicts instead of overwriting customized wiring.
- **Compatibility:** keep existing app commands working during extraction; preserve old baseline step numbers and partial-adoption records.
- **Scope:** this plan does not authorize a production deployment, credential rotation, account creation, or bulk app rewrite. Implementation operates on fixtures and isolated development resources before rollout.

## Sources and verified starting point

| Source | What the implementation should reuse |
| --- | --- |
| [Baseline skill](D:/Dev/appelent-packages/skills/baseline/SKILL.md) and [feature](D:/Dev/appelent-packages/skills/baseline/FEATURE.md) | Existing scaffold requirements, 16 numbered steps, opt-in i18n, merge semantics |
| [Gather environment manifest](D:/Dev/gather/env.manifest.ts) | Logical values, consumers, destinations, public/secret distinction, generated deployment outputs |
| [Gather environment engine](D:/Dev/gather/scripts/env.mjs), [source adapter](D:/Dev/gather/scripts/env-source.mjs), [source tests](D:/Dev/gather/src/lib/__tests__/envSource.test.ts), [manifest tests](D:/Dev/gather/src/lib/__tests__/envManifest.test.ts) | Existing reads/checks/writes, root/app precedence, redaction and generated-file ownership |
| [Workouts setup](D:/Dev/workouts/scripts/setup-worktree.mjs) and [tests](D:/Dev/workouts/scripts/setup-worktree.test.mjs) | Cross-platform process execution, deployment selection, scoped credentials, expiry, URL propagation, dry runs |
| [Workouts T3 settings](D:/Dev/workouts/t3.json) | Current default worktree mode and automatic synchronous action; presently copies root/mobile env files |
| [Workouts workspace docs](D:/Dev/workouts/docs/worktree-setup.md) | Existing setup contract and backend modes |
| [Gather mobile](D:/Dev/gather/apps/mobile/package.json), [Workouts mobile](D:/Dev/workouts/apps/mobile/package.json) | Native setup and dependencies already proven in real apps |
| [Workouts design contract](D:/Dev/workouts/apps/mobile/DESIGN_SYSTEM.md) | Screen states, native interactions, and device acceptance; app identity remains local |

T3's checked-in configuration supports worktree setup actions; Orca documents repository setup hooks in its settings. Use the installed host's supported schema when implementing, preserving user-defined actions. No Orca JSON filename or T3 teardown field is assumed by this plan. [T3 upstream configuration](https://github.com/pingdotgg/t3code/blob/main/t3.json), [Orca setup hooks](https://www.onorca.dev/docs/agents/hooks-memory).

The current baseline **adapts an already scaffolded app**. It does not itself supply the complete empty-directory TanStack/Convex/Clerk starter. New-project creation therefore gets its own implementation step.

## Delivery and ownership model

| Form | Owns | Upgrade path | First examples |
| --- | --- | --- | --- |
| Hard runtime package | Behavior shared by applications | Package release and dependency bump | Native auth behavior; native locale adapter |
| Recipe | Initial app-owned source and integration | Explicit migration with diff and conflicts | Providers, routes, Expo config, issue reporter |
| Developer CLI | Repeatable repo/resource operations | Pinned tool version | Environment routing, preparation, cleanup, doctor |
| Configuration | Mechanical rules and execution settings | Managed-key migration or versioned preset | pnpm, CI, T3 settings |
| Guideline | Context-dependent design decisions | Scoped guidance revision and review | Loading skeletons, mutation feedback, native UX |
| Skill | Agent selection, exception handling, and review | Thin plugin update | Apply baseline, adopt mobile, interpret doctor results |
| Check | Evidence a requirement is met | Test/check revision | Env visibility checks, configuration validation, device verification |

For loading screens specifically: shared guidance states when a skeleton is appropriate; reusable primitives provide rendering/accessibility behavior; app-owned code defines the actual shape; behavior tests cover loading; visual/device review judges the match. A component import does not prove compliance. Keep background refresh and mutation feedback distinct from initial content loading.

## Baseline migration map

This mapping is exhaustive for the current numbered steps. The initial extraction preserves their applicability and opt-ins. It changes the mechanism, not silently the product defaults.

| Existing step | Destination | Implementation and verification |
| --- | --- | --- |
| 1. Package manager | CLI recipe + check | Detect lockfiles, pin Node/pnpm, plan migration, preserve a working lockfile until conversion succeeds; frozen install verifies it. |
| 2. Supply-chain settings | Config recipe + guidance/check | Merge pnpm settings and known required build scripts. Audit-specific overrides remain app-specific; never import another app's vulnerability pins. |
| 3. Package scripts | Config recipe + checks | Merge canonical script roles, preserve customized commands and build chains, account for target build order. Seed function names remain app-owned. |
| 4. Convex env | Environment CLI + app manifest | Source values through the established mechanism; route to the selected dev/prod/preview target explicitly; generate examples and typed client validation. |
| 5. Cloudflare deploy configuration | Recipe + provider checks | Preserve existing environment names and identities; create configuration for a new app; run type generation. Select a compatibility date for creation, never advance it on every reapply. |
| 6. Editor/Biome/Claude hygiene | Config recipe + host integration | Merge line endings/editor settings/test exclusions. Audit env-copy patterns against workspace isolation. Copy allowlisted local settings only where needed. |
| 7. Shared packages/registry | Dependency recipe + package docs | Reuse auth; keep CLI/i18n opt-in. Configure registry without committed credentials; verify installation from a clean environment. |
| 8. PR previews | Workflow recipe + environment CLI | Per-PR backend/Worker, build with that backend URL, app seed hook, preview auth defaults, comment and cleanup lifecycle. |
| 9. Issue reporter | App-owned recipe + checks | Preserve server-only token and request contract; adapt routing/UI; test validation and failure handling. Mock GitHub during fixture tests. |
| 10. Claude preview config | Host adapter | Launch named project scripts with the correct web port and persistent backend watch. Keep this distinct from PR previews. |
| 11. Workflow layer | Config recipe + thin plugin pointers | Session/bootstrap hook, CI, permissions, managed instructions, verify stub. Preserve local customization and reference shared workflow skills instead of copying them. |
| 12. Wrap-up | CLI verification/report + skill | Run applicable checks, summarize changes/blockers, update adoption only for completed work. Human/agent owns commit workflow; CLI does not auto-commit. |
| 13. i18n | Existing runtime package + recipe/guidance | Preserve explicit opt-in. App owns messages/glossary; verify key and interpolation parity. Native adapter comes later. |
| 14. Mobile viewport | Web CSS recipe + browser review | Preserve zoom/accessibility intent. This is a mobile-browser fix, not native-mobile scaffolding. |
| 15. PWA | Recipe + build/browser checks | Manifest/icons/post-build SW/client registration. Preserve existing build tasks; test emitted artifacts and absence of API caching. Missing source artwork is an explicit input. |
| 16. UI hygiene | App-owned primitives + guidance/checks | Reuse existing toast/confirm/loading/empty/error mechanisms. Separate bounded retrofit from global UX review; leave layouts/theme local. |
| Unnumbered adoption/managed blocks | CLI receipt + instruction pointers | Preserve feature options and legacy partial records; update managed ranges only after successful work. |

Specific drift to resolve during step 01:

- `FEATURE.md` is baseline version 6, while the skill's adoption section still hardcodes version 4. Derive the recorded version from the descriptor.
- Baseline's manual per-provider credential steps overlap Gather's established manifest routing. Keep provider authentication/setup as prerequisites; reuse routing after that.
- Baseline's broad env-copy defaults and Workouts' T3 copy action can transfer a parent's deployment selection. Workspace preparation must select its own backend and render the final client outputs.
- Baseline's default `env.dev` shape differs from Gather's staging/production deployment workflow. Adoption must preserve supported app configuration, not rename environments to satisfy a template.
- Agent-specific text and workflow references need to match the currently installed plugin names; do not reproduce stale claims that skills are available to only one agent.

## Architecture for the first release

Introduce `packages/dev` with package name `@appelent/dev` and executable `appelent`. Keep `@appelent/cli` unchanged: it is the library for each app's user-facing CLI and app-user authentication.

Use one package with a few internal modules rather than a plugin framework:

```text
packages/dev/
  src/commands/       command parsing and structured results
  src/project/        manifest loading, detection, adoption receipts
  src/env/            source loading, placement planning, destination writers
  src/workspace/      prepare, identity, resource records, cleanup
  src/hosts/          native host configuration adapters
  src/recipes/        supported config edits and app-owned templates
  src/checks/         deterministic verification
  tests/             behavior tests and sanitized fixtures
```

Keep `appelent.json` as the application declaration and `env.manifest.ts` as the detailed environment contract. Extend the former with optional schema version, target paths, workspace policy, environment-manifest path, and guidance selections. Preserve existing `features`. Keep native host preferences in `t3.json` or Orca settings; do not duplicate them in `appelent.json`. Derive dependency versions from package metadata/lockfiles instead of copying resolved versions into another configuration.

The CLI distinguishes a read-only **plan**, an explicit **apply**, and **verification**. Planning may read providers when requested but performs no writes or provisioning. Results contain names, ownership, changes, conflicts, and check evidence, never credentials. Imported TypeScript configuration is trusted repo code; document that and keep its exported contract declarative.

File edits identify ownership as generated file, managed range/keys, or app-owned source. Reapplication is a no-op when state matches. Unsupported source shapes produce a conflict for a skill/human to resolve. Track recipe revisions separately from runtime package versions and reviewed guidance revisions.

## Sequence and milestones

Each numbered item is a separate implementation unit; split its package release and downstream adoption into separate PRs where needed. Dependency numbers refer to this plan, not baseline step numbers. Steps 01–04 are complete. Package-side follow-up and app adoption evidence are tracked separately below.

| ID | Unit | Depends on | Milestone |
| --- | --- | --- | --- |
| 01 | Lock contracts, baseline mapping, sanitized fixtures | — | Foundation |
| 02 | Developer CLI skeleton, manifest, and doctor | 01 | Foundation |
| 03 | Extract environment engine and migrate Gather | 02 | Environment |
| 04 | Add Workouts manifest and adopt the same engine | 03 | Environment |
| 05 | Shared workspace preparation | 04 | Workspace |
| 06 | Native T3/Orca configuration integration | 05 | Workspace |
| 07 | Cleanup, interrupted-run recovery, two-app pilot | 06 | First release |
| 08 | Deterministic web-baseline recipes | 02, 03 | Web scaffold |
| 09 | Delivery workflows and remaining web capabilities | 07, 08 | Web scaffold |
| 10 | New-project create flow and full baseline adoption | 09 | Web scaffold |
| 11 | Guideline ownership and thin skill entry points | 08; finalize after 10 | Catalog |
| 12 | Mobile foundation, workspace core, and CI | 07, 10 | Mobile |
| 13 | Native auth/localization extraction | 12 | Mobile |
| 14 | Mobile release and device verification | 12; regression after 13 | Mobile |

### 01 — Lock contracts and capture fixtures

- [x] Record current default/opt-in behavior for all 16 baseline steps using the mapping above; resolve the listed drift in the planned contract without rewriting apps.
- [x] Capture sanitized fixtures from both apps: package/workspace config, adoption records, environment declarations, host settings, workflow shapes, and representative customized wiring. Fixtures contain invented identifiers and values, never live env files.
- [x] Record the installed T3/Orca versions and supported configuration surfaces when those hosts are available. For Orca use its version-matched CLI guide/settings; retain an explicit verification task if unavailable.
- [x] Fix the first-release interface: env `check/plan/apply/generate`, workspace `prepare/clean/gc`, host `plan/apply`, doctor, and consistent `--json`/`--dry-run` semantics. Mark later `create/adopt/add/upgrade` commands as unimplemented until their steps land.

**Done:** every baseline requirement has an owner and verification method; the credential sequence and host ownership are unambiguous; existing configuration differences have explicit preserve/migrate decisions. No prerequisite requires copying live secrets into tests.

### 02 — Build the CLI foundation and read-only doctor

**Primary files:** new `packages/dev/package.json`, build/test config, README, and `src/project`, `src/checks`, `src/commands`; catalog root CI/scripts as needed.

- [x] Ship compiled Node code with a bin entry, supported Node/pnpm range, help, structured output, documented exit codes, and injectable provider/process dependencies.
- [x] Load legacy `appelent.json` unchanged; add a backward-compatible schema and migration plan. Unknown features remain visible as unresolved, including Gather's `guidance` entry.
- [x] Implement doctor for tool prerequisites, target paths, required scripts, env-manifest consistency, and observed-versus-recorded capability state. Read-only mode works without Infisical login.
- [x] Choose and document one bootstrap path: an exact-version standalone tool install available before app dependencies. Fresh machines establish private-registry access once through the existing setup. A host hook must not rely on a dependency that only its own setup would install.

**Checks:** legacy manifest round-trip; malformed config; missing prerequisites; JSON output; invocation from a path with spaces; packed-package clean install; no credentials in output. Run the new package's build/typecheck/tests and catalog validation for schema changes.

**Done:** doctor reports both apps accurately without modifying either. A clean checkout can invoke the versioned preparation tool before its `node_modules` exists.

### 03 — Extract Gather's environment engine

**Primary files:** `packages/dev/src/env/*`; Gather `env.manifest.ts`, `scripts/env.mjs`, `scripts/env-source.mjs`, their tests and package scripts.

- [x] Port normalization, root/app precedence, consumers/placements, checks, examples, and file/remote destination writers into the package. Parameterize app folder, environment mapping, and provider references.
- [x] Keep the current in-memory Infisical reader. Separate source loading, pure placement planning, and effectful writing. Preserve the distinction between secret, public client value, private build credential, and provider-generated output.
- [x] Preserve no-empty-write and generated-file ownership behavior. Make missing required configuration fail readiness; optional omissions remain explicit. Avoid claiming secret equality when a provider exposes only names.
- [x] Implement metadata-only plans, safe subprocess handling, controlled diagnostics, and owned-key pruning. Existing provider operations need explicit targets; a local-only workspace path must not update shared EAS/GitHub configuration.
- [x] Make Gather's existing commands thin delegates; keep their public behavior stable. Release the package before replacing the app's implementation, then migrate/remove obsolete duplicated tests after equivalent package coverage exists.

**Checks:** synthetic values containing quotes, Unicode, newlines, and shell metacharacters; missing/empty values; precedence; public-secret rejection; destination collisions; provider error redaction; human-owned file refusal; absent versus unreadable values; no raw Infisical export files. Compare old/new plans on sanitized Gather fixtures before the switch.

**Done:** Gather's existing env commands run through the shared engine, and its manifest remains the source of routing truth. Rollback is a package/wrapper revert; it requires no secret rotation or source migration.

### 04 — Adopt the same environment contract in Workouts

**Primary files:** new Workouts `env.manifest.ts`, provider project reference if needed, env wrappers/scripts, `.env.example`, tests; preserve existing app/mobile identifiers.

- [x] Inventory variable names and consumers from actual code, CI, native builds, and provider setup; use names and metadata only in reports.
- [x] Add a typed manifest with the same shared root/app override behavior and explicit Workouts targets. Match existing Infisical configuration; missing credentials are named prerequisites, never fabricated values.
- [x] Map web/mobile public URLs, Clerk configuration, backend env, package-install credentials, and selected worktree outputs.
- [x] Compare placements with current development behavior and switch wrappers only after checks pass. Preserve customized local files until an explicit adoption step transfers ownership.

**Checks:** Workouts-specific routing fixtures, generated examples, no production routing during local preparation, Gather regression suite.

**Done:** the same package supports both apps through configuration, with no hardcoded Gather paths or Workouts deployment names.

### 05 — Share workspace preparation

**Primary files:** `packages/dev/src/workspace/*`; Workouts setup wrapper/tests; Gather setup wrapper; optional workspace policy in both manifests.

- [ ] Extract Workouts' existing selection/provisioning logic. Keep existing `pnpm setup:worktree` options available through a compatibility wrapper.
- [ ] Use a durable workspace ID tied to canonical repository/worktree identity. Avoid basename/editor-only collisions and duplicate allocation when switching hosts.
- [ ] Implement ordered, resumable preparation: prerequisites/registry access → dependency install → build prerequisites → backend select/create → backend env → scoped credential → push → client outputs → optional seed → readiness. Adjust order where actual build/codegen prerequisites demand it and test that sequence.
- [ ] Resolve shared/app configuration first, then declared workspace-owned outputs. Verify inherited parent deployment keys cannot redirect writes. Local preparation targets local files and its selected isolated backend only.
- [ ] Respect host-supplied ports/context where supported; otherwise persist port choices and validate availability at process launch. Provide web/mobile run scripts that use the chosen ports. Setup itself returns rather than keeping dev servers attached.
- [ ] Keep `none/local/cloud` explicit. In cloud mode preserve expiry and scoped-key behavior. In local mode report the persistent backend process and device-reachable URL requirements. Seed only the selected development workspace.

**Checks:** repeated preparation; two same-basename directories; concurrent preparations of the same workspace; parent env contamination; env apply after preparation; no remote source secret changes; mobile URL pairing; install/push/seed failures; correct cleanup ownership records after partial provisioning.

**Done:** each app can prepare two workspaces with distinct selected backends. Rerunning one reuses its backend and preserves its client routing. Shared EAS/GitHub values remain untouched.

### 06 — Wire native host settings

**Primary files:** `packages/dev/src/hosts/*`; both apps' `t3.json`; Orca's supported repository settings/configuration surface; host documentation and fixtures.

- [ ] For T3, merge a setup action calling the shared preparation entry point. Preserve `defaultThreadEnvMode`, existing actions, icons, and other user settings. Replace Workouts' old env-copy action only when the new preparation path supplies all required values.
- [ ] Keep required preparation synchronous (`async: false` in the currently observed Workouts configuration). Add explicit run/check/cleanup actions where supported. Validate against the installed schema before writing settings.
- [ ] For Orca, use its native repository setup and archive settings through its supported interface. Discover the actual storage/API instead of inventing an `orca.json`. If settings are machine-owned, document and verify that registration independently from committed app configuration.
- [ ] Ensure host and agent SessionStart hooks do not each provision resources. Delegate both to the same locked, repeatable preparation logic when both can fire.
- [ ] Run ordinary project scripts for development; host adapters contain invocation/config mapping only. Keep backend and credential logic out of JSON command strings.

**Checks:** host config merge preserves unknown keys and actions; second application is a no-op; actual T3/Orca-created workspace runs preparation once and exposes readiness/failure correctly. Verify missing bootstrap credentials lead to actionable output, not an apparently ready workspace.

**Done:** users can create a workspace normally in either host and obtain the same app environment. Hosts remain responsible for Git worktree creation/removal. Unsupported teardown behavior is documented with an explicit cleanup action.

### 07 — Cleanup and failure recovery; first release gate

**Primary files:** workspace resource ledger, cleanup/reconciliation commands, provider cleanup adapters, host archive integration.

- [ ] Store nonsecret resource ownership and operation progress outside disposable checkout directories using OS-appropriate application state. Use workspace IDs, provider resource IDs, locks, and ownership checks; keep credentials out of the ledger.
- [ ] Implement cleanup of owned backend resources/credentials where supported, owned processes, port records, and generated files. Do not delete the host's checkout or shared provider resources.
- [ ] Implement `gc --dry-run` for workspaces removed without hooks and an explicit apply mode. Distinguish absent resources from inaccessible providers. Leave failed cleanup retryable and reported.
- [ ] Confirm supported provider delete/expiry operations against the installed versions. Use expiry as a fallback; report pending expiry rather than claiming deletion. Parent repository removal or unavailable ownership evidence requires retained records/manual resolution.
- [ ] Exercise the first release with both apps and both hosts: prepare twice; run web/mobile; interrupt after resource creation; recover; remove one workspace; verify the other still works; clean after checkout disappearance.

**Checks:** mocked failures at each lifecycle boundary, two-workspace ownership, stale process IDs, provider outages, lost hook, repeated clean, ledger lock contention. Real pilot uses isolated development resources; report identifiers and outcomes without secrets.

**Done:** documented evidence covers the full first-release matrix. Rollback restores old host actions and app wrappers; already-created resources remain discoverable for cleanup by the pinned tool version.

### 08 — Extract deterministic web-baseline recipes

**Scope:** baseline steps 1–7 and the mechanical configuration parts of 10–11.

- [ ] Implement detect → plan → apply → verify for package-manager setup, pnpm policy, scripts, registry mapping, line endings, Biome/editor settings, Wrangler config, and generated-type prerequisites.
- [ ] Adopt a small named recipe set instead of a general-purpose generator framework. Parse JSON/JSONC/YAML structurally; preserve comments/customized content where feasible and surface unsupported edits as conflicts.
- [ ] Route Convex environment work through the shared engine. Read auth package consumption from its README; do not expand the package's claimed responsibilities to app-owned providers.
- [ ] Split host setup from ordinary agent session initialization. Merge managed instruction blocks and permissions narrowly; preserve human sections and project-specific verification maps.
- [ ] Add recipe receipts and explicit upgrade transforms. Update adoption only after successful verification; retain incomplete progress for resumable work.

**Checks:** new fixture, Gather fixture, Workouts fixture; all managed edits are idempotent; partial baseline records remain partial; customized scripts and environment names survive; failed apply does not stamp completion.

**Done:** the supported subset can be applied without an agent manually rewriting config. All deferred code/context choices are precise reported conflicts.

### 09 — Extract workflows and remaining web capabilities

**Scope:** baseline steps 8–9, CI from 11, and 14–16; reuse existing i18n feature for 13.

- [ ] Build preview/deploy/CI recipes from common behavior while keeping triggers, branch names, environments, seed entry points, and target checks configurable. Avoid duplicate CI when another deployment workflow already owns the gate.
- [ ] Integrate preview secret names and Convex defaults with the environment manifest; preserve dynamically supplied deployment URLs. Keep preview resource ownership separate from local workspace ownership.
- [ ] Implement issue-reporting and PWA recipes for supported source shapes. Preserve existing APIs/UI and build chains; require app artwork rather than fabricating a production asset.
- [ ] Implement UI-hygiene primitives as app-owned recipes initially, with bounded retrofit and test contracts. Applying the feature does not claim every screen passed visual review.
- [ ] Validate legacy cleanup assumptions with current provider support; replace swallowed failures with explicit outcomes when introducing shared orchestration.

**Checks:** generated workflow structure, provider calls mocked, preview URL used at build time, seed invoked against preview only, root/native/core coverage accounted for; PWA output artifacts; issue-route validation; confirm/toast behavior. Real deployment verification is a separate explicit pilot step.

**Done:** every relevant baseline requirement has executable wiring or a documented app-specific/manual task; no capability disappears in the extraction.

### 10 — New-project creation and existing-app adoption

**Primary files:** CLI `create/adopt/add/upgrade` entry points, supported starter fixture/template, baseline descriptor, migration mapping and acceptance tests.

- [ ] Separate `create <directory>` from `adopt` for an existing repo. Select a tested, versioned upstream starter or owned minimal starter during this step; record its exact version/source and supported stack. Do not shell out to unpinned `latest`.
- [ ] Collect the minimal app identity, web/mobile targets, provider references, host choices, and optional locales. Default mobile/i18n to explicit opt-in; preserve the current web baseline defaults until changed deliberately.
- [ ] Generate into an empty directory, then apply the same recipes used for adoption. Report provider/account prerequisites separately from files successfully created; do not report a runnable app before readiness checks pass.
- [ ] Migrate baseline versions/step records using the explicit mapping. Never infer full adoption from package presence or erase customized/unknown entries.
- [ ] Pilot adoption on both existing apps; verify a fresh web fixture with selected auth, PWA, reporter, and optional i18n. Repeat apply/upgrade to establish no-op behavior and conflict handling.

**Done:** a new scaffold and an existing app use the same capability implementations. The bootstrap receipt reports completed, blocked, and manual tasks truthfully. Existing apps retain their product behavior and configuration choices.

### 11 — Publish guidelines and simplify skills

**Primary files:** existing feature `SKILL.md` and linked `references` files, feature descriptors, command front doors, plugin manifests, catalog validators/tests. Use the existing mobile/workflow guidance owners when applicable.

- [ ] Make guideline references canonical and scoped: web UI states, native interactions, environment practices, and device acceptance. Keep app-specific visual identity and domain vocabulary local.
- [ ] Turn apply skills into discovery, option selection, CLI invocation, conflict resolution, and review instructions. Include command names and links, not duplicate implementation recipes now owned by the package.
- [ ] Preserve old step selectors as compatibility aliases. Derive feature versions from descriptors; separate guidance review status from code installation status.
- [ ] Correct stale copied workflow references through current plugin pointers. Preserve divergent app-specific material until reviewed; do not delete it merely because a directory name matches an old template.
- [ ] Bump both plugin versions together when skills/commands change; update feature versions and tests where their contract changes. Run `pnpm validate:catalog` and relevant lint checks.

**Done:** one canonical home exists for each rule and implementation. A skeleton guideline is discoverable during screen work, while installation/checking runs without reinterpreting a long skill. Human/device review is still shown as required evidence where appropriate.

### 12 — Add mobile foundation and workspace verification

**Primary files:** mobile/core-workspace recipes and checks; both apps' workspace/package/CI configuration; existing mobile provider/config integration.

- [ ] Add a native-mobile capability distinct from baseline's mobile-browser and PWA steps. Generate Expo Router setup, app identifiers, deep-link scheme, providers, safe-area/splash wiring, dev-client scripts, and EAS development configuration.
- [ ] Adopt existing apps before attempting a fresh mobile fixture. Preserve bundle IDs, EAS project IDs, routes, theme, and current dependency compatibility.
- [ ] Standardize the `packages/core` arrangement and dependency/build order where required. Keep household/fitness domain code in each app. Support each app's source/build resolution through tested configuration, not a forced folder move.
- [ ] Declare verification targets for web, backend, core, mobile TypeScript, pure logic tests, and native UI tests. Inspect actual coverage; Gather's root checks may already cover part of mobile.
- [ ] Connect mobile run actions to the prepared workspace's backend and Metro port. Document physical-device reachability and the intended dev-client session.

**Checks:** web build still excludes native-only dependencies; core resolves in each consumer; correct backend on device; auth and navigation smoke; supported Android/iOS build configuration; explicit CI target coverage.

**Done:** both existing apps adopt the recipe without UI rewrites, and a new web+mobile fixture can authenticate against one prepared backend. Mobile checks are visible in CI rather than assumed from root success.

### 13 — Extract repeated native runtime behavior

**Scope:** native auth and locale/preferences only initially. Package names/entry points are decided from actual dependency isolation.

- [ ] Compare both implementations and enumerate differences before extracting: Clerk generation/finalization, error handling and translated copy, auth guards, token cache, user provisioning, locale selection/persistence, and sign-out cleanup.
- [ ] Extract stable auth behavior into a native/headless module. Inject configuration and app messages; leave navigation and app-user provisioning outside it.
- [ ] Extend i18n through a native adapter or isolated entry point that cannot import Expo from the web entry. Preserve app-owned dictionaries and glossary.
- [ ] Migrate one consumer, then the second; remove duplicated implementation only after equivalent behavior is verified. Update package READMEs and the recipes that wire them.

**Checks:** sign-in success/failure, guard transitions, missing config, sign-out, locale persistence/device fallback, interpolation parity, web/native import isolation. Perform the authentication/device regression on both apps.

**Done:** the same runtime modules serve both consumers through small app interfaces, with no app-name conditionals or broadened package surface to hide domain differences. Rollback is a dependency/wiring revert.

### 14 — Mobile release and device acceptance

**Primary files:** release recipe/checks, EAS configuration, app scripts, mobile skill references and acceptance evidence.

- [ ] Standardize profile/environment/channel alignment and explicit update commands from the existing configurations. Keep signing and store identities under the provider's management.
- [ ] Check runtime compatibility and report when a native build is required. Distinguish preparing release configuration, creating a build, publishing an update, and submitting to a store as separate actions.
- [ ] Establish device acceptance for both locales, loading/empty/error states, keyboard, safe areas, accessibility sizing, and changed interactions. Reuse existing mobile guidance rather than cloning it.
- [ ] Verify the workflow on an internal build before a production release. Store-account/manual prerequisites remain named outstanding work.

**Done:** a prepared app can produce a correctly targeted internal build/update with recorded device evidence. The tool does not label typecheck alone as native readiness or automatically submit to stores.

## Validation and release discipline

- Package changes: run the affected package's build, typecheck, and behavior tests; test its packed distribution before downstream installation.
- Catalog changes: run `pnpm validate:catalog`, update pinned version assertions, and bump both plugin manifests for skill/command changes.
- App changes: run the app's actual applicable check/typecheck/test/build commands plus declared native/core targets. Baseline source contains some stale script assumptions; the current package manifests control the commands.
- Credential/lifecycle tests use synthetic values and fake providers first. Integration pilots use isolated development resources with recorded ownership. Never snapshot actual credentials or raw provider output.
- Dependency sequence: package release → consuming app dependency/wrapper change → app verification → retire duplicated code. Keep old wrappers until both apps prove compatibility.
- A completed implementation unit records touched repos, checks run, known limitations, upgrade path, and rollback/resource disposition. Do not stamp a capability verified merely because its recipe was applied.

## Later candidates, deliberately outside the first releases

After the preceding milestones, assess focused image-preparation helpers, file-retention recipes, account deletion/export recipes, and issue-reporting/PWA runtime extraction. Keep seed data, deletion cascades, navigation, branding, and domain schema app-owned. A universal offline-sync package or general mobile design-system package requires a separate design decision supported by both consumers' actual needs.

## Starting instruction

Begin with **01**, then **02**. Treat **03–07** as the first useful release: two apps, native host configuration, the existing credential mechanism, isolated prepared workspaces, and retryable cleanup. Continue to the web and mobile scaffold milestones only after that release's acceptance matrix passes.

## Execution record: steps 01 and 02

Completed locally on 21 September 2026 using separate contract/fixture and CLI
implementation subagents, followed by independent review and integration checks.

**Delivered**

- [Developer contract](../../../packages/dev/docs/contracts.md): all 16 baseline
  steps, default/opt-in behavior, ownership and verification, preservation
  decisions, credential flow, host ownership, and future command interfaces.
- [Sanitized fixtures](../../../packages/dev/tests/fixtures/): Gather and Workouts
  legacy records and representative configuration/wiring. Workouts's proposed
  environment manifest is separate from its current legacy fixture.
- [Developer CLI](../../../packages/dev/README.md): compiled `@appelent/dev`
  version 0.1.0 with `appelent doctor`, JSON/human output, safe manifest/schema
  handling, migration suggestions, and explicit unimplemented-command exits.
- Standalone archive installation check, root script/lockfile integration, and
  a CI matrix for Windows/Linux with Node 22.15.0 and Node 26.

**Verification**

| Check | Result |
| --- | --- |
| Package build and typecheck | Passed |
| Package regression suite | 32 tests passed across 5 files |
| Package lint | Passed, 36 files checked |
| Root integration formatting | Passed |
| `pnpm test:dev-package` | Passed: packed install, executable, schema and linked contract, path with spaces, bare app without dependencies, reserved commands |
| `pnpm validate:catalog` | Passed, including 27 catalog/plugin tests |
| Gather doctor | Exit 0: 10 pass, 3 warnings, 0 failures, 3 informational checks; 3 targets and 23 static environment entries detected |
| Workouts doctor | Exit 0: 9 pass, 2 warnings, 0 failures, 4 informational checks; 3 targets detected; absent environment manifest reported |
| App working-tree status | Unchanged in Gather and Workouts before/after the read-only checks |

Local execution used Windows, Node 26.7.0, and pnpm 11.8.0. The additional
Linux/minimum-Node combinations are configured in CI and have not been run on
GitHub by this task. The packed smoke check exercises invocation outside a
package-manager script and before an app has `node_modules`.

**Limits preserved in the reports**

- Both legacy apps have no declared targets; detection is observation rather
  than an assertion of complete verification coverage.
- Gather's `guidance` and Workouts's `mcp` records remain intact and unresolved
  because this release has no observation rule for those capabilities.
- Environment inspection parses literal TypeScript declarations without
  importing the project. Function-computed destinations and provider state
  remain unverified. CLI installation evidence does not prove authentication.
- Installed host versions were recorded as T3 0.0.42 and Orca 1.4.206. Applying
  native settings and testing actual host-created workspaces remain step 06.
- Version 0.1.0 is local and unpublished. A tarball install proves standalone
  bootstrap; registry publication and downstream adoption have not occurred.
  `env`, `workspace`, `host`, `create`, `adopt`, `add`, and `upgrade` return exit 3.

Only appelent-packages was changed. No app migration, secret retrieval,
resource provisioning, deployment, commit, push, or publication occurred.
Rollback is removal/reversion of the new package and catalog integration;
there are no provisioned resources to clean up. The next implementation unit
is **03: extract Gather's environment engine**.

## Execution record: steps 03 and 04

Implemented and verified on 21 September 2026 with separate shared-engine,
Workouts-adoption, and provider-contract subagents, followed by integration review.

**Delivered**

- Published `@appelent/dev@0.2.0` to GitHub Packages after package tests,
  typecheck, lint, build, and a clean packed installation. Both apps pin that
  exact registry release; each lockfile adds only its importer, package, and
  snapshot entries. Unrelated existing dependency versions are preserved.
- Shared `appelent env check|plan|apply|generate` and `@appelent/dev/env` API.
  App manifests retain routing and provider references. Infisical JSON stays in
  memory, with explicit project selection and ordered root/app overrides.
- Safe provider commands, redacted JSON/human results, required-value failures,
  no-empty writes, generated-file ownership, file preflight, literal-dollar
  handling for Vite/Expo, path/symlink protection, and local-only file operations.
  Metadata-only ownership records restrict pruning to prior successful writes;
  other active routes and owners are preserved. Entirely retired destinations
  and untracked keys require explicit manual retirement.
- Gather's former implementation is replaced by thin shared-package delegates.
  Its 23 entries and all 101 placements are preserved: local 27, preview 26,
  stg 26, production 22. Synthetic shared plans matched its original routing
  before the switch. Its source-helper consumption tests now use the shared API.
- Workouts has an 11-entry typed manifest covering web/mobile public values,
  backend configuration, CI/EAS credentials, and workspace outputs. It uses
  Gather's nonsecret Infisical project reference, `/` then `/workouts`, and the
  established canonical source names. Consumer variable names, app identities,
  and `scripts/setup-worktree.mjs` remain unchanged. Its selected backend URLs
  and scoped workspace key remain supplied outputs, not overwritten source values.
- Both apps expose `env:check`, `env:plan`, `env:apply`, and `env:generate`, with
  generated placeholder examples and documented ownership/source prerequisites.

**Verification**

| Check | Result |
| --- | --- |
| Shared package build, typecheck, lint | Passed; 51 files checked by Biome |
| Shared package regression suite | 59 tests passed across 9 files |
| Packed standalone install | Passed; bin/schema/contracts, path with spaces, no app dependencies, typed manifest loading, credential-free generate/check, JSON and reserved commands |
| Catalog validation | Passed; 27 tests |
| Registry release | Published and fetched metadata for exact version 0.2.0 |
| Gather manifest/routing regression | 24 tests passed; static env check has no findings |
| Gather web/core typechecks and production build | Passed |
| Gather full suite | 1,757 passed; 20 failed in unchanged group navigation/sidebar, account, food, and maintenance tests |
| Gather broad formatting check | 44 existing errors outside the environment migration |
| Gather mobile typecheck | Five existing typed-route errors involving settings/labs routes |
| Workouts manifest + existing worktree setup tests | 27 passed |
| Workouts full suite | 344 passed across 39 files |
| Workouts web/core/mobile typechecks, formatting, production build | Passed |
| Workouts installed env generate/check and executable version | Passed against 0.2.0; no stale example or manifest findings |

The unrelated Gather failures were left intact. App UI and domain logic were not changed by this unit. Package verification ran locally on Windows with
Node 26.7.0 and pnpm 11.8.0; the configured Linux/minimum-Node CI matrix has not
been executed remotely by this task. Workouts tests were run sequentially after
its core build to avoid testing while that package's output was being rebuilt.

**Operational limits and next step**

No live Infisical values were fetched and no destination `env apply` commands
ran against either app. No provider destinations were applied, provisioned, or deployed. The existence
and contents of `/workouts` overrides remain an operator/provider prerequisite;
source names are declarations, not evidence that every required value exists.
Provider tests used synthetic values and installed CLI help/source contracts.
Name-only checks report their inability to prove value equality. EAS uses its
CLI's documented argv value transport; raw provider output is suppressed.
The installed Convex CLI rejects explicit deployment selectors when a conflicting
deployment-scoped key is loaded from project dotenv files. Such configurations
fail rather than silently redirecting; explicit workspace credential binding is
part of step 05, not claimed by this release.

Step 05 (shared workspace preparation) and subsequent host/cleanup work remain
unstarted. Rollback is reverting app dependency/wrapper/manifest adoption; the
published 0.2.0 artifact remains available. No application resources require
cleanup. Changes in the three repositories are uncommitted.

## Package implementation and separate app rollout

The next package candidate is `@appelent/dev@0.3.0`; native runtime exports ship
in the auth/i18n package candidates. Registry publication is a separate release
step. The current phase edits the packages repository only.

- [Gather implementation plan](2026-09-21-gather-adoption.md): eight ordered units with dependencies, app-specific acceptance and rollback.
- [Workouts implementation plan](2026-09-21-workouts-adoption.md): eight ordered units retaining existing setup semantics and the confirmed shared Infisical project with `/workouts` overrides.
- [Capture workflow](../../../skills/capture-feature/SKILL.md): implement the reusable form from app evidence; never stamp app adoption from a capture alone.
- [Scan workflow](../../../skills/scan-codebase/SKILL.md): adoption gaps, reusable contributions, engineering improvements and evidence-backed product hypotheses.

Package fixture tests establish command/configuration behavior. They do not
complete the plan's two-host lifecycle pilots, real provider expiry/revocation,
clean EAS builds, device acceptance or app rollout. Those checks must be recorded
in the relevant app plan rather than collapsed into a single installed version.
