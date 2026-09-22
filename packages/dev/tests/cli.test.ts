import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { ToolProbe } from "../src/checks/tools";
import { runCli } from "../src/commands/runtime";

const temporary: string[] = [];
const probe: ToolProbe = async (command) => ({
	found: true,
	version: command.includes("node") ? "22.15.0" : "11.0.0",
});

async function project(): Promise<string> {
	const parent = await mkdtemp(join(tmpdir(), "appelent cli "));
	temporary.push(parent);
	const root = join(parent, "path with spaces");
	await mkdir(root);
	await writeFile(join(root, "appelent.json"), '{"features":{}}');
	await writeFile(join(root, "package.json"), '{"name":"fixture"}');
	return root;
}

function capture() {
	const stdout: string[] = [];
	const stderr: string[] = [];
	return {
		stdout,
		stderr,
		io: {
			writeOut: (value: string) => stdout.push(value),
			writeErr: (value: string) => stderr.push(value),
		},
	};
}

afterEach(async () => {
	await Promise.all(
		temporary.splice(0).map((path) => rm(path, { recursive: true })),
	);
});

describe("CLI output contract", () => {
	it("emits a JSON doctor envelope with its exit outcome", async () => {
		const root = await project();
		const output = capture();
		const result = await runCli(["doctor", root, "--json", "--dry-run"], {
			io: output.io,
			toolProbe: probe,
		});
		const parsed = JSON.parse(output.stdout.join(""));
		expect(result.exitCode).toBe(0);
		expect(parsed).toMatchObject({
			schemaVersion: 1,
			command: "doctor",
			ok: true,
			exitCode: 0,
			projectRoot: root,
		});
	});

	it("returns a scan envelope without running project scripts", async () => {
		const root = await project();
		const output = capture();
		const result = await runCli(["scan", "--json"], {
			cwd: root,
			io: output.io,
		});
		expect(result.exitCode).toBe(0);
		const parsed = JSON.parse(output.stdout.join(""));
		expect(parsed).toMatchObject({
			schemaVersion: 1,
			command: "scan",
			ok: true,
		});
		expect(parsed.result.targets).toHaveLength(1);
		expect(output.stderr).toEqual([]);
	});

	it.each([
		"workspace",
		"host",
		"create",
		"adopt",
		"add",
		"upgrade",
		"recipe",
		"capabilities",
	])("routes %s help without a project", async (command) => {
		const output = capture();
		const result = await runCli([command, "--help", "--json"], {
			io: output.io,
		});
		expect(result.exitCode).toBe(0);
		expect(JSON.parse(output.stdout.join("")).ok).toBe(true);
	});

	it("supports help and version in human and JSON modes", async () => {
		const human = capture();
		expect((await runCli(["--version"], { io: human.io })).exitCode).toBe(0);
		expect(human.stdout.join("")).toContain("0.3.0");

		const json = capture();
		expect((await runCli(["--help", "--json"], { io: json.io })).exitCode).toBe(
			0,
		);
		expect(JSON.parse(json.stdout.join(""))).toMatchObject({
			command: "help",
			ok: true,
		});
	});

	it("uses usage exit code for unknown commands", async () => {
		const output = capture();
		const result = await runCli(["unknown", "--json"], { io: output.io });
		expect(result.exitCode).toBe(2);
		expect(JSON.parse(output.stdout.join(""))).toMatchObject({ exitCode: 2 });
	});
});

const envFixture = `
export const ENV_CONFIG = { appName: 'fixture', source: { environments: { local: 'dev' }, paths: ['/'] } };
export const ENVIRONMENTS = ['local'];
export const CONSUMERS = ['vite-build'];
export const ENTRIES = [{ key: 'url', infisicalKey: 'url', secret: false, lands: { 'vite-build': { name: 'VITE_URL', environments: ['local'] } } }];
export function placementsFor(environment: string) { return [{ entry: ENTRIES[0], consumer: 'vite-build', environment, name: 'VITE_URL', destination: { kind: 'file', path: '.env.local' }, suppliedBy: null }]; }
`;

describe("environment dispatch", () => {
	it("resolves a configured typed manifest from a child directory and generates without app dependencies", async () => {
		const root = await project();
		await mkdir(join(root, "config"));
		await mkdir(join(root, "child"));
		await writeFile(
			join(root, "appelent.json"),
			JSON.stringify({ features: {}, envManifest: "config/environment.ts" }),
		);
		await writeFile(join(root, "config/environment.ts"), envFixture);
		const output = capture();
		expect(
			(
				await runCli(["env", "generate", "--json"], {
					cwd: join(root, "child"),
					io: output.io,
				})
			).exitCode,
		).toBe(0);
		expect(JSON.parse(output.stdout.join(""))).toMatchObject({
			schemaVersion: 1,
			command: "env",
			projectRoot: root,
			ok: true,
			result: { command: "generate" },
		});
		const check = capture();
		expect(
			(await runCli(["env", "check", "--json"], { cwd: root, io: check.io }))
				.exitCode,
		).toBe(0);
	});

	it.each([
		["check"],
		["apply"],
		["generate", "local"],
		["check", "unknown"],
	])("returns one JSON envelope on failure: %s", async (...args) => {
		const root = await project();
		if (args[0] !== "check" || args.length > 1)
			await writeFile(join(root, "env.manifest.ts"), envFixture);
		const output = capture();
		const result = await runCli(["env", ...args, "--json"], {
			cwd: root,
			io: output.io,
		});
		expect(result.exitCode).not.toBe(0);
		expect(JSON.parse(output.stdout.join(""))).toMatchObject({
			command: "env",
			ok: false,
			exitCode: result.exitCode,
		});
	});
});

it("prints actionable recipe help and capability names without JSON", async () => {
	const help = capture();
	expect(
		(await runCli(["recipe", "--help"], { cwd: process.cwd(), io: help.io }))
			.exitCode,
	).toBe(0);
	expect(help.stdout.join("")).toContain("recipe list|plan|apply|verify");
	const list = capture();
	expect(
		(await runCli(["capabilities"], { cwd: process.cwd(), io: list.io }))
			.exitCode,
	).toBe(0);
	expect(list.stdout.join("")).toContain("mobile.foundation");
});
