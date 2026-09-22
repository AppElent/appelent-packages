# @appelent/dev

`@appelent/dev` supplies recipes, workspace preparation/cleanup, host settings,
environment routing and read-only diagnostics through the `appelent` executable.
T3/Orca own Git worktrees; this package prepares application resources.

This package is separate from `@appelent/cli`, which supplies application-user
commands such as login and app-specific operations.

The baseline mapping, ownership rules, and interfaces are recorded in
[the developer contracts](docs/contracts.md). These contracts distinguish
runtime packages, app-owned recipes, configuration, guidance, and checks.

## Bootstrap before project dependencies

**Candidate release:** 0.3.0 extends the shared environment engine with
recipes and workspace operations. A local version bump is not registry
publication; install the tested tarball or verify the exact release exists
before app adoption.

Configure the private package scope once in the user's npm configuration. Keep
the token in the user-level file or environment, never in a repository:

```ini
@appelent:registry=https://npm.pkg.github.com
```

Install the exact release globally so a workspace host can
invoke it before an
app has `node_modules`:

```bash
npm install --global @appelent/dev@0.3.0
appelent --version
appelent doctor /path/to/project
```

Host configuration should pin the same version. Updating the global package is
an explicit tool upgrade, separate from installing an app. During local package
development, `pnpm pack` plus installation of the resulting tarball exercises
the same standalone shape.

Supported runtimes are Node `>=22.15.0` and pnpm `>=11`.

## Commands

```text
appelent doctor [path] [--json] [--dry-run]
appelent env check|plan|apply|generate [environment] [options]
appelent scan [path] [--json]
appelent capabilities [--json]
appelent recipe list|plan|apply|verify <id> [options]
appelent create|adopt|add|upgrade [options]
appelent workspace prepare|clean|gc [options]
appelent host plan|apply [options]
appelent guidelines list|plan|apply|check [options]
appelent --help [--json]
appelent --version [--json]
```

`doctor` searches upward from the selected path for `appelent.json`. It reads
project metadata, detects package targets, compares declared script names with
actual package script names, checks Node/pnpm and applicable provider CLIs, and
compares recorded capabilities with conservative local observations.

The command is read-only. It does not run npm scripts, authenticate, access the network, read dotenv files, fetch secrets, or import `env.manifest.ts`. It may perform bounded local metadata or `--version` probes for installed tools; those probes do not establish provider-session readiness. The
`--dry-run` flag makes that guarantee visible for callers that use one flag for
both read and write commands; doctor behaves identically without it.

The environment check parses TypeScript syntax without executing it. It can
validate literal exported `ENVIRONMENTS`, `CONSUMERS`, and `ENTRIES` arrays,
public-client visibility, prefixes, and collisions at the same
consumer/environment/name. It cannot prove results produced by functions,
computed values, or remote provider state and always reports that limitation.

`scan` inventories source and package targets without executing app code or
reading dotenv files. It reports bounded coverage and source paths, separating
observed metadata gaps from candidates needing review. It never claims product
demand or UX compliance from imports. Use the scan-codebase skill for that review.

Recipes preserve customization and record configuration evidence separately
from manual provider/runtime/browser/device requirements. Use each command
with `--help` and inspect its plan before applying.

## Shared guidelines

Install selected general, web, and mobile guidelines from a versioned export of the agent-plugins repository. Preview updates, preserve app-specific decisions, and detect locally edited managed files. See [guideline deployment](docs/guidelines.md) for commands, ownership, and recovery.

## Environment management

The app owns `env.manifest.ts`: its entries, consumer names, routing, and
`ENV_CONFIG` source configuration. The package owns parsing, validation,
planning, provider adapters, generated files, and redacted diagnostics.

```bash
appelent env generate
appelent env check
appelent env plan local --only file --json
appelent env apply local --only file
appelent env check production
```

`generate` writes the placeholder-only `.env.example`; `check` without an
environment validates the manifest and example without credentials. Environment
`plan` captures canonical source values and reports names and destinations only.
`apply --dry-run` has the same read-only behavior. `apply` writes selected
placements; `--only file` never inspects or mutates EAS, GitHub, Convex, or Workers.
The source read still requires an Infisical session. `--pr <number>` supplies
app routing context. `--ci` checks GitHub placements against the current job's
environment when using `check`.

Infisical exports JSON to captured stdout with an explicit project, environment,
and folder. Values stay in memory until an explicit destination writer runs.
Later configured folders override earlier ones (for example `/`, then
`/gather`). There are no Infisical-created dotenv files or intermediate secret
exports, and commands do not use `infisical run`. A repository's `.infisical.json`
contains the nonsecret project reference; credentials remain outside Git.

Only files marked by this engine or the legacy Appelent env writer are updated.
Client dotenv files preserve literal dollar signs through Vite/Expo expansion.
A mixed file whose tooling values need incompatible dollar handling fails
preflight instead of silently changing those values. Missing optional values preserve
existing values; empty source values are never written. Required missing values
fail readiness. Entries marked `suppliedBy` remain under the owning workspace or
CI flow. `--prune` is restricted to proven owned keys, and production pruning
requires `--yes` or a typed confirmation. Successful writes are recorded by app, environment, destination, and name in
the local `.appelent/env-state.json` (no values). Pruning only removes retired
names from that record, preserving names active in another environment or
owned by another record. Untracked keys and entirely retired destinations
require explicit manual retirement. Ignore this state file and the
`.appelent/env.lock/` directory in Git. A stale lock requires checking that no
apply is active before removing it.
Provider calls are not a cross-service transaction; a later provider failure can
leave earlier writes applied. Re-run the plan/check before retrying.

Provider adapters use installed CLIs without a shell or automatic downloads.
Convex and GitHub values travel through stdin; Worker secret operations also
use stdin and may publish a Worker version. EAS uses its documented `--value`
argument, so values can be visible to local process inspection while the CLI is
running. Provider stdout/stderr and exceptions are never forwarded as CLI
output. No remote secret value is included in plans or JSON diagnostics.
Unavailable providers fail checks instead of being reported as ready.

Unlike `doctor`, environment commands execute the trusted app's TypeScript
manifest. It must be self-contained (type-only imports are allowed); relative
runtime imports are unsupported. Bundled TypeScript transformation
allows the manifest to load before app dependencies are installed.

The `@appelent/dev/env` export provides `runEnvCli`, the pure planner, source
normalizers, and injectable provider interfaces. A thin app wrapper can retain
existing `pnpm env:*` commands:

```js
import { fileURLToPath } from 'node:url';
import { runEnvCli } from '@appelent/dev/env';
const root = fileURLToPath(new URL('../', import.meta.url));
process.exitCode = (await runEnvCli(process.argv.slice(2), { root })).exitCode;
```

## Exit codes

| Code | Meaning |
| ---: | --- |
| 0 | The command completed without failing findings. Warnings may remain. |
| 1 | A prerequisite, configuration, environment check, or operation failed. |
| 2 | Invalid command or arguments. |
| 3 | The requested command is not implemented in this release. |

## JSON output

Every JSON invocation emits one envelope to stdout:

```json
{
  "schemaVersion": 1,
  "command": "doctor",
  "ok": false,
  "exitCode": 1,
  "projectRoot": "/project",
  "result": {}
}
```

Doctor results contain summaries, status checks, and read-only migration
operations. They never contain raw manifest data, feature options, package
script commands, provider diagnostics, or environment values. Checks use
`pass`, `warn`, `fail`, and `info` statuses. A warning describes uncertainty;
it is not a claim of compliance.

## `appelent.json`

Legacy manifests containing only `features` remain valid. Version 1 adds
optional declarations while allowing unknown fields so older and newer catalog
entries round-trip through the library:

```json
{
  "$schema": "./node_modules/@appelent/dev/appelent.schema.json",
  "schemaVersion": 1,
  "features": {
    "baseline": { "version": 6, "steps": [6, 14, 15] }
  },
  "targets": {
    "web": {
      "path": ".",
      "kind": "web",
      "scripts": { "build": "build", "test": "test" }
    }
  },
  "workspace": {},
  "envManifest": "env.manifest.ts",
  "guidelines": []
}
```

Target and environment-manifest paths must be relative, contain no control
characters, remain inside the canonical project directory, and resolve there
after symlinks. Parent (`..`) segments and drive-qualified paths are rejected.
The environment manifest must be a TypeScript file. Schema validation handles
lexical shapes; canonical filesystem containment is a runtime check. The JSON
Schema is published as `@appelent/dev/schema` and as
`appelent.schema.json` in the package.

The migration planner only describes additions of `schemaVersion`, target
declarations, and an already-detected environment-manifest path. It does not
write files or serialize unknown values.

## Library API and injection

The package exports `runCli`, `runDoctor`, manifest loading/validation helpers,
the migration planner, result types, and exit constants. Tests and other
provider adapters can inject `toolProbe(command, args, { cwd })`, returning only whether
the executable was found and its parsed version. Production checks use installed
package metadata where available; remaining probes call only `--version`,
without a shell, discard provider diagnostics, and never authenticate. Presence
shows that a CLI is installed, not that its provider session is ready.

## Development

```bash
pnpm --filter @appelent/dev build
pnpm --filter @appelent/dev typecheck
pnpm --filter @appelent/dev test
pnpm --filter @appelent/dev lint
pnpm test:dev-package
```

After building, run the local executable from the catalog repository:

```bash
node packages/dev/dist/bin.js doctor /path/to/project --json
```

The packed-package check installs into a temporary directory with spaces and
invokes the executable against a separate bare project with no `node_modules`.
It also verifies package exports, schema, read-only behavior, command help,
capability discovery, inventory and recipe planning. CI covers Windows and Linux on the declared minimum Node version
and Node 26.

See [native host settings](docs/hosts.md) for T3 merge semantics and the explicit
Orca machine-registration boundary. Native runtime helpers are documented in
`@appelent/auth` and `@appelent/i18n`; their native exports keep platform adapters
and app copy outside the shared packages.

Workspace and recipe configuration receipts are distinct from live app acceptance. Follow the separate [Gather adoption plan](../../docs/superpowers/plans/2026-09-21-gather-adoption.md) or [Workouts adoption plan](../../docs/superpowers/plans/2026-09-21-workouts-adoption.md) in the catalog checkout.

See [workspace lifecycle](docs/workspace.md) and [recipe contracts](docs/recipes.md) for recovery, ownership, and verification boundaries. When editing emitted source templates in the catalog checkout, run `node scripts/format-dev-templates.mjs` and validate an actual generated consumer; formatting the template file alone does not format its output.
