# Package and plugin ownership migration

Date: 2026-09-22. Historical plan, superseded in part by the user's subsequent development-plugin decision.

Implementation update: development now owns app-wide capability guidance; web/mobile retain platform procedures; workflow includes capture, scans, and repository maintenance. The standalone packages plugin is retired. Guideline deployment is implemented. Package registry/publisher cutover, publication, plugin installation, and app adoption remain separate. See agent-plugins/MIGRATION.md for the implemented routing; the original proposal below is retained as history.

## Decision

Make `AppElent/appelent-packages` the canonical source and publisher of reusable runtime libraries and the developer CLI. Make `AppElent/agent-plugins` the canonical source of agent skills, goal-based routing, plugin manifests, and marketplace distribution.

The existing local marketplace repository is `D:\Dev\agent-plugins`, with remote `https://github.com/AppElent/agent-plugins.git`. This plan interprets the user's reference to `appelent-plugins` as that repository.

Keep the established `web`, `mobile`, and `workflow` plugins. Merge the recently created skills into those plugins. Retire the newly assembled standalone `appelent` plugin after the merged replacements pass validation. Its local `0.5.0` bundle has not been published or installed in this task.

This supersedes the plugin distribution and repository ownership portions of the September 21 implementation plan and subsequent standalone plugin work. Preserve the CLI, native packages, recipes, credential mechanism, and app adoption plans; revise their ownership references.

## Evidence and limits

- The inspected `agent-plugins` checkout is clean at `70c72ae`. Its marketplace already offers `mobile`, `web`, and `workflow`, each at `1.0.0`, with portable, Claude, and Codex manifests.
- It also contains `packages/auth`, `packages/cli`, and `packages/i18n`, all at `0.2.0`, plus a package publishing workflow. Its contributor guidance currently assigns runtime libraries to this repository.
- Normalized source comparison found the CLI library copies equivalent apart from package metadata. The new native auth/i18n exports and `@appelent/dev` are in the packages checkout. Reconfirm the comparison at implementation time.
- The packages checkout contains substantial uncommitted work. Preserve it, including unrelated pre-existing changes. Never replace entire directories merely because the other repository has a similarly named directory.
- Registry versions, package repository associations, and workflow permissions have not been verified. Local version numbers are candidates, not evidence of a published release.

## Ownership model

| Kind | Canonical owner | Examples and boundary |
| --- | --- | --- |
| Runtime packages | `appelent-packages` | `@appelent/auth`, `@appelent/i18n`, and `@appelent/cli`; stable imported APIs, including native exports |
| Developer automation | `appelent-packages` | `@appelent/dev`, exposing `appelent`; deterministic scaffolding, environment operations, workspace lifecycle, diagnostics, scans |
| Templates and migrations | `appelent-packages` | Recipe files, generated starter code, schema validation, conflict detection, upgrade logic, receipts |
| Measurable technical rules | `appelent-packages` | Doctor checks and recipe verification, with findings the agent can explain |
| Design and engineering guidelines | `agent-plugins` | Skeletons for content loading, state design, accessibility judgment, mobile interaction and release guidance |
| Agent procedures | `agent-plugins` | Choosing commands, inspecting previews, interpreting findings, capturing features, scanning a codebase, maintaining the repositories |
| Human adoption procedures | `agent-plugins` | `FEATURE.md` instructions and adoption evidence; they describe how to adopt a capability, not its executable implementation |
| Application decisions and configuration | Gather / Workouts | `appelent.json`, environment manifests, app identity, provider bindings, domain behavior, dependency pins, adoption evidence |

For example, loading-state guidance belongs in a plugin. A reusable skeleton component can become a runtime package when actual shared behavior justifies it. A recipe can install and wire that component. A check should report objectively detectable omissions; it should not claim to assess whether every loading experience is appropriate.

Keep both CLI names explicit: `@appelent/cli` builds an application's own user-facing CLI; `@appelent/dev` provides the Appelent development tool. They have different consumers and release responsibilities.

## Proposed layout

```text
appelent-packages/
  packages/
    auth/                 # web and native runtime APIs
    i18n/                 # web and native runtime APIs
    cli/                  # app-user CLI library
    dev/                  # appelent binary, recipes, schemas, checks
  scripts/                # package and generated-consumer verification
  docs/                   # runtime contracts, architecture, migration plans
  .github/workflows/      # runtime CI and the sole package publisher
  CLAUDE.md               # concise repository-specific contributor instructions

agent-plugins/
  plugins/
    web/                  # web adoption, baseline, auth/i18n, app CLI, MCP
    mobile/               # native foundation, design, audit, release
    workflow/             # developer CLI use, capture, scanning, repo maintenance
  scripts/                # marketplace validation, distribution, setup
  tests/                  # skill routing, manifests, compatibility smoke tests
  .agents/plugins/        # Codex marketplace
  .claude-plugin/         # Claude marketplace
```

Do not add a fourth plugin for the new developer tooling at this stage. `workflow` already owns engineering work across platforms. A future split should be justified by separate users or installation needs.

## Skill migration map

All destinations below are relative to `agent-plugins`. Command names marked “new” are proposed additions, not existing commands.

| Current packages source | Destination | Required merge |
| --- | --- | --- |
| `skills/dev` | `plugins/workflow/skills/appelent-dev` | Rename the skill to disambiguate it; new `/workflow:dev` route. Explain real CLI help, previews, mutation boundaries, credentials, and workspace hooks. |
| `skills/maintain-repo` | `plugins/workflow/skills/maintain-repo` | New `/workflow:repo` route; cover both checkouts, ownership, and their distinct validation commands. |
| `skills/capture-feature` | `plugins/workflow/skills/capture-feature` | New `/workflow:capture-feature` route; classify runtime, recipe, guideline, procedure, or app-only work and route changes to the right repo. |
| `skills/scan-codebase` | `plugins/workflow/skills/scan-codebase` | New `/workflow:scan-codebase` route; combine bounded CLI evidence with agent analysis and an ordered improvement plan. |
| `skills/mobile-foundation` | `plugins/mobile/skills/mobile-foundation` | Add a foundation route from `/mobile:skill`; describe native recipes and package API adoption. |
| `skills/baseline` and references | `plugins/web/skills/baseline` | Merge CLI-backed scaffolding, checks, and current standards into the existing skill. |
| `skills/auth`, `skills/i18n` | Existing web skills, plus native guidance in mobile foundation | Preserve web routes and feature identities; place native adoption instructions with mobile work. Keep API contracts in package documentation. |
| `skills/cli`, `skills/mcp` | Existing web skills | Reconcile any deltas; fix package documentation references. |
| `skills/appelent-feature`, `skills/appelent-project` | Existing `web-feature`, `web-project` | Merge useful changes into the renamed goal-based routers. Preserve `/web:feature` and `/web:project`. |
| Capability classification reference | Workflow capture reference | One authoritative authoring location; web/mobile routers summarize the boundary without requiring a sibling plugin directory. |

Preserve existing workflow capture semantics: its current capture route concerns engineering lessons and self-improvement. Feature capture gets a distinct route. Explain when to choose codebase scanning versus cleanup review or competitor feature-gap analysis.

Update the mobile router, which currently sends installation work to web. Native foundation adoption should start in mobile. Preserve the existing mobile design, rules, audit, QA, and release guidance.

Do not duplicate or casually rename historical `auth` and `i18n` feature IDs. Their existing web adoption records retain their meaning. Native foundation evidence records native wiring separately; it must not mark a web integration complete merely because a shared package is installed. Any later target-aware feature-record redesign needs its own schema migration.

## Contract between repositories

1. The CLI works without any plugin installed. Plugins guide use of a supported CLI version; they do not become a runtime dependency.
2. Package semver, plugin semver, recipe revisions, and feature adoption versions remain distinct. A prose change need not release a runtime library; a runtime fix need not release every plugin.
3. The executable capability catalog belongs to `@appelent/dev`. Skills refer to recipe IDs and supported commands rather than maintaining another implementation catalog.
4. Each goal plugin remains useful when installed by itself. Optional sibling-plugin routes may be mentioned, but required instructions and resources cannot depend on relative paths into another plugin.
5. Package documentation resolves from the installed package or an explicitly selected source checkout/version. Remove broken references such as `../../packages/auth` inside cached skills.
6. Use separate, validated checkout locators: `APPELENT_PACKAGES_PATH` and `APPELENT_PLUGINS_PATH`. Remove the stale `D:\Dev\agent-skills` fallback. Document migration of any existing catalog locator instead of silently choosing a different repository.
7. Maintain a small checked compatibility record in the plugin repo for skills that invoke the CLI: supported CLI range and required recipe IDs. Test it against a pinned released package, with a local tarball override for coordinated development. Do not build a remote catalog service for this split.
8. Preserve current environment semantics: fetch credentials into memory and generate only the files declared by the application manifest; do not introduce Infisical-created files. Preserve the established Gather project and `/workouts` folder mapping.
9. T3 and Orca own worktree creation and host settings. The CLI owns repeatable prepare/cleanup behavior inside that lifecycle. Keep supported host configuration adapters; do not invent an Orca setter or duplicate worktree management in a new service.

## Executable sequence

### 1. Establish the ownership checkpoint

**Scope:** both repositories, read-only inventory followed by migration documentation.

- Record checkout SHAs, uncommitted changes, package manifests, skill versions, and publishing workflows. Identify task-owned files without sweeping unrelated changes into commits.
- Compare duplicated package source and tests; classify every difference as retained, merged, or superseded with a reason.
- Inspect published package versions, associated repositories, and Actions permissions. Choose fresh package versions only after this check.
- Record the ownership table above in both contributor guides during implementation.

**Done when:** every duplicate has an explicit destination and there is a verified registry/publisher transition plan. No credentials appear in the inventory.

### 2. Establish the canonical runtime publisher

**Depends on:** step 1. **Owner:** `appelent-packages`, with a coordinated publisher-disable change in `agent-plugins`.

- Retain and reconcile all four packages here, including new native APIs and CLI recipes. Update package repository metadata to their canonical source.
- Disable the runtime publishing workflow in `agent-plugins` before enabling or using the canonical publisher. Configure canonical CI and package publishing for the intended packages.
- Verify registry repository association and Actions access. GitHub npm publishing permissions depend on package/repository configuration; moving source or changing `repository` metadata alone is not sufficient evidence that publishing will succeed. See [GitHub npm registry documentation](https://docs.github.com/en/packages/working-with-a-github-packages-registry/working-with-the-npm-registry).
- Validate package contents and package consumers. Fix the known help contract mismatch where workspace `status` is advertised but not implemented: implement the intended behavior or remove the advertised command and align skill examples.
- Preserve the existing package namespace. Do not republish an already-used version.

**Done when:** runtime checks and packed consumers pass, canonical publishing access is verified, and only one repository is authorized by its active workflow to publish these packages. Publication is a later release step.

### 3. Merge guidance into the existing goal plugins

**Depends on:** step 1; can be prepared alongside step 2.

- Apply the skill migration map using content merges. Preserve existing goal routing and useful marketplace-specific changes.
- Add proposed workflow commands and extend command validation. Update web/mobile front doors and feature capture routing.
- Add a two-repository contribution procedure: a captured runtime capability can produce a package change and a plugin change, with explicit dependency/release order. Guideline-only captures stay in plugins; application-specific behavior stays in the app.
- Carry over tests and references that validate the migrated behavior. Rewrite maintain-repo guidance for the final split.
- Bump each affected plugin consistently in its portable, Claude, and Codex manifests. Select the next version from its existing `1.0.0` history; do not copy the standalone plugin's `0.5.0` version.

**Done when:** every new skill has one goal owner, all existing public routes still resolve, and no new legacy `/appelent:*` aliases are introduced. This preserves the existing marketplace migration policy.

### 4. Separate validation and eliminate hidden coupling

**Depends on:** steps 2 and 3.

- In `agent-plugins`, remove the validator's assumption that runtime packages `auth`, `cli`, and `i18n` must live locally. Remove runtime build/publish responsibilities from workspace configuration and contributor documentation.
- Refine its blanket ban on `AppElent/appelent-packages`: references to the canonical runtime source are now valid; obsolete marketplace installation URLs and legacy routes should still fail validation.
- Correct stale skill instructions to use `pnpm check` and all three per-plugin manifests. Fix package-relative links and checkout locators.
- In `appelent-packages`, separate runtime checks from legacy skill/catalog tests. Retain all recipe/schema/CLI tests; move plugin routing and manifest checks to the marketplace.
- Add compatibility smoke tests using a built CLI tarball first, then its pinned released version. Exercise documented help and representative recipe preview/verification without credentials or provisioning.
- Validate each of `web`, `mobile`, and `workflow` in an isolated temporary installation with no sibling plugin and no source repositories available. Check documentation links, resource paths, manifest parity, and skill-name uniqueness.

**Done when:** each repo validates independently and each plugin's required procedures work with its declared dependencies. Run `pnpm check` in the plugin repo and the applicable build, lint, typecheck, runtime, packed-consumer, and generated-starter checks in the packages repo.

### 5. Release in dependency order and retire duplicates

**Depends on:** step 4 and verified publishing access.

- Publish the canonical package versions through the single publisher, then verify installation from the registry in a clean consumer. Use the resolved versions in compatibility records.
- Release the updated goal plugins only after any newly required package version is available. Smoke-test actual installed plugin artifacts and CLI commands.
- Remove `agent-plugins/packages/{auth,cli,i18n}` after confirming all unique code and tests are retained in the canonical repo. Remove unused runtime workspace, lockfile, and workflow entries as part of the same cleanup.
- Remove distributable skills, commands, root standalone plugin manifests, plugin setup/packing scripts, and plugin-only tests from `appelent-packages` after their replacements are verified. Preserve concise repo-specific contributor instructions and runtime API documentation.
- Retire the unshipped `appelent-0.5.0` bundle and replace standalone installation instructions with the existing goal-plugin marketplace instructions. Keep migration history in documentation and Git.

**Done when:** one source for each runtime package and skill, one runtime publisher, and one goal-based marketplace. A fresh developer can find and install the correct artifacts without a local sibling checkout.

### 6. Update and pilot the application adoption plans

**Depends on:** step 5 for actual adoption; document updates can be prepared earlier.

- Update the Gather and Workouts plans with resolved package versions, new goal-plugin routes, and the canonical repositories for issues and contributions.
- Pilot developer CLI/credential/workspace guidance against Gather and native foundation guidance against Workouts, following each app's existing adoption sequence.
- Verify T3 workspace configuration and the actual Orca lifecycle hook integration where each is used. Confirm preparation and cleanup behavior without deleting user-owned resources or printing secrets.
- Record app-level checks and evidence separately from package/plugin release checks. Current package validation does not establish that provider-backed app workflows have passed.

**Done when:** both application plans are executable against released artifacts, with completed pilot evidence or an explicit external prerequisite for each untested operation.

## Review units and rollback

Use reviewable changes matching the six steps, with cross-repository links where a step spans both repositories. Keep the removal of old copies separate from the initial import/reconciliation so the retained implementation is easy to compare.

Before plugin cutover, keep the installed goal plugins at their previous versions. If new plugin guidance fails, revert that plugin release to the last working version. If a package release fails, leave dependent plugins unreleased and fix forward with a new package version; never overwrite a published version. Restore removed source through Git if reconciliation missed a file. Do not re-enable two publishers as a rollback strategy.

No application migration, package publication, registry permission change, plugin installation, or duplicate deletion has been performed by writing this plan.
