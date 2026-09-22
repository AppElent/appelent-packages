import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { checkEnvironmentManifest } from "../src/checks/environment";

const temporary: string[] = [];

async function manifest(source: string): Promise<string> {
	const directory = await mkdtemp(join(tmpdir(), "appelent env test "));
	temporary.push(directory);
	const path = join(directory, "env.manifest.ts");
	await writeFile(path, source);
	return path;
}

afterEach(async () => {
	await Promise.all(
		temporary.splice(0).map((path) => rm(path, { recursive: true })),
	);
});

describe("environment manifest static inspection", () => {
	it("reports public visibility, collision, missing metadata, and static limits", async () => {
		const path = await manifest(`
			export const ENVIRONMENTS = ["local"] as const;
			export const CONSUMERS = ["vite-build"] as const;
			export const ENTRIES = [
				{ key: "first", secret: true, lands: { "vite-build": { name: "PUBLIC", environments: ["local"] } } },
				{ key: "second", secret: false, lands: { "vite-build": { name: "PUBLIC", environments: ["local"] } } },
				{ key: "missing", lands: {} },
			] as const;
		`);
		const checks = await checkEnvironmentManifest(path);
		const ids = checks.map((check) => check.id);
		expect(ids).toContain("environment.entry.0.vite-build.visibility");
		expect(ids).toContain("environment.entry.1.vite-build.collision");
		expect(ids).toContain("environment.entry.2");
		expect(ids).toContain("environment.static-limitations");
		expect(
			checks.find((check) => check.id === "environment.manifest")?.status,
		).toBe("pass");
	});

	it("fails closed when required exports are computed", async () => {
		const path = await manifest(`
			const make = () => ["local"];
			export const ENVIRONMENTS = make();
			export const CONSUMERS = ["local-tooling"];
			export const ENTRIES = [];
		`);
		const checks = await checkEnvironmentManifest(path);
		expect(checks).toContainEqual(
			expect.objectContaining({
				id: "environment.export.environments",
				status: "fail",
			}),
		);
	});
});
