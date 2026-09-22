import { createHash } from "node:crypto";
import {
	mkdir,
	mkdtemp,
	readdir,
	readFile,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runDoctor } from "../src/checks/doctor";
import type { ToolProbe } from "../src/checks/tools";

const temporary: string[] = [];
const available: ToolProbe = async (command) => ({
	found: true,
	version: command.includes("node") ? "22.15.0" : "11.0.0",
});

async function makeProject(name = "project with spaces"): Promise<string> {
	const parent = await mkdtemp(join(tmpdir(), "appelent doctor "));
	temporary.push(parent);
	const root = join(parent, name);
	await mkdir(root);
	await writeFile(
		join(root, "appelent.json"),
		JSON.stringify({
			features: {
				baseline: { version: 5, steps: [6, 9, 14, 15] },
				guidance: { version: 2, steps: [1] },
			},
			targets: { web: { path: ".", kind: "web", scripts: { verify: "test" } } },
		}),
	);
	await writeFile(
		join(root, "package.json"),
		JSON.stringify({
			name: "fixture",
			scripts: { test: "secret-command --token nope" },
		}),
	);
	return root;
}

async function digest(directory: string): Promise<string> {
	const files: string[] = [];
	async function walk(path: string): Promise<void> {
		for (const entry of await readdir(path, { withFileTypes: true })) {
			const child = join(path, entry.name);
			if (entry.isDirectory()) await walk(child);
			else files.push(child);
		}
	}
	await walk(directory);
	files.sort();
	const hash = createHash("sha256");
	for (const path of files) {
		hash.update(relative(directory, path));
		hash.update(await readFile(path));
	}
	return hash.digest("hex");
}

afterEach(async () => {
	await Promise.all(
		temporary.splice(0).map((path) => rm(path, { recursive: true })),
	);
});

describe("doctor", () => {
	it("inspects a project with spaces without writes or script contents", async () => {
		const root = await makeProject();
		const before = await digest(root);
		const report = await runDoctor(root, { toolProbe: available });
		const after = await digest(root);
		expect(after).toBe(before);
		expect(report.projectRoot).toBe(root);
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "capability.guidance", status: "warn" }),
		);
		expect(JSON.stringify(report)).not.toContain("secret-command");
		expect(JSON.stringify(report)).not.toContain("nope");
		expect(JSON.stringify(report)).toContain("full compliance is not inferred");
	});

	it("reports missing prerequisites without exposing diagnostics", async () => {
		const root = await makeProject("missing tools");
		const probe: ToolProbe = async () => ({ found: false });
		const report = await runDoctor(root, { toolProbe: probe });
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "tool.pnpm", status: "fail" }),
		);
	});

	it("includes custom declared targets in provider prerequisites", async () => {
		const root = await makeProject("custom target");
		const native = join(root, "native", "client");
		await mkdir(native, { recursive: true });
		await writeFile(
			join(root, "appelent.json"),
			JSON.stringify({
				features: {},
				targets: { native: { path: "native/client", kind: "mobile" } },
			}),
		);
		await writeFile(
			join(native, "package.json"),
			JSON.stringify({
				name: "native-client",
				devDependencies: { "eas-cli": "1.0.0" },
			}),
		);
		await writeFile(join(native, "eas.json"), "{}");
		const missing: ToolProbe = async (command, args) => ({
			found: ![command, ...args].join(" ").toLowerCase().includes("eas"),
			version: command.includes("node") ? "22.15.0" : "11.0.0",
		});
		const report = await runDoctor(root, { toolProbe: missing });
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "tool.eas", status: "fail" }),
		);
	});

	it("rejects a declared target that escapes through a filesystem link", async () => {
		const root = await makeProject("linked target");
		const outside = join(root, "..", "outside target");
		await mkdir(outside);
		await writeFile(join(outside, "package.json"), '{"name":"outside"}');
		await symlink(outside, join(root, "linked"), "junction");
		await writeFile(
			join(root, "appelent.json"),
			JSON.stringify({
				features: {},
				targets: { linked: { path: "linked", kind: "web" } },
			}),
		);
		const report = await runDoctor(root, { toolProbe: available });
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "target.linked.path", status: "fail" }),
		);
	});

	it("checks backend script roles at the owning root package without inferring coverage", async () => {
		const root = await makeProject("backend target");
		await mkdir(join(root, "convex"));
		await writeFile(
			join(root, "package.json"),
			JSON.stringify({
				name: "backend-owner",
				scripts: { typecheck: "tsc --noEmit" },
			}),
		);
		await writeFile(
			join(root, "appelent.json"),
			JSON.stringify({
				features: {},
				targets: {
					backend: {
						path: "convex",
						kind: "backend",
						scripts: { check: "typecheck" },
					},
				},
				guidelines: ["web-ui"],
			}),
		);
		const report = await runDoctor(root, { toolProbe: available });
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "target.backend.scripts", status: "pass" }),
		);
		expect(report.checks).toContainEqual(
			expect.objectContaining({
				id: "target.backend.coverage",
				status: "info",
			}),
		);
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "guidelines.review", status: "info" }),
		);
	});

	it("does not expose malformed manifest values", async () => {
		const root = await makeProject("malformed");
		await writeFile(
			join(root, "appelent.json"),
			'{"features":{"auth":{"version":"credential-value"}}}',
		);
		const report = await runDoctor(root, { toolProbe: available });
		expect(JSON.stringify(report)).not.toContain("credential-value");
		expect(report.summary.fail).toBeGreaterThan(0);
	});
});
