import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { runDoctor } from "../src/checks/doctor";
import type { ToolProbe } from "../src/checks/tools";
import { loadManifest } from "../src/project/manifest";

const fixtures = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
const available: ToolProbe = async (command) => ({
	found: true,
	version: command.includes("node") ? "22.15.0" : "11.0.0",
});

describe.each([
	"gather-legacy",
	"workouts-legacy",
])("legacy fixture %s", (name) => {
	const root = join(fixtures, name);

	it("loads losslessly and preserves every legacy field", async () => {
		const path = join(root, "appelent.json");
		const sourceValue = JSON.parse(await readFile(path, "utf8"));
		const document = await loadManifest(path);
		expect(JSON.parse(JSON.stringify(document.manifest))).toEqual(sourceValue);
	});

	it("runs the read-only doctor against the captured project shape", async () => {
		const report = await runDoctor(root, { toolProbe: available });
		expect(report.projectRoot).toBe(root);
		expect(report.summary.fail).toBe(0);
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "project.manifest", status: "pass" }),
		);
		expect(report.checks).toContainEqual(
			expect.objectContaining({ id: "targets.detected" }),
		);
		expect(JSON.stringify(report)).not.toContain("options");
	});
});

it("preserves Workouts' intentionally absent environment manifest", async () => {
	const report = await runDoctor(join(fixtures, "workouts-legacy"), {
		toolProbe: available,
	});
	expect(report.checks).toContainEqual(
		expect.objectContaining({
			id: "environment.manifest",
			status: "info",
			summary: "No environment manifest is declared or detected",
		}),
	);
});

it("statically inspects the Gather environment contract with explicit limits", async () => {
	const report = await runDoctor(join(fixtures, "gather-legacy"), {
		toolProbe: available,
	});
	expect(report.checks).toContainEqual(
		expect.objectContaining({ id: "environment.manifest", status: "pass" }),
	);
	expect(report.checks).toContainEqual(
		expect.objectContaining({
			id: "environment.static-limitations",
			status: "warn",
		}),
	);
});
