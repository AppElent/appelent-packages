import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	readWorkspaceLedger,
	writeWorkspaceLedger,
} from "../src/workspace/ledger";
import { readWorkspacePolicy } from "../src/workspace/policy";
import { cleanupProviderResource } from "../src/workspace/provider";
import type { WorkspaceLedger } from "../src/workspace/types";

const roots: string[] = [];

afterEach(async () => {
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});

describe("workspace ledger expiry", () => {
	it("keeps an expired absolute lease readable and eligible for verified cleanup", async () => {
		const stateRoot = await mkdtemp(join(tmpdir(), "appelent-ledger-"));
		roots.push(stateRoot);
		const createdAt = new Date("2026-01-01T00:00:00.000Z");
		const id = "a".repeat(24);
		const policy = readWorkspacePolicy(
			{
				features: {},
				workspace: {
					backend: {
						mode: "cloud",
						project: "team:project",
						expiration: "2026-01-02T00:00:00.000Z",
					},
				},
			},
			createdAt,
		).policy;
		const ledger: WorkspaceLedger = {
			schemaVersion: 1,
			workspace: {
				id,
				repositoryPath: "D:\\repository",
				worktreePath: "D:\\repository\\workspace",
				repositoryFingerprint: "b".repeat(64),
				hostFingerprint: "c".repeat(64),
			},
			status: "failed",
			createdAt: createdAt.toISOString(),
			updatedAt: "2026-01-03T00:00:00.000Z",
			policy,
			steps: [],
			resources: [
				{
					kind: "convex-deployment",
					id: "team:project:dev/workspace",
					owned: true,
					status: "active",
					cleanup: "expiry",
					expiresAt: "2026-01-02T00:00:00.000Z",
				},
			],
			generatedFiles: [],
		};

		await writeWorkspaceLedger(stateRoot, ledger);
		const stored = await readWorkspaceLedger(stateRoot, id);
		expect(stored?.policy.backend.expiration).toBe("2026-01-02T00:00:00.000Z");
		const resource = stored?.resources[0];
		expect(resource).toBeDefined();
		if (!resource) throw new Error("Expected stored deployment resource");
		const cleaned = await cleanupProviderResource(
			"D:\\repository",
			join(stateRoot, "cleanup"),
			resource,
			async () => ({ status: "not-found" }),
			new Date("2026-01-03T00:00:00.000Z"),
		);
		expect(cleaned.status).toBe("absent");
	});
});
