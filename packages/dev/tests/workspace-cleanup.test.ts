import {
	type access,
	mkdir,
	mkdtemp,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanWorkspace, gcWorkspaces } from "../src/workspace/cleanup";
import {
	readWorkspaceLedger,
	writeWorkspaceLedger,
} from "../src/workspace/ledger";
import { readWorkspacePolicy } from "../src/workspace/policy";
import type {
	WorkspaceCommandRunner,
	WorkspaceLedger,
} from "../src/workspace/types";

const inaccessible = vi.hoisted(() => new Set<string>());
vi.mock("node:fs/promises", async (importOriginal) => {
	const actual = await importOriginal<typeof import("node:fs/promises")>();
	return {
		...actual,
		access: async (path: Parameters<typeof access>[0], ...args: unknown[]) => {
			if (inaccessible.has(String(path)))
				throw Object.assign(new Error("denied"), { code: "EACCES" });
			return actual.access(path, ...(args as []));
		},
	};
});
const roots: string[] = [];
afterEach(async () => {
	inaccessible.clear();
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});
async function fixture() {
	const base = await mkdtemp(join(tmpdir(), "appelent cleanup "));
	roots.push(base);
	const root = join(base, "checkout"),
		repo = join(base, "repository"),
		stateRoot = join(base, "state");
	await mkdir(root);
	await mkdir(repo);
	const identity = {
		id: "a".repeat(24),
		repositoryPath: repo,
		worktreePath: root,
		repositoryFingerprint: "b".repeat(64),
		hostFingerprint: "c".repeat(64),
	};
	const ledger: WorkspaceLedger = {
		schemaVersion: 1,
		workspace: identity,
		status: "failed",
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		policy: readWorkspacePolicy({ features: {} }).policy,
		steps: [],
		resources: [
			{
				kind: "convex-token",
				id: "owned-token",
				owned: true,
				status: "active",
				cleanup: "delete",
				metadata: { deployment: "team:project:dev/workspace/test" },
			},
		],
		generatedFiles: [],
	};
	await writeWorkspaceLedger(stateRoot, ledger);
	return { base, root, repo, stateRoot, identity, ledger };
}
describe("workspace cleanup", () => {
	it("reconciles after checkout removal and reports missing provider resources as absent", async () => {
		const f = await fixture();
		await rm(f.root, { recursive: true });
		const calls: string[] = [];
		const run: WorkspaceCommandRunner = async (spec) => {
			calls.push(spec.args.join(" "));
			expect(spec.packageRoot).toBe(f.repo);
			return { status: "not-found" };
		};
		const result = await gcWorkspaces({
			apply: true,
			dependencies: {
				stateRoot: f.stateRoot,
				identity: f.identity,
				runCommand: run,
			},
		});
		expect(result.status).not.toBe("failed");
		expect(calls).toHaveLength(1);
		expect(
			(await readWorkspaceLedger(f.stateRoot, f.identity.id))?.resources[0]
				?.status,
		).toBe("absent");
	});
	it("retains inaccessible checkouts during dry run and apply", async () => {
		const f = await fixture();
		inaccessible.add(f.root);
		const run = vi.fn<WorkspaceCommandRunner>();
		for (const apply of [false, true]) {
			const result = await gcWorkspaces({
				apply,
				dependencies: {
					stateRoot: f.stateRoot,
					identity: f.identity,
					runCommand: run,
				},
			});
			expect(result.status).toBe("failed");
			expect(result.findings[0]?.code).toBe("workspace.worktree.inaccessible");
		}
		expect(run).not.toHaveBeenCalled();
		expect(
			(await readWorkspaceLedger(f.stateRoot, f.identity.id))?.resources[0]
				?.status,
		).toBe("active");
	});
	it("retains failed cleanup for a successful retry", async () => {
		const f = await fixture();
		let denied = true;
		const run: WorkspaceCommandRunner = async () =>
			denied ? { status: "denied" } : { status: "ok", stdout: "" };
		const dependencies = {
			stateRoot: f.stateRoot,
			identity: f.identity,
			runCommand: run,
		};
		expect((await cleanWorkspace({ root: f.root, dependencies })).status).toBe(
			"failed",
		);
		denied = false;
		expect((await cleanWorkspace({ root: f.root, dependencies })).status).toBe(
			"clean",
		);
	});
	it("never reports an expiring deployment as already deleted or discards its recovery data", async () => {
		const f = await fixture();
		f.ledger.resources = [
			{
				kind: "convex-deployment",
				id: "team:project:dev/workspace/test",
				owned: true,
				status: "active",
				cleanup: "expiry",
				expiresAt: "2026-10-01T00:00:00Z",
			},
		];
		await writeWorkspaceLedger(f.stateRoot, f.ledger);
		const runtime = join(f.stateRoot, "runtime", f.identity.id);
		await mkdir(runtime, { recursive: true });
		await writeFile(join(runtime, "evidence"), "keep");
		const result = await cleanWorkspace({
			root: f.root,
			dependencies: { stateRoot: f.stateRoot, identity: f.identity },
		});
		expect(result.status).toBe("failed");
		expect(
			result.findings.some(
				(item) => item.code === "workspace.resource.pending-expiry",
			),
		).toBe(true);
		expect(await readFile(join(runtime, "evidence"), "utf8")).toBe("keep");
	});
	it("refuses mismatched stored repository identity before provider or file effects", async () => {
		const f = await fixture();
		f.ledger.workspace = { ...f.identity, repositoryPath: f.root };
		await writeWorkspaceLedger(f.stateRoot, f.ledger);
		const run = vi.fn<WorkspaceCommandRunner>();
		const result = await cleanWorkspace({
			root: f.root,
			dependencies: {
				stateRoot: f.stateRoot,
				identity: f.identity,
				runCommand: run,
			},
		});
		expect(result.status).toBe("failed");
		expect(result.findings[0]?.code).toBe("workspace.identity.mismatch");
		expect(run).not.toHaveBeenCalled();
	});
});
