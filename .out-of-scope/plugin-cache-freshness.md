# Plugin Cache Freshness Signaling

This repository does not own the Claude Code plugin or marketplace cache. The catalog can document skill behavior and bump plugin versions, but it cannot add a checksum, last-synced marker, or refresh signal to the host application's loaded plugin state.

## Why this is out of scope

Implementing freshness signaling would require an extension point in Claude Code's plugin or marketplace tooling that is not available to this repository. A skill-doc change alone cannot observe or control the cache lifecycle. The catalog should continue to mitigate version drift where it can, but should not claim to provide host-level cache telemetry.

## Prior requests

- [#9](https://github.com/AppElent/appelent-packages/issues/9) — “No staleness signal when a session's plugin-skill cache diverges from the catalog”
