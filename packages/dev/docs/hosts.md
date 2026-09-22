## Native host settings

```sh
appelent host plan t3 --json
appelent host apply t3 --json
appelent host plan t3 --replace-action "Copy .env.local into worktree" --json
appelent host apply t3 --replace-action "Copy .env.local into worktree" --json
appelent host plan orca --json
```

T3 settings preserve mode, icons, custom actions and unknown keys. The setup
command is `appelent workspace prepare --editor t3`, synchronous on worktree
creation. An automatic parent env-copy action is a conflict until explicitly
selected for replacement. A customized Appelent action also requires explicit
selection. `--dry-run` never writes. No teardown field is invented; clean before
removal or reconcile missing workspaces with GC.

Install the exact reviewed CLI globally before enabling host setup, since a
fresh worktree has no app dependencies. Persistent web/backend/Metro actions
remain separately host-owned. Setup is not a server launcher.

The inspected Orca public CLI exposes no repository hook setter. Its default
adapter emits setup/archive commands for native repository settings and returns
`registration-required`; an apply without registration support fails rather
than pretending to configure the host. Embedders can provide a version-matched
`registerOrcaHooks` adapter which merges the actual native schema and verifies
its result. The adapter owns that platform-specific write; no `orca.json` is used.
