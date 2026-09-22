# Isolated workspaces

`appelent workspace` prepares and cleans development workspaces without storing credentials in its state. Preparation is resumable: every completed step, provider resource, generated-file digest, lease expiry, and port claim is checkpointed outside the checkout. A failed run resumes from the failed step after verifying that previously generated files have not changed or disappeared.

## Configuration

Add a `workspace` object to `appelent.json`:

```json
{
  "workspace": {
    "backend": {
      "mode": "cloud",
      "project": "team:project",
      "expiration": "in 5 days",
      "scopedCredential": true,
      "push": true
    },
    "install": true,
    "buildScripts": ["build"],
    "seedScript": "seed",
    "outputs": {
      "rootEnv": ".env.local",
      "mobileEnv": "apps/mobile/.env.local",
      "mobileUrlName": "EXPO_PUBLIC_CONVEX_URL"
    },
    "ports": { "web": 3000, "mobile": 8081 }
  }
}
```

Backend mode is `none`, `local`, or `cloud`. Local and cloud modes require an explicit `team:project`. Cloud leases accept a future ISO timestamp or `in N hours` / `in N days`, capped at 30 days. Output paths must be relative paths contained by the checkout. Unknown or incorrectly typed policy fields fail before side effects.

## Prepare

```text
appelent workspace prepare --editor t3
appelent workspace prepare --editor orca --dry-run
```

Preparation checks pnpm, installs dependencies when enabled, checks the project-local Convex CLI, runs configured builds, captures the canonical source environment, prepares the selected backend, routes the manifest's Convex placements to that exact backend, creates a scoped credential when requested, pushes once, writes client outputs, runs the seed script, and records readiness.

Provider commands remove every recognized Convex selector and credential alias from their inherited environment. Provider selection uses explicit references and isolated working directories. The source environment step only writes generated local files; it does not contact EAS, GitHub, or other remote destinations. `.env` must not contain Convex deployment selectors because package scripts can load it independently. Generated output files must carry the Appelent marker, and human-owned files are never overwritten.

Local Convex state is project-local to the worktree. Preparation uses the fully qualified `team:project:local` selector and leaves this command for the host to run:

```text
pnpm exec convex dev --env-file .env.local
```

The host must provide a device-reachable public URL when a mobile client cannot reach loopback. Preparation records commands and ports; it does not leave detached development servers running.

## State and locking

State is stored under the operating-system application state directory, outside the repository. Workspace identity includes canonical repository and worktree paths plus a persisted host namespace. Ledgers contain resource names, ownership, expiry, step status, file paths, and hashes. They never contain secret values.

A workspace lock is created atomically. Locks are not reclaimed automatically, including old locks from another host, because age does not prove that an owner is dead and concurrent reclaimers can race. Inspect the recorded owner and remove a stale lock manually only after confirming no preparation or cleanup is running.

## Cleanup and garbage collection

```text
appelent workspace clean
appelent workspace gc --dry-run
appelent workspace gc --apply
```

Cleanup acts only on ledger-owned resources. It deletes scoped tokens through the provider, removes unchanged files created by the workspace, and retains modified, inaccessible, or human-owned files. It never deletes the checkout. An inaccessible checkout or state path is retained for retry.

The installed Convex CLI does not expose a supported cloud deployment deletion command. Cloud deployments therefore use finite provider leases. After the recorded expiry, cleanup performs an isolated provider lookup: only `not found` proves absence. A still-present deployment remains `pending-expiry`; denied or failed verification is `inaccessible`. Either status makes cleanup and GC fail until a later retry or manual resolution. Local deployments are retained because the CLI has no safe workspace-owned delete operation.

Orca 1.4.206 does not expose a public command for writing repository setup hooks. Host registration must be performed manually in Orca settings or through an injected host adapter that uses a supported API. T3 host setup can merge native settings while preserving unrelated user actions.

The automated tests use synthetic provider adapters. No live resource provisioning, deployment, or cleanup is part of package validation.
