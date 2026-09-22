import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renderGeneratedEnv } from "../src/env/files";
import { cleanWorkspace } from "../src/workspace/cleanup";
import { runWorkspaceCli } from "../src/workspace/cli";
import {
	readWorkspaceLedger,
	withWorkspaceLock,
} from "../src/workspace/ledger";
import {
	readWorkspacePolicy,
	workspaceExpiryAt,
} from "../src/workspace/policy";
import { prepareWorkspace } from "../src/workspace/prepare";
import type {
	WorkspaceCommandRunner,
	WorkspaceIdentity,
	WorkspacePolicy,
} from "../src/workspace/types";

const temporary: string[] = [];
afterEach(async () => {
	for (const path of temporary.splice(0))
		await rm(path, { recursive: true, force: true });
});

async function fixture() {
	const root = await mkdtemp(join(tmpdir(), "appelent-workspace-"));
	temporary.push(root);
	await writeFile(join(root, "appelent.json"), '{"features":{}}\n');
	const stateRoot = join(root, "external-state");
	const identity: WorkspaceIdentity = {
		id: "1234567890abcdef12345678",
		repositoryPath: root,
		worktreePath: root,
		repositoryFingerprint: "a".repeat(64),
		hostFingerprint: "b".repeat(64),
	};
	const policy: WorkspacePolicy = {
		backend: {
			mode: "cloud",
			project: "team:application",
			expiration: "in 5 days",
			scopedCredential: true,
			push: true,
		},
		install: false,
		buildScripts: [],
		outputs: {
			rootEnv: ".env.local",
			mobileEnv: "apps/mobile/.env.local",
			mobileUrlName: "EXPO_PUBLIC_CONVEX_URL",
		},
		ports: {},
	};
	return { root, stateRoot, identity, policy };
}

function successfulRunner(
	root: string,
	events: string[],
): WorkspaceCommandRunner {
	return async (spec) => {
		events.push(`${spec.tool}:${spec.args.join(" ")}`);
		if (spec.tool === "convex") {
			expect(spec.removeEnv).toEqual(
				expect.arrayContaining([
					"CONVEX_DEPLOY_KEY",
					"CONVEX_DEPLOYMENT_TOKEN",
				]),
			);
			if (spec.args[0] === "deployment" && spec.args[1] === "select") {
				expect(spec.cwd).not.toBe(root);
				return { status: "not-found" };
			}
			if (spec.args[0] === "deployment" && spec.args[1] === "create") {
				await mkdir(spec.cwd, { recursive: true });
				await writeFile(
					join(spec.cwd, ".env.local"),
					"CONVEX_DEPLOYMENT=dev:workspace-123\nVITE_CONVEX_URL=https://workspace.example.test\n",
				);
				return { status: "ok", stdout: "" };
			}
			if (spec.args.includes("token") && spec.args.includes("create"))
				return { status: "ok", stdout: "dev:workspace-123|synthetic-secret\n" };
		}
		return { status: "ok", stdout: "1.0.0\n" };
	};
}

describe("workspace lifecycle", () => {
	it("runs preparation in order, isolates provider selection, and records only metadata", async () => {
		const { root, stateRoot, identity, policy } = await fixture();
		const events: string[] = [];
		const result = await prepareWorkspace({
			root,
			policy,
			editor: "t3",
			dependencies: {
				identity,
				stateRoot,
				manifest: { features: {}, envManifest: "env.manifest.ts" },
				runCommand: successfulRunner(root, events),
				prepareEnvironment: async () => {
					events.push("source");
					await mkdir(join(root, "apps/mobile"), { recursive: true });
					await writeFile(
						join(root, ".env.local"),
						renderGeneratedEnv("@appelent/dev env apply local", {
							PUBLIC_VALUE: "captured",
							CONVEX_DEPLOY_KEY: "parent-key-must-not-survive",
							CONVEX_DEPLOYMENT_TOKEN: "parent-alias-must-not-survive",
						}),
					);
					await writeFile(
						join(root, "apps/mobile/.env.local"),
						renderGeneratedEnv("@appelent/dev env apply local", {
							EXPO_PUBLIC_OTHER: "captured",
						}),
					);
					return { exitCode: 0 };
				},
				applyBackendEnvironment: async () => {
					events.push("backend-env");
					return { exitCode: 0 };
				},
				now: () => new Date("2026-09-21T12:00:00.000Z"),
			},
		});
		expect(result.status).toBe("ready");
		expect(events).toEqual([
			"pnpm:--version",
			"convex:--version",
			"source",
			expect.stringMatching(
				/^convex:deployment select team:application:dev\/t3\//,
			),
			expect.stringMatching(
				/^convex:deployment create team:application:dev\/t3\//,
			),
			"backend-env",
			expect.stringContaining("deployment token create"),
			"convex:dev --once --env-file .env.local",
		]);
		const rootEnv = await readFile(join(root, ".env.local"), "utf8");
		expect(rootEnv).toContain("PUBLIC_VALUE=captured");
		expect(rootEnv).toContain("CONVEX_DEPLOYMENT=dev:workspace-123");
		expect(rootEnv).not.toContain("parent-key-must-not-survive");
		expect(rootEnv).not.toContain("parent-alias-must-not-survive");
		const ledgerText = await readFile(
			join(stateRoot, "ledgers", `${identity.id}.json`),
			"utf8",
		);
		expect(ledgerText).not.toContain("synthetic-secret");
		expect(ledgerText).not.toContain("parent-key");
		expect(JSON.parse(ledgerText).resources).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ kind: "convex-deployment", owned: true }),
				expect.objectContaining({
					kind: "convex-token",
					id: `appelent-${identity.id}`,
				}),
			]),
		);
	});

	it("checkpoints an owned deployment before malformed provider output fails", async () => {
		const { root, stateRoot, identity, policy } = await fixture();
		const runner: WorkspaceCommandRunner = async (spec) => {
			if (spec.tool === "convex" && spec.args[1] === "select")
				return { status: "not-found" };
			if (spec.tool === "convex" && spec.args[1] === "create") {
				await writeFile(join(spec.cwd, ".env.local"), "malformed=true\n");
				return { status: "ok", stdout: "" };
			}
			return { status: "ok", stdout: "1\n" };
		};
		const result = await prepareWorkspace({
			root,
			policy,
			dependencies: {
				identity,
				stateRoot,
				manifest: { features: {} },
				runCommand: runner,
				prepareEnvironment: async () => {
					await writeFile(
						join(root, ".env.local"),
						renderGeneratedEnv("@appelent/dev env apply local", {
							VALUE: "ok",
						}),
					);
					return { exitCode: 0 };
				},
				applyBackendEnvironment: async () => ({ exitCode: 0 }),
			},
		});
		expect(result.status).toBe("failed");
		const ledger = await readWorkspaceLedger(stateRoot, identity.id);
		expect(ledger?.resources).toContainEqual(
			expect.objectContaining({
				kind: "convex-deployment",
				owned: true,
				status: "active",
			}),
		);
	});

	it("does not report a ready ledger after a generated output drifts", async () => {
		const { root, stateRoot, identity, policy } = await fixture();
		const events: string[] = [];
		const dependencies = {
			identity,
			stateRoot,
			manifest: { features: {} },
			runCommand: successfulRunner(root, events),
			prepareEnvironment: async () => {
				await mkdir(join(root, "apps/mobile"), { recursive: true });
				await writeFile(
					join(root, ".env.local"),
					renderGeneratedEnv("@appelent/dev env apply local", { VALUE: "ok" }),
				);
				await writeFile(
					join(root, "apps/mobile/.env.local"),
					renderGeneratedEnv("@appelent/dev env apply local", {
						EXPO_PUBLIC_VALUE: "ok",
					}),
				);
				return { exitCode: 0 };
			},
			applyBackendEnvironment: async () => ({ exitCode: 0 }),
		};
		expect(
			(await prepareWorkspace({ root, policy, dependencies })).status,
		).toBe("ready");
		await writeFile(join(root, ".env.local"), "changed\n");
		const rerun = await prepareWorkspace({ root, policy, dependencies });
		expect(rerun.status).toBe("failed");
		expect(rerun.findings).toContainEqual(
			expect.objectContaining({ code: "workspace.readiness.drift" }),
		);
	});

	it("cleans the token and files while reporting deployment expiry as pending", async () => {
		const { root, stateRoot, identity, policy } = await fixture();
		const events: string[] = [];
		await prepareWorkspace({
			root,
			policy,
			dependencies: {
				identity,
				stateRoot,
				manifest: { features: {} },
				runCommand: successfulRunner(root, events),
				prepareEnvironment: async () => {
					await mkdir(join(root, "apps/mobile"), { recursive: true });
					await writeFile(
						join(root, ".env.local"),
						renderGeneratedEnv("@appelent/dev env apply local", {
							VALUE: "ok",
						}),
					);
					await writeFile(
						join(root, "apps/mobile/.env.local"),
						renderGeneratedEnv("@appelent/dev env apply local", {
							EXPO_PUBLIC_VALUE: "ok",
						}),
					);
					return { exitCode: 0 };
				},
				applyBackendEnvironment: async () => ({ exitCode: 0 }),
			},
		});
		const cleaned = await cleanWorkspace({
			root,
			dependencies: {
				identity,
				stateRoot,
				runCommand: async (spec) => {
					events.push(`${spec.tool}:${spec.args.join(" ")}`);
					return { status: "ok", stdout: "" };
				},
			},
		});
		expect(cleaned.status).toBe("failed");
		expect(cleaned.findings).toContainEqual(
			expect.objectContaining({ code: "workspace.resource.pending-expiry" }),
		);
		expect(
			events.some((event) => event.includes("deployment token delete")),
		).toBe(true);
		await expect(
			readFile(join(root, ".env.local"), "utf8"),
		).rejects.toMatchObject({ code: "ENOENT" });
	});
});

describe("workspace contracts", () => {
	it("rejects malformed policy shapes and unbounded cloud expiry", () => {
		const result = readWorkspacePolicy({
			features: {},
			workspace: {
				backend: {
					mode: "cloud",
					project: "bad",
					expiration: "never",
					push: "yes",
				},
				install: "false",
				buildScripts: "build",
				outputs: { rootEnv: "../outside" },
			},
		});
		expect(result.findings.map((item) => item.code)).toEqual(
			expect.arrayContaining([
				"workspace.backend.project",
				"workspace.backend.expiration",
				"workspace.backend.push",
				"workspace.install",
				"workspace.buildScripts",
				"workspace.outputs.rootEnv",
			]),
		);
		expect(
			workspaceExpiryAt("in 5 days", new Date("2026-01-01T00:00:00Z")),
		).toBe("2026-01-06T00:00:00.000Z");
		expect(workspaceExpiryAt("in 31 days")).toBeNull();
	});

	it("refuses concurrent mutation of one workspace", async () => {
		const { stateRoot, identity } = await fixture();
		let release!: () => void;
		const held = withWorkspaceLock(
			stateRoot,
			identity,
			() =>
				new Promise<void>((done) => {
					release = done;
				}),
		);
		await new Promise((done) => setTimeout(done, 10));
		await expect(
			withWorkspaceLock(stateRoot, identity, async () => undefined),
		).rejects.toThrow("already running");
		release();
		await held;
	});

	it("rejects a malformed ledger before its paths can be used", async () => {
		const { stateRoot, identity, policy } = await fixture();
		const folder = join(stateRoot, "ledgers");
		await mkdir(folder, { recursive: true });
		await writeFile(
			join(folder, `${identity.id}.json`),
			JSON.stringify({
				schemaVersion: 1,
				workspace: identity,
				status: "failed",
				createdAt: new Date().toISOString(),
				updatedAt: new Date().toISOString(),
				policy,
				steps: [],
				resources: [],
				generatedFiles: [
					{
						path: "../outside",
						digest: "a".repeat(64),
						createdByWorkspace: true,
						status: "active",
					},
				],
			}),
		);
		await expect(readWorkspaceLedger(stateRoot, identity.id)).rejects.toThrow(
			"unreadable",
		);
	});
	it("renders help JSON without reading git or provider state", async () => {
		const output: string[] = [];
		const result = await runWorkspaceCli(["--help", "--json"], {
			root: "Z:\\path that does not exist",
			io: {
				writeOut: (value) => output.push(value),
				writeErr: (value) => output.push(value),
			},
		});
		expect(result.exitCode).toBe(0);
		expect(JSON.parse(output.join(""))).toMatchObject({
			command: "workspace",
			ok: true,
			result: { command: "help" },
		});
	});
});
