# Appelent recipes

Recipes make bounded, app-owned configuration changes. They use the same four
phases for an existing repository and the owned starter:

1. **detect** reads named files and supported source shapes;
2. **plan** reports paths, actions, ownership, conflicts, and manual evidence;
3. **apply** locks the project, rechecks every expected digest, then writes;
4. **verify** reruns detection before recording a configured receipt.

Plans and JSON output omit file content. This matters because unknown fields in
app configuration can contain private metadata. Recipe code never reads dotenv
files or provider values. Provider, browser, device, accessibility, and product
review remain named manual evidence and are not converted into a configured
claim.

## Commands

```text
appelent capabilities
appelent recipe list
appelent recipe plan <capability> [--json]
appelent recipe apply <capability> [--json]
appelent recipe verify <capability> [--json]
appelent adopt [--capability <id>] [--dry-run]
appelent add <capability> [--dry-run]
appelent upgrade [--capability <id>] [--dry-run]
appelent create <relative-directory> --name <name> [--capability <id>] [--dry-run]
```

`--dry-run` selects planning and never creates the target directory, lock, or
receipt. `create` requires an empty or missing target and uses the package's
owned, pinned starter revision. Its safe default excludes PR previews, the issue reporter, and PWA:
preview seed/credential names are provider-specific, the issue reporter needs an
app-authenticated shell boundary, and a PWA requires real production artwork. Add those capabilities explicitly after supplying their
prerequisites. Native mobile remains opt-in.

Preview metadata names can be selected without values:

```text
appelent add baseline.preview \
  --seed-command seed:seedPreview \
  --preview-convex-secret PREVIEW_CONVEX_DEPLOY_KEY \
  --preview-clerk-variable PREVIEW_VITE_CLERK_PUBLISHABLE_KEY \
  --node-auth-secret NODE_AUTH_TOKEN \
  --cloudflare-token-secret CLOUDFLARE_API_TOKEN \
  --cloudflare-account-secret CLOUDFLARE_ACCOUNT_ID
```

The generated workflow creates an isolated Convex preview, passes its URL into
the web build, deploys a per-PR Worker, and deletes that Worker when the PR
closes. Convex preview deletion/expiry remains an explicit provider task until
the installed Convex CLI exposes a verified cleanup contract.

## Capabilities

| ID | Scope | Important boundary |
| --- | --- | --- |
| `baseline.config` | pnpm, scripts/dependencies, registry, LF/editor/Biome, Wrangler, launch config, instruction pointers | Preserves custom scripts, dates, environment names, vars, build allowlists, and unknown keys. Unsupported JSONC/YAML edits conflict. |
| `baseline.preview` | PR preview workflow | Credential names and seed function are configurable; a real preview pilot remains manual. |
| `baseline.ci` | Web/core CI roles | Refuses to duplicate a customized CI owner that lacks required roles. |
| `baseline.issue-reporter` | Validation, fail-closed server adapter, app-owned UI | The app must supply its authenticated user boundary and mount the UI. GitHub is mocked in tests. |
| `baseline.mobile-viewport` | iOS Safari CSS | Adds scoped 16px inputs and rejects pinch-zoom restrictions. |
| `baseline.pwa` | Manifest, post-build Workbox, client registration | Requires all production icons; only the owned root shape is edited automatically. API and Convex traffic are excluded from precache patterns. |
| `baseline.ui-hygiene` | App-owned toast/confirm/skeleton/empty/error primitives | Mounting, bounded retrofit, tests, and visual review remain explicit. |
| `baseline.web` | Composite web baseline | Expands to the supported web capabilities. |
| `mobile.foundation` | Expo Router, EAS development, core workspace, mobile CI | Opt-in; preserves bundle IDs, package IDs, EAS project IDs, routes, and dependency versions. |
| `mobile.release` | EAS profiles and an explicit internal-build command | Generates no OTA update command. Call the exported fail-closed OTA evidence validator before app-owned update wiring; the recipe does not build, publish, submit, sign, or claim device readiness. |

## Ownership and receipts

Existing generated-looking paths are app-owned unless a verified receipt
records the prior digest. A first adoption never overwrites a differing file.
Managed JSON keys and Markdown ranges preserve unknown/human sections; comments
or source shapes the package cannot retain become conflicts.

Successful verification records `.appelent/recipes.json`. Commit this metadata-only
receipt so other worktrees and machines can recognize recipe ownership and future
upgrades. It contains capability revisions, owned paths/digests, and outstanding
manual task IDs, with no configuration contents or credentials. A configured receipt does not mark a
baseline step adopted in `appelent.json`; the applying skill merges that partial
feature record only after its provider/runtime/browser/device evidence is accepted. `.appelent/recipes.lock` serializes
apply. A conflict or failed verification leaves the applied files available for
review but does not stamp the capability configured. Reapplying a matching
revision is a no-op; upgrade applies explicit revision transforms and preserves
unknown capability records in `appelent.json`.

## Verification limits

Recipe verification proves only the declared file/configuration contract. Run
the app's actual install, check, typecheck, tests, and build afterward. PR
delivery requires an isolated pilot. PWA requires a production build plus
browser inspection. Mobile requires a dev/internal build and device acceptance. The CLI does not generate
an OTA script: apps must gather selected-binary runtime evidence and call
`validateNativeOtaRelease` before adding their own update command. Store credentials,
signing, production updates, and submissions stay with EAS
and the store providers.
