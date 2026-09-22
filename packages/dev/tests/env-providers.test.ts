import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	type EnvironmentEntry,
	type EnvironmentManifest,
	type EnvironmentPlacement,
	loadInfisicalSource,
	type ProcessSpec,
	runEnvCli,
} from "../src/env";

const roots: string[] = [];
afterEach(async () => {
	await Promise.all(
		roots.splice(0).map((root) => rm(root, { recursive: true, force: true })),
	);
});

async function root(): Promise<string> {
	const path = await mkdtemp(join(tmpdir(), "appelent env providers "));
	roots.push(path);
	return path;
}

const entry: EnvironmentEntry = {
	key: "token",
	infisicalKey: "token",
	secret: true,
	lands: { runtime: { name: "TOKEN", environments: ["local"] } },
};

function manifest(
	destination: EnvironmentPlacement["destination"],
): EnvironmentManifest {
	return {
		ENV_CONFIG: {
			appName: "provider-fixture",
			source: { environments: { local: "dev" }, paths: ["/"] },
			mobile: { path: "apps/mobile" },
			github: { repository: "AppElent/fixture" },
		},
		ENVIRONMENTS: ["local"],
		CONSUMERS: ["runtime"],
		ENTRIES: [entry],
		placementsFor: () => [
			{
				entry,
				consumer: "runtime",
				environment: "local",
				name: "TOKEN",
				destination,
				suppliedBy: null,
			},
		],
	};
}

async function apply(destination: EnvironmentPlacement["destination"]) {
	const projectRoot = await root();
	await mkdir(join(projectRoot, "apps/mobile"), { recursive: true });
	const calls: ProcessSpec[] = [];
	const result = await runEnvCli(["apply", "local", "--json"], {
		root: projectRoot,
		manifest: manifest(destination),
		io: { writeOut: () => undefined, writeErr: () => undefined },
		dependencies: {
			loadSource: async () => ({
				values: { token: "s3cret value" },
				folders: { "/": { token: "s3cret value" } },
				overrides: [],
			}),
			runProcess: async (spec) => {
				calls.push(spec);
				return { status: "ok", stdout: "" };
			},
		},
	});
	expect(result.exitCode).toBe(0);
	return calls.at(0) as ProcessSpec;
}

describe("provider command bindings", () => {
	it("passes GitHub values over stdin without a literal body argument", async () => {
		const call = await apply({ kind: "github", scope: "repo" });
		expect(call.args).toEqual([
			"secret",
			"set",
			"TOKEN",
			"--repo",
			"AppElent/fixture",
		]);
		expect(call.input).toBe("s3cret value");
	});

	it("targets Convex explicitly, supplies the value on stdin, and removes ambient deploy-key routing", async () => {
		const call = await apply({
			kind: "convex",
			target: "staging",
			project: "fixture",
		});
		expect(call.args).toEqual([
			"env",
			"set",
			"TOKEN",
			"--deployment",
			"staging",
		]);
		expect(call.input).toBe("s3cret value");
		expect(call.removeEnv).toContain("CONVEX_DEPLOY_KEY");
		expect(call.removeEnv).toContain("CONVEX_DEPLOYMENT_TOKEN");
	});

	it("uses the EAS 16-compatible create --force form without unsupported JSON output", async () => {
		const call = await apply({ kind: "eas", environment: "development" });
		expect(call.args[0]).toBe("env:create");
		expect(call.args).toContain("--force");
		expect(call.args).not.toContain("--json");
		expect(call.args).toContain("s3cret value");
	});

	it("passes the repository's explicit Infisical project reference on every folder export", async () => {
		const projectRoot = await root();
		await writeFile(
			join(projectRoot, ".infisical.json"),
			JSON.stringify({ workspaceId: "project-123" }),
		);
		const calls: ProcessSpec[] = [];
		await loadInfisicalSource({
			root: projectRoot,
			environment: "local",
			manifest: manifest({ kind: "file", path: ".env.local" }),
			runProcess: async (spec) => {
				calls.push(spec);
				return { status: "ok", stdout: "{}" };
			},
		});
		expect(calls).toHaveLength(1);
		expect(calls[0]?.args).toContain("--projectId=project-123");
	});
});

it("sends Worker values as JSON over stdin, preserving multiline whitespace", async () => {
	const { writeRemotePlacement } = await import("../src/env/providers");
	const value = "  héllo 'quoted'\n$(literal)\n";
	const configured = manifest({ kind: "worker", worker: "fixture-worker" });
	const placement = configured.placementsFor("local")[0];
	if (!placement) throw new Error("fixture missing");
	let captured: ProcessSpec | undefined;
	await writeRemotePlacement(
		await root(),
		configured.ENV_CONFIG,
		placement,
		value,
		async (spec) => {
			captured = spec;
			return { status: "ok", stdout: "" };
		},
	);
	expect(captured?.args).toEqual([
		"secret",
		"bulk",
		"--name",
		"fixture-worker",
	]);
	expect(JSON.parse(captured?.input ?? "{}")).toEqual({ TOKEN: value });
	expect(captured?.args).not.toContain(value);
});
