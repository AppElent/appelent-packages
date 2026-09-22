import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renderGeneratedEnv } from "../src/env/files";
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

async function context() {
	const root = await mkdtemp(join(tmpdir(), "appelent-resume-"));
	temporary.push(root);
	await writeFile(join(root, "appelent.json"), '{"features":{}}\n');
	const identity: WorkspaceIdentity = {
		id: "abcdefabcdefabcdefabcdef",
		repositoryPath: root,
		worktreePath: root,
		repositoryFingerprint: "1".repeat(64),
		hostFingerprint: "2".repeat(64),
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
	return { root, stateRoot: join(root, "state"), identity, policy };
}

describe("workspace ordering and resume", () => {
	it("strips deployment selectors from dependency installation", async () => {
		const { root, stateRoot, identity, policy } = await context();
		policy.install = true;
		policy.backend.mode = "none";
		const calls: string[] = [];
		const result = await prepareWorkspace({
			root,
			policy,
			dependencies: {
				identity,
				stateRoot,
				manifest: { features: {} },
				runCommand: async (spec) => {
					calls.push(`${spec.tool}:${spec.args.join(" ")}`);
					if (spec.args[0] === "install") {
						expect(spec.removeEnv).toEqual(
							expect.arrayContaining([
								"CONVEX_DEPLOY_KEY",
								"CONVEX_DEPLOYMENT_TOKEN",
							]),
						);
						await mkdir(join(root, "node_modules"));
					}
					return { status: "ok", stdout: "1\n" };
				},
				prepareEnvironment: async () => ({ exitCode: 0 }),
			},
		});
		expect(result.status).toBe("ready");
		expect(calls).toEqual(["pnpm:--version", "pnpm:install"]);
	});

	it("refuses to resume when a generated file was lost after partial failure", async () => {
		const { root, stateRoot, identity, policy } = await context();
		policy.backend.scopedCredential = false;
		policy.backend.push = false;
		let commandCalls = 0;
		const dependencies = {
			identity,
			stateRoot,
			manifest: { features: {} },
			runCommand: async (spec: Parameters<WorkspaceCommandRunner>[0]) => {
				commandCalls += 1;
				if (spec.args[0] === "--version")
					return { status: "ok" as const, stdout: "1\n" };
				return { status: "failed" as const };
			},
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
		};
		const first = await prepareWorkspace({ root, policy, dependencies });
		expect(first.status).toBe("failed");
		await rm(join(root, ".env.local"));
		const beforeResume = commandCalls;
		const resumed = await prepareWorkspace({ root, policy, dependencies });
		expect(resumed.status).toBe("failed");
		expect(resumed.findings).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ code: "workspace.resume.drift" }),
			]),
		);
		expect(commandCalls).toBe(beforeResume);
	});
	it("resumes a failed push without provisioning or minting again", async () => {
		const { root, stateRoot, identity, policy } = await context();
		const events: string[] = [];
		let failPush = true;
		const runner: WorkspaceCommandRunner = async (spec) => {
			if (spec.tool === "convex" && spec.args[0] === "dev" && failPush) {
				events.push("push-failed");
				return { status: "failed" };
			}
			events.push(`${spec.tool}:${spec.args.join(" ")}`);
			if (spec.tool === "convex" && spec.args[1] === "select")
				return { status: "not-found" };
			if (spec.tool === "convex" && spec.args[1] === "create") {
				await writeFile(
					join(spec.cwd, ".env.local"),
					"CONVEX_DEPLOYMENT=dev:resumable\nVITE_CONVEX_URL=https://resume.example.test\n",
				);
				return { status: "ok", stdout: "" };
			}
			if (spec.args.includes("token"))
				return { status: "ok", stdout: "dev:resumable|synthetic-secret\n" };
			return { status: "ok", stdout: "1\n" };
		};
		const dependencies = {
			identity,
			stateRoot,
			manifest: { features: {} },
			runCommand: runner,
			prepareEnvironment: async () => {
				events.push("source");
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
			applyBackendEnvironment: async () => {
				events.push("backend-env");
				return { exitCode: 0 };
			},
		};
		expect(
			(await prepareWorkspace({ root, policy, dependencies })).status,
		).toBe("failed");
		failPush = false;
		expect(
			(await prepareWorkspace({ root, policy, dependencies })).status,
		).toBe("ready");
		expect(events.filter((item) => item === "source")).toHaveLength(1);
		expect(
			events.filter((item) => item.includes("deployment create")),
		).toHaveLength(1);
		expect(events.filter((item) => item.includes("token create"))).toHaveLength(
			1,
		);
	});
});
