import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = path.join(root, "packages", "dev");
const packageJson = JSON.parse(
	readFileSync(path.join(packageRoot, "package.json"), "utf8"),
);
const pnpmCli = process.env.npm_execpath;
assert(pnpmCli, "Run this check through pnpm test:dev-package.");

function run(command, args, cwd, accepted = [0]) {
	const environment = { ...process.env, CI: "true" };
	// Match a standalone host invocation, outside a package-manager script.
	if (args[1] === "doctor") delete environment.npm_execpath;
	const result = spawnSync(command, args, {
		cwd,
		encoding: "utf8",
		shell: false,
		windowsHide: true,
		timeout: 180_000,
		env: environment,
	});
	assert(
		accepted.includes(result.status),
		`Packed-package check failed: ${path.basename(command)} ${args[0]} (exit ${result.status}). Provider output is omitted to avoid exposing local configuration.`,
	);
	return result.stdout;
}

const tempBase = realpathSync(tmpdir());
const temporary = mkdtempSync(path.join(tempBase, "appelent dev packed "));
try {
	const tarball = path.join(temporary, "appelent-dev.tgz");
	run(process.execPath, [pnpmCli, "pack", "--out", tarball], packageRoot);
	const consumer = path.join(temporary, "standalone tool");
	const project = path.join(temporary, "bare project");
	mkdirSync(consumer);
	mkdirSync(project);
	writeFileSync(
		path.join(consumer, "package.json"),
		JSON.stringify({
			name: "packed-dev-consumer",
			private: true,
			dependencies: { "@appelent/dev": `file:${tarball}` },
		}),
	);
	run(
		process.execPath,
		[pnpmCli, "install", "--ignore-scripts", "--no-frozen-lockfile"],
		consumer,
	);
	const installed = path.join(consumer, "node_modules", "@appelent", "dev");
	const installedManifest = JSON.parse(
		readFileSync(path.join(installed, "package.json"), "utf8"),
	);
	const binary = path.resolve(installed, installedManifest.bin.appelent);
	assert(existsSync(binary), "Packed executable is missing.");
	assert(existsSync(path.join(installed, "appelent.schema.json")));
	assert(existsSync(path.join(installed, "docs", "contracts.md")));
	assert.equal(installedManifest.version, packageJson.version);
	const version = run(
		process.execPath,
		[pnpmCli, "exec", "appelent", "--version"],
		consumer,
	);
	assert(version.includes(packageJson.version));
	writeFileSync(
		path.join(project, "package.json"),
		JSON.stringify({ name: "bare-project", private: true }),
	);
	writeFileSync(
		path.join(project, "appelent.json"),
		JSON.stringify({ features: {} }),
	);
	const before = readFileSync(path.join(project, "appelent.json"), "utf8");
	const report = JSON.parse(
		run(process.execPath, [binary, "doctor", project, "--json"], project, [0]),
	);
	assert.equal(report.command, "doctor");
	assert.equal(report.schemaVersion, 1);
	assert.equal(report.ok, true);
	assert.equal(report.result.summary.fail, 0);
	assert(
		report.result.checks.some(
			(check) => check.id === "project.manifest" && check.status === "pass",
		),
	);
	assert.equal(
		readFileSync(path.join(project, "appelent.json"), "utf8"),
		before,
	);
	assert(!existsSync(path.join(project, "node_modules")));
	assert(existsSync(path.join(installed, "dist", "env", "index.js")));
	writeFileSync(
		path.join(project, "env.manifest.ts"),
		[
			'export const ENV_CONFIG = {appName:"fixture",source:{environments:{local:"dev"},paths:["/","/fixture"]}} as const;',
			'export const ENVIRONMENTS = ["local"] as const;',
			'export const CONSUMERS = ["vite-build"] as const;',
			'export const ENTRIES = [{key:"publicUrl",infisicalKey:"public-url",description:"Example public URL",secret:false,lands:{"vite-build":{name:"VITE_EXAMPLE",environments:["local"]}}}] as const;',
			'export function placementsFor(environment: string) { return ENTRIES.map(entry => ({entry,environment,consumer:"vite-build",name:"VITE_EXAMPLE",destination:{kind:"file",path:".env.local"},suppliedBy:null})); }',
		].join("\n"),
	);
	const generatedDryRun = JSON.parse(
		run(
			process.execPath,
			[binary, "env", "generate", "--json", "--dry-run"],
			project,
		),
	);
	assert.equal(generatedDryRun.ok, true);
	assert(!existsSync(path.join(project, ".env.example")));
	const generated = JSON.parse(
		run(process.execPath, [binary, "env", "generate", "--json"], project),
	);
	assert.equal(generated.ok, true);
	assert(existsSync(path.join(project, ".env.example")));
	const checked = JSON.parse(
		run(process.execPath, [binary, "env", "check", "--json"], project),
	);
	assert.equal(checked.ok, true);
	assert(!existsSync(path.join(project, ".env.local")));
	assert(!existsSync(path.join(project, "node_modules")));
	for (const entry of ["workspace", "hosts", "recipes"]) {
		assert(
			existsSync(path.join(installed, "dist", entry, "index.js")),
			`Missing packed ${entry} export`,
		);
	}
	const capabilities = JSON.parse(
		run(process.execPath, [binary, "capabilities", "--json"], project),
	);
	assert.equal(capabilities.ok, true);
	assert(JSON.stringify(capabilities.result).includes("mobile.foundation"));
	const inventory = JSON.parse(
		run(process.execPath, [binary, "scan", "--json"], project),
	);
	assert.equal(inventory.ok, true);
	assert.equal(inventory.result.targets.length, 1);
	for (const command of [
		"workspace",
		"host",
		"create",
		"adopt",
		"add",
		"upgrade",
	]) {
		const help = JSON.parse(
			run(process.execPath, [binary, command, "--help", "--json"], project),
		);
		assert.equal(help.ok, true, `${command} help failed`);
	}
	const planned = JSON.parse(
		run(
			process.execPath,
			[binary, "recipe", "plan", "baseline.mobile-viewport", "--json"],
			project,
			[0, 1],
		),
	);
	assert.equal(planned.command, "recipe");
	assert(
		!existsSync(path.join(project, "src")),
		"Recipe plan wrote source files",
	);

	const guidelineBundle = path.join(temporary, "guideline release.json");
	const guidelineSource = process.env.APPELENT_GUIDELINES_BUNDLE;
	writeFileSync(
		guidelineBundle,
		guidelineSource
			? readFileSync(guidelineSource, "utf8")
			: JSON.stringify({
					schemaVersion: 1,
					name: "appelent-guidelines",
					version: "1.0.0",
					sets: {
						general: {
							description: "Shared rules",
							when: "For code changes, read engineering.md.",
							files: { "engineering.md": "# Engineering\n" },
						},
					},
				}),
	);
	const guidelineArgs = [
		binary,
		"guidelines",
		"apply",
		"--source",
		guidelineBundle,
		"--set",
		"general",
		"--json",
	];
	const guidelinePreview = JSON.parse(
		run(process.execPath, [...guidelineArgs, "--dry-run"], project),
	);
	assert.equal(guidelinePreview.result.applied, false);
	assert(!existsSync(path.join(project, "AGENTS.md")));
	const guidelineApplied = JSON.parse(
		run(process.execPath, guidelineArgs, project),
	);
	assert.equal(guidelineApplied.result.applied, true);
	assert(existsSync(path.join(project, "docs", "guidelines", "app.md")));
	assert(
		readFileSync(path.join(project, "AGENTS.md"), "utf8").includes(
			"docs/guidelines/shared/README.md",
		),
	);
	const guidelineRepeated = JSON.parse(
		run(process.execPath, guidelineArgs, project),
	);
	assert(
		guidelineRepeated.result.changes.every(
			(change) => change.action === "unchanged",
		),
	);
	const guidelineVersion = JSON.parse(
		readFileSync(guidelineBundle, "utf8"),
	).version;
	rmSync(guidelineBundle);
	const guidelineChecked = JSON.parse(
		run(process.execPath, [binary, "guidelines", "check", "--json"], project),
	);
	assert.equal(guidelineChecked.ok, true);
	assert.equal(guidelineChecked.result.version, guidelineVersion);

	console.log(
		"Packed CLI: clean installation, executable/exports, typed manifest, credential-free env checks, scanner, capabilities, command help, read-only recipe planning, and offline guideline deployment passed.",
	);
} finally {
	// Only remove the exact temporary directory created above, beneath the
	// resolved OS temp directory. Resolve again before recursive removal.
	const resolved = realpathSync(temporary);
	assert.equal(path.dirname(resolved), tempBase);
	assert(path.basename(resolved).startsWith("appelent dev packed "));
	rmSync(resolved, { recursive: true, force: true });
}
