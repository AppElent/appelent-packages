# AppElent Packages

Reusable runtime libraries and the developer CLI for AppElent apps.

| Package | Purpose |
| --- | --- |
| [@appelent/auth](packages/auth/README.md) | Shared authentication helpers and web/native integration |
| [@appelent/i18n](packages/i18n/README.md) | Shared localization primitives and web/native adapters |
| [@appelent/cli](packages/cli/README.md) | Library for an app's own user-facing CLI |
| [@appelent/dev](packages/dev/README.md) | The appelent developer CLI: recipes, environments, workspaces, diagnostics, guidelines |

Agent skills and marketplace distribution live in [agent-plugins](https://github.com/AppElent/agent-plugins), organized into development, web, mobile, and workflow. This repo no longer ships a standalone agent plugin.

Use the development plugin to choose app-wide capabilities and operate the CLI. Web/mobile own platform procedures; workflow owns reviews, capture, scans, and maintenance. Shared guidelines are authored in agent-plugins and installed as selected, pinned app-local copies by the CLI.

## Development

Run the affected package's test, typecheck, lint, and build scripts. Public export changes also need packed-consumer verification:

- pnpm test:dev-package — clean standalone CLI installation.
- pnpm test:native-packages — native exports without web-only dependencies.
- pnpm test:owned-starter — generated web starter.
- pnpm test:owned-starter --mobile — generated native starter.

The dev/native 0.3.0 source versions are release candidates until published and verified. See [developer CLI usage](packages/dev/README.md), [guideline deployment](packages/dev/docs/guidelines.md), and [publishing](PUBLISHING.md).

## Plugin migration

The old skills, commands, root plugin manifests, plugin bundler/setup helpers, and plugin-only tests have moved or been replaced in agent-plugins. Registered project paths now live in that repo. Runtime package and CLI code stays here.

Plugin reorganization does not publish packages, install plugins, or migrate Gather/Workouts. Runtime package copies and publishing permissions in agent-plugins require a separate verified cutover.
