# appelent-packages

This repository owns reusable @appelent runtime packages and the developer CLI. Agent plugins and central guideline content are maintained in the separate AppElent/agent-plugins repository.

Read the owning package README before changing its API. Runtime behavior belongs in packages/<owner>; repeatable scaffolding, environment routing, workspace lifecycle, diagnostics, and guideline deployment belong in packages/dev. Keep app identity, routes, domain behavior, and provider bindings app-owned.

For CLI/recipe changes preserve plan/apply/verify, custom-file conflicts, metadata-only receipts, and recovery behavior. Keep help aligned with real handlers. For native packages preserve the separation from web-only dependencies.

Run affected tests, typecheck, lint, and build. Changes to exports require the relevant packed-consumer check. Changes to emitted starters require scripts/format-dev-templates.mjs and the relevant test:owned-starter check. Package checks do not establish provider, browser, or device acceptance.

For skill or guideline changes, resolve APPELENT_PLUGINS_PATH or an explicitly supplied agent-plugins checkout and follow its CONTRIBUTING.md. Do not recreate a plugin or skills directory here. Installed plugin caches are reference snapshots.

Issues/specs: docs/agents/issue-tracker.md. Triage labels: docs/agents/triage-labels.md. Runtime and agent-plugin ownership is defined above; older research and plans describe the preceding migration stages.
