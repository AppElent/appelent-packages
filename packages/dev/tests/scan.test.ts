import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { scanProject } from "../src/checks/scan";

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});
it("inventories independent targets and distinguishes evidence from review candidates without executing config", async () => {
	const root = await mkdtemp(join(tmpdir(), "appelent scan "));
	roots.push(root);
	await mkdir(join(root, "apps/mobile/src"), { recursive: true });
	await writeFile(
		join(root, "package.json"),
		JSON.stringify({
			scripts: { typecheck: "tsc" },
			dependencies: { example: "latest" },
		}),
	);
	await writeFile(
		join(root, "apps/mobile/package.json"),
		JSON.stringify({
			dependencies: { expo: "57.0.0", "@clerk/expo": "4.2.3" },
		}),
	);
	await writeFile(
		join(root, "apps/mobile/src/index.tsx"),
		"export const Screen = () => <div>private user text</div>;",
	);
	await writeFile(
		join(root, "env.manifest.ts"),
		'throw new Error("never execute this manifest");',
	);
	await writeFile(join(root, ".env.local"), "SECRET=fixture-secret");
	const report = await scanProject(root);
	expect(report.targets).toHaveLength(2);
	expect(report.candidates).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				id: "versions:package.json",
				confidence: "observed",
			}),
			expect.objectContaining({
				id: "native-auth:apps/mobile/package.json",
				kind: "package",
				confidence: "review-needed",
			}),
			expect.objectContaining({ id: "ui-states", kind: "guideline" }),
		]),
	);
	expect(JSON.stringify(report)).not.toMatch(
		/fixture-secret|private user text|never execute/,
	);
});
it("skips dependency trees and records bounded scan coverage", async () => {
	const root = await mkdtemp(join(tmpdir(), "appelent scan "));
	roots.push(root);
	await mkdir(join(root, "node_modules/fake"), { recursive: true });
	await writeFile(
		join(root, "node_modules/fake/package.json"),
		'{"dependencies":{"expo":"*"}}',
	);
	await writeFile(join(root, "oversize.ts"), "x".repeat(600 * 1024));
	await writeFile(join(root, "package.json"), "invalid");
	const report = await scanProject(root);
	expect(report.coverage.limited).toBe(true);
	expect(report.targets).toHaveLength(0);
	expect(report.candidates.map((c) => c.id)).toContain(
		"invalid-package:package.json",
	);
	expect(report.candidates.some((c) => c.id.startsWith("native:"))).toBe(false);
});
