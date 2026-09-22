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
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { runCli } from "../src/commands/runtime";
import { type GuidelineBundle, parseBundle } from "../src/guidelines/bundle";
import {
	applyGuidelines,
	checkGuidelines,
	loadBundle,
	planGuidelines,
} from "../src/guidelines/engine";

const temporary: string[] = [];
async function project() {
	const root = await mkdtemp(join(tmpdir(), "guidelines test "));
	temporary.push(root);
	return root;
}
function bundle(version = "1.0.0"): GuidelineBundle {
	return parseBundle({
		schemaVersion: 1,
		name: "appelent-guidelines",
		version,
		sets: {
			general: {
				description: "Engineering",
				when: "For code changes, read engineering.md.",
				files: {
					"engineering.md":
						"# Engineering\n\nKeep domain behavior in the app.\n",
				},
			},
			web: {
				description: "Web",
				when: "For browser work, read ui.md.",
				files: { "ui.md": "# Browser UI\n" },
			},
			mobile: {
				description: "Mobile",
				when: "For native work, read ui.md.",
				files: { "ui.md": "# Native UI\n" },
			},
		},
	});
}
async function snapshot(root: string): Promise<Record<string, string>> {
	const files: Record<string, string> = {};
	async function visit(dir: string, prefix: string) {
		for (const entry of await readdir(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) await visit(path, `${prefix + entry.name}/`);
			else files[prefix + entry.name] = await readFile(path, "utf8");
		}
	}
	await visit(root, "");
	return files;
}
afterEach(async () => {
	await Promise.all(
		temporary
			.splice(0)
			.map((root) => rm(root, { recursive: true, force: true })),
	);
});

it("previews without writes and installs selected sets with a discovery pointer", async () => {
	const root = await project();
	const plan = await planGuidelines(root, bundle(), ["general", "web"]);
	expect(plan.conflicts).toEqual([]);
	expect(await readdir(root)).toEqual([]);
	await applyGuidelines(root, bundle(), ["general", "web"]);
	expect((await checkGuidelines(root)).findings).toEqual([]);
	expect(await readFile(join(root, "AGENTS.md"), "utf8")).toContain(
		"docs/guidelines/shared/README.md",
	);
	const files = await snapshot(root);
	expect(files["docs/guidelines/shared/web/ui.md"]).toBe("# Browser UI\n");
	expect(files["docs/guidelines/shared/mobile/ui.md"]).toBeUndefined();
	expect(files[".appelent/guidelines.json"]).not.toContain(root);
	expect(
		(await planGuidelines(root, bundle())).changes.every(
			(change) => change.action === "unchanged",
		),
	).toBe(true);
});

it("updates pinned copies while preserving app guidance and unrelated agent instructions", async () => {
	const root = await project();
	const instructions = "# Repo\r\n\r\nKeep these instructions exactly.\r\n";
	await writeFile(join(root, "AGENTS.md"), instructions);
	await applyGuidelines(root, bundle(), ["general", "web"]);
	const appPath = join(root, "docs/guidelines/app.md");
	await writeFile(appPath, "# Our design choices\n");
	const next = bundle("1.1.0");
	(next.sets.general as NonNullable<typeof next.sets.general>).files[
		"engineering.md"
	] = "# New rules\n";
	await applyGuidelines(root, next);
	expect(await readFile(appPath, "utf8")).toBe("# Our design choices\n");
	expect(
		(await readFile(join(root, "AGENTS.md"), "utf8")).startsWith(instructions),
	).toBe(true);
	expect((await checkGuidelines(root)).version).toBe("1.1.0");
	expect((await checkGuidelines(root)).findings).toEqual([]);
});

it("blocks the whole update on locally edited managed content", async () => {
	const root = await project();
	await applyGuidelines(root, bundle(), ["general", "web"]);
	await writeFile(
		join(root, "docs/guidelines/shared/web/ui.md"),
		"# Local customization\n",
	);
	const before = await snapshot(root);
	const result = await applyGuidelines(root, bundle("1.1.0"));
	expect(result.conflicts).toHaveLength(1);
	expect(await snapshot(root)).toEqual(before);
	expect((await checkGuidelines(root)).findings).toEqual([
		"docs/guidelines/shared/web/ui.md: locally edited",
	]);
});

it("refuses modified agent blocks and preserves all files on conflict", async () => {
	const root = await project();
	await applyGuidelines(root, bundle(), ["general"]);
	const agentPath = join(root, "AGENTS.md");
	await writeFile(
		agentPath,
		(await readFile(agentPath, "utf8")).replace(
			"Before implementing",
			"Instead of implementing",
		),
	);
	const before = await snapshot(root);
	expect((await applyGuidelines(root, bundle("1.1.0"))).conflicts[0]).toContain(
		"instruction block",
	);
	expect(await snapshot(root)).toEqual(before);
});

it("removes only unchanged owned files when a set is deselected", async () => {
	const root = await project();
	await applyGuidelines(root, bundle(), ["general", "web"]);
	await writeFile(
		join(root, "docs/guidelines/shared/web/custom.md"),
		"App owned\n",
	);
	await applyGuidelines(root, bundle(), ["general"]);
	expect(await readdir(join(root, "docs/guidelines/shared/web"))).toEqual([
		"custom.md",
	]);
	expect((await checkGuidelines(root)).sets).toEqual(["general"]);
});

it("refuses to delete a locally edited retired file", async () => {
	const root = await project();
	await applyGuidelines(root, bundle(), ["general", "web"]);
	await writeFile(join(root, "docs/guidelines/shared/web/ui.md"), "Keep me\n");
	const before = await snapshot(root);
	expect(
		(await applyGuidelines(root, bundle(), ["general"])).conflicts,
	).toHaveLength(1);
	expect(await snapshot(root)).toEqual(before);
});

it("detects changed release contents under the same version", async () => {
	const root = await project();
	await applyGuidelines(root, bundle(), ["general"]);
	const next = bundle();
	(next.sets.general as NonNullable<typeof next.sets.general>).files[
		"engineering.md"
	] = "# Changed without a bump\n";
	const before = await snapshot(root);
	expect((await applyGuidelines(root, next)).conflicts[0]).toContain(
		"new guideline version",
	);
	expect(await snapshot(root)).toEqual(before);
});

it("treats CRLF checkout changes as equivalent content", async () => {
	const root = await project();
	await applyGuidelines(root, bundle(), ["general"]);
	const path = join(root, "docs/guidelines/shared/general/engineering.md");
	await writeFile(
		path,
		(await readFile(path, "utf8")).replaceAll("\n", "\r\n"),
	);
	expect((await checkGuidelines(root)).findings).toEqual([]);
	expect((await planGuidelines(root, bundle())).conflicts).toEqual([]);
});

it("resumes an interrupted write if the file already matches the requested release", async () => {
	const root = await project();
	await applyGuidelines(root, bundle(), ["general"]);
	const next = bundle("1.1.0");
	(next.sets.general as NonNullable<typeof next.sets.general>).files[
		"engineering.md"
	] = "# Changed\n";
	await writeFile(
		join(root, "docs/guidelines/shared/general/engineering.md"),
		"# Changed\n",
	);
	expect((await applyGuidelines(root, next)).conflicts).toEqual([]);
	expect((await checkGuidelines(root)).findings).toEqual([]);
});

it("requires a selection on first install and rejects unknown sets", async () => {
	const root = await project();
	await expect(planGuidelines(root, bundle())).rejects.toThrow("--set");
	await expect(planGuidelines(root, bundle(), ["unknown"])).rejects.toThrow(
		"Unknown",
	);
	expect(await readdir(root)).toEqual([]);
});

it("rejects unsafe bundles and tampered ownership paths", async () => {
	expect(() =>
		parseBundle({ ...bundle(), sets: { "../outside": bundle().sets.general } }),
	).toThrow("set");
	expect(() =>
		parseBundle({
			...bundle(),
			sets: {
				general: {
					...bundle().sets.general,
					files: { "../outside.md": "bad" },
				},
			},
		}),
	).toThrow("file");
	const root = await project();
	await applyGuidelines(root, bundle(), ["general"]);
	const path = join(root, ".appelent/guidelines.json");
	const state = JSON.parse(await readFile(path, "utf8"));
	state.files["../outside.md"] = "a".repeat(64);
	await writeFile(path, JSON.stringify(state));
	await expect(applyGuidelines(root, bundle("1.1.0"))).rejects.toThrow(
		"owned path",
	);
});

it("refuses symlinked managed directories before writing", async () => {
	const root = await project();
	const outside = await project();
	await mkdir(join(root, "docs"));
	await symlink(
		outside,
		join(root, "docs/guidelines"),
		process.platform === "win32" ? "junction" : "dir",
	);
	await expect(applyGuidelines(root, bundle(), ["general"])).rejects.toThrow(
		"symlink",
	);
	expect(await readdir(outside)).toEqual([]);
});

it("refuses malformed markers and an active lock", async () => {
	const root = await project();
	await writeFile(
		join(root, "AGENTS.md"),
		"<!-- appelent-guidelines:start -->\n",
	);
	await expect(applyGuidelines(root, bundle(), ["general"])).rejects.toThrow(
		"Malformed",
	);
	await rm(join(root, "AGENTS.md"));
	await mkdir(join(root, ".appelent"));
	await writeFile(join(root, ".appelent/guidelines.lock"), "");
	await expect(applyGuidelines(root, bundle(), ["general"])).rejects.toThrow(
		"locked",
	);
	expect(await readdir(root)).toEqual([".appelent"]);
});

it("reports missing files offline and restores them from a selected bundle", async () => {
	const root = await project();
	expect((await checkGuidelines(root)).findings).toHaveLength(1);
	await applyGuidelines(root, bundle(), ["general"]);
	await rm(join(root, "docs/guidelines/shared/general/engineering.md"));
	expect((await checkGuidelines(root)).findings[0]).toContain("missing");
	await applyGuidelines(root, bundle());
	expect((await checkGuidelines(root)).findings).toEqual([]);
});

it("routes CLI help, plan, dry-run, apply, check and usage errors with one JSON envelope", async () => {
	const root = await project();
	const sourceRoot = await project();
	const source = join(sourceRoot, "release.json");
	await writeFile(source, JSON.stringify(bundle()));
	const invoke = async (args: string[]) => {
		const stdout: string[] = [];
		const stderr: string[] = [];
		const result = await runCli(["guidelines", ...args, "--json"], {
			cwd: root,
			io: { writeOut: (t) => stdout.push(t), writeErr: (t) => stderr.push(t) },
		});
		expect(stderr).toEqual([]);
		const parsed = JSON.parse(stdout.join(""));
		expect(parsed.exitCode).toBe(result.exitCode);
		return parsed;
	};
	expect((await invoke(["--help"])).ok).toBe(true);
	expect((await invoke(["list", "--source", source])).result.sets).toHaveLength(
		3,
	);
	expect(
		(await invoke(["plan", "--source", source, "--set", "general"])).ok,
	).toBe(true);
	expect(
		(
			await invoke([
				"apply",
				"--source",
				source,
				"--set",
				"general",
				"--dry-run",
			])
		).result.applied,
	).toBe(false);
	expect(await readdir(root)).toEqual([]);
	expect(
		(await invoke(["apply", "--source", source, "--set", "general"])).result
			.applied,
	).toBe(true);
	await rm(source);
	expect((await invoke(["check"])).ok).toBe(true);
	for (const args of [
		["plan"],
		["unknown"],
		["check", "--force"],
		["check", "--source", "x"],
		["list", "--source"],
	])
		expect((await invoke(args)).exitCode).toBe(2);
});

it("reads bundle exports without a plugin checkout or app manifest", async () => {
	const root = await project();
	const path = join(root, "bundle.json");
	await writeFile(path, JSON.stringify(bundle()));
	expect(await loadBundle(path)).toEqual(bundle());
});
