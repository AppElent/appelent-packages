import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renderGeneratedEnv } from "../src/env/files";
import {
	cleanupProviderResource,
	prepareBackend,
} from "../src/workspace/provider";
import type {
	WorkspaceCommandRunner,
	WorkspaceIdentity,
	WorkspacePolicy,
	WorkspaceResource,
} from "../src/workspace/types";

const temporary: string[] = [];
afterEach(async () => {
	for (const path of temporary.splice(0))
		await rm(path, { recursive: true, force: true });
});

const policy: WorkspacePolicy = {
	backend: {
		mode: "local",
		project: "team:application",
		expiration: "in 5 days",
		scopedCredential: false,
		push: false,
	},
	install: false,
	buildScripts: [],
	outputs: { rootEnv: ".env.local", mobileUrlName: "EXPO_PUBLIC_CONVEX_URL" },
	ports: {},
};

async function root(name: string) {
	const path = await mkdtemp(join(tmpdir(), `${name}-`));
	temporary.push(path);
	await writeFile(
		join(path, ".env.local"),
		renderGeneratedEnv("@appelent/dev env apply local", { VALUE: name }),
	);
	return path;
}

function identity(path: string, id: string): WorkspaceIdentity {
	return {
		id,
		repositoryPath: path,
		worktreePath: path,
		repositoryFingerprint: "a".repeat(64),
		hostFingerprint: "b".repeat(64),
	};
}

describe("local backend isolation", () => {
	it("uses each worktree's own local configuration directory", async () => {
		const first = await root("first-worktree");
		const second = await root("second-worktree");
		const calls: string[] = [];
		const runner: WorkspaceCommandRunner = async (spec) => {
			calls.push(spec.cwd);
			if (spec.args[1] === "select") return { status: "not-found" };
			if (spec.args[1] === "create") {
				await writeFile(
					join(spec.cwd, ".env.local"),
					`CONVEX_DEPLOYMENT=local:${spec.cwd === first ? "first" : "second"}\nVITE_CONVEX_URL=http://127.0.0.1:${spec.cwd === first ? "3210" : "4210"}\n`,
				);
				return { status: "ok", stdout: "" };
			}
			return { status: "ok", stdout: "" };
		};
		const resources: WorkspaceResource[] = [];
		await prepareBackend({
			root: first,
			isolationRoot: join(first, "state"),
			identity: identity(first, "111111111111111111111111"),
			policy,
			run: runner,
			editor: "t3",
			now: new Date("2026-09-21T00:00:00Z"),
			checkpoint: async (resource) => {
				resources.push(resource);
			},
		});
		await prepareBackend({
			root: second,
			isolationRoot: join(second, "state"),
			identity: identity(second, "222222222222222222222222"),
			policy,
			run: runner,
			editor: "orca",
			now: new Date("2026-09-21T00:00:00Z"),
			checkpoint: async (resource) => {
				resources.push(resource);
			},
		});
		expect(new Set(calls)).toEqual(new Set([first, second]));
		expect(await readFile(join(first, ".env.local"), "utf8")).toContain(
			"local:first",
		);
		expect(await readFile(join(second, ".env.local"), "utf8")).toContain(
			"local:second",
		);
		expect(resources.filter((item) => item.status === "active")).toHaveLength(
			4,
		);
	});

	it("fails closed when a fallback dotenv file contains a deployment selector", async () => {
		const path = await root("contaminated");
		await writeFile(
			join(path, ".env"),
			"CONVEX_DEPLOY_KEY=dev:parent|secret\n",
		);
		let called = false;
		await expect(
			prepareBackend({
				root: path,
				isolationRoot: join(path, "state"),
				identity: identity(path, "333333333333333333333333"),
				policy,
				run: async () => {
					called = true;
					return { status: "ok", stdout: "" };
				},
				editor: "t3",
				now: new Date(),
				checkpoint: async () => undefined,
			}),
		).rejects.toThrow("refuses deployment selectors");
		expect(called).toBe(false);
	});
});

describe("provider recovery and expiry", () => {
	it("preserves ownership and expiry after creation output cannot be parsed", async () => {
		const path = await root("cloud-recovery");
		const cloudPolicy: WorkspacePolicy = {
			...policy,
			backend: { ...policy.backend, mode: "cloud" },
		};
		const checkpoints: WorkspaceResource[] = [];
		let attempt = 0;
		const runner: WorkspaceCommandRunner = async (spec) => {
			if (spec.args[1] === "select") {
				if (attempt === 0) return { status: "not-found" };
				await writeFile(
					join(spec.cwd, ".env.local"),
					"CONVEX_DEPLOYMENT=dev:recovered\nVITE_CONVEX_URL=https://recovered.example.test\n",
				);
				return { status: "ok", stdout: "" };
			}
			if (spec.args[1] === "create") {
				await writeFile(
					join(spec.cwd, ".env.local"),
					"CONVEX_DEPLOYMENT=dev:created\n",
				);
				return { status: "ok", stdout: "" };
			}
			return { status: "ok", stdout: "" };
		};
		const request = {
			root: path,
			isolationRoot: join(path, "state"),
			identity: identity(path, "444444444444444444444444"),
			policy: cloudPolicy,
			run: runner,
			editor: "t3",
			now: new Date("2026-09-21T00:00:00Z"),
			checkpoint: async (resource: WorkspaceResource) => {
				checkpoints.push(structuredClone(resource));
			},
		};
		await expect(prepareBackend(request)).rejects.toThrow(
			"did not provide client outputs",
		);
		const owned = checkpoints.at(-1);
		expect(owned).toMatchObject({ owned: true, status: "active" });
		expect(owned?.expiresAt).toBe("2026-09-26T00:00:00.000Z");
		attempt = 1;
		const recovered = await prepareBackend({ ...request, existing: owned });
		expect(recovered?.resource).toMatchObject({
			owned: true,
			expiresAt: "2026-09-26T00:00:00.000Z",
		});
	});

	it("confirms an expired deployment is absent instead of trusting the clock", async () => {
		const path = await root("expired-cleanup");
		const resource: WorkspaceResource = {
			kind: "convex-deployment",
			id: "team:application:dev/workspace",
			owned: true,
			status: "active",
			cleanup: "expiry",
			expiresAt: "2026-09-20T00:00:00.000Z",
		};
		const seen: string[] = [];
		const absent = await cleanupProviderResource(
			path,
			join(path, "cleanup"),
			resource,
			async (spec) => {
				seen.push(spec.args.join(" "));
				expect(spec.removeEnv).toEqual(
					expect.arrayContaining([
						"CONVEX_DEPLOY_KEY",
						"CONVEX_DEPLOYMENT_TOKEN",
					]),
				);
				return { status: "not-found" };
			},
			new Date("2026-09-21T00:00:00Z"),
		);
		expect(absent.status).toBe("absent");
		expect(seen).toEqual(["deployment select team:application:dev/workspace"]);

		const denied = await cleanupProviderResource(
			path,
			join(path, "cleanup-denied"),
			resource,
			async () => ({ status: "denied" }),
			new Date("2026-09-21T00:00:00Z"),
		);
		expect(denied.status).toBe("inaccessible");
	});
});
