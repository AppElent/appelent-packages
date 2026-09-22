# App guideline deployment

The central source is the `guidelines/` directory in the agent-plugins repository. The CLI installs a selected, versioned export; it contains no built-in copy of those rules. Each app can use the installed files without a plugin, source checkout, or network access.

## Export and install

In agent-plugins, run `pnpm guidelines:pack`. This creates `dist/guidelines/appelent-guidelines-<version>.json`. The current initial guideline version is `1.0.0`, independent of CLI/package and plugin versions. Obtain that trusted release artifact or export it from a reviewed source checkout; the CLI does not fetch a mutable latest version or publish artifacts.

From an app root, with a built or installed developer CLI:

```text
appelent guidelines list --source /path/to/appelent-guidelines-1.0.0.json
appelent guidelines plan --source /path/to/appelent-guidelines-1.0.0.json --set general --set web
appelent guidelines apply --source /path/to/appelent-guidelines-1.0.0.json --set general --set web
appelent guidelines check
```

Use `--set mobile` for native apps, and both platform sets for a combined app. Choose sets explicitly on first installation. Use `--path /path/to/repo` when operating from elsewhere. Source and project paths resolve against the invocation directory. With no `--path`, the CLI uses the nearest parent `appelent.json`, or the invocation directory if none exists. A manifest is not required.

`plan` and `apply --dry-run` are read-only. `--json` uses the standard CLI envelope; exit 0 means success, 1 means findings or an operational error, and 2 means invalid usage. No command executes app scripts, retrieves credentials, or calls a provider.

## What the app owns

- `docs/guidelines/shared/`: selected managed copies and a generated index describing when to read each set.
- `docs/guidelines/app.md`: app-specific decisions and reasoned exceptions, created only if missing and never overwritten.
- `AGENTS.md`: a marked pointer to the local index and app guidance; existing instructions outside the block are preserved.
- `.appelent/guidelines.json`: commit-worthy version, bundle hash, set selection, and managed-content hashes. Keep this tracked even if other `.appelent` files are ignored.

The CLI rejects symlinked managed paths. It stops the whole update before content writes when a managed file or instruction block was customized. It can adopt a pre-existing file that already matches the desired shared content. It leaves unrelated files alone.

`check` verifies the local installation against its receipt without the original bundle. It detects missing or edited managed documents and broken instruction pointers. It does not check for newer releases or assess whether the app actually follows the guidelines.

## Updates and recovery

Export a new central guideline version, then run plan/apply against that bundle. Omit `--set` to retain the installed selection. Providing sets replaces it; unchanged managed documents from retired sets or removed catalog files are removed. Local edits to a retired file block removal.

Review the Git diff and commit the shared documents, app document, AGENTS.md block, and receipt together. LF/CRLF checkout differences do not count as drift. Reusing an installed version with different bundle contents is rejected; increment the central version.

For a local customization, move the app-specific decision into app.md, restore the managed copy from Git, and rerun the preview. For a generally useful improvement, edit the central source and release a new guideline version. There is no force-overwrite flag.

Apply uses an exclusive `.appelent/guidelines.lock` and writes individual files atomically, with the receipt last. It is not a filesystem-wide transaction. After interruption, confirm no apply is active before removing a stale lock; rerun the same release, which accepts files already matching the desired content. Inspect any remaining conflict instead of deleting the receipt. Restore a missing or edited AGENTS.md block from Git before updating.

The central guideline export and CLI support are implemented independently of the broader development/web/mobile/workflow plugin reorganization. No application adoption is performed by building or releasing the CLI.
