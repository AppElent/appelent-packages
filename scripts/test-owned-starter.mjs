import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
	existsSync,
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
const mobile = process.argv.includes("--mobile");
const pnpm = process.env.npm_execpath;
assert(pnpm, "Run through pnpm test:owned-starter");
const tempBase = realpathSync(tmpdir());
const temporary = mkdtempSync(path.join(tempBase, "appelent owned starter "));
function run(args, cwd) {
	console.log(`Checking ${args.slice(1, 4).join(" ")}`);
	const env = { ...process.env, CI: "true" };
	for (const key of Object.keys(env))
		if (/^(VITE_|EXPO_PUBLIC_|CONVEX_|CLERK_|CLOUDFLARE_)/u.test(key))
			delete env[key];
	const result = spawnSync(process.execPath, args, {
		cwd,
		env,
		encoding: "utf8",
		shell: false,
		windowsHide: true,
		timeout: 240000,
	});
	assert.equal(
		result.status,
		0,
		`Owned starter failed: ${args.slice(1, 3).join(" ")}\n${result.stdout}\n${result.stderr}`,
	);
	return result.stdout;
}
try {
	const binary = path.join(root, "packages/dev/dist/bin.js");
	run(
		[
			binary,
			"create",
			"sample",
			"--name",
			"starter-check",
			"--dry-run",
			"--json",
		],
		temporary,
	);
	const consumer = path.join(temporary, "sample");
	assert(!existsSync(consumer), "Dry run created a directory");
	const created = JSON.parse(
		run(
			[binary, "create", "sample", "--name", "starter-check", "--json"],
			temporary,
		),
	);
	assert(created.result.configured);
	if (mobile) run([binary, "add", "mobile.foundation", "--json"], consumer);
	const packagePath = path.join(consumer, "package.json");
	const pkg = JSON.parse(readFileSync(packagePath, "utf8"));
	for (const name of ["auth", "dev"]) {
		const tarball = path.join(temporary, `${name}.tgz`);
		run([pnpm, "pack", "--out", tarball], path.join(root, "packages", name));
		(name === "auth" ? pkg.dependencies : pkg.devDependencies)[
			`@appelent/${name}`
		] = `file:${tarball}`;
	}
	// Only substitute unpublished local artifacts. Every upstream pin remains the
	// emitted starter's pin; package JSON is formatted with the candidate helper.
	const { createRequire } = await import("node:module");
	const devRequire = createRequire(
		path.join(root, "packages/dev/package.json"),
	);
	const { buildSync } = createRequire(devRequire.resolve("tsup"))("esbuild");
	const renderer = buildSync({
		entryPoints: [path.join(root, "packages/dev/src/recipes/files.ts")],
		bundle: true,
		platform: "node",
		format: "cjs",
		write: false,
		logLevel: "silent",
	}).outputFiles[0].text;
	const module = { exports: {} };
	new Function(
		"module",
		"exports",
		"require",
		"__filename",
		"__dirname",
		renderer,
	)(module, module.exports, devRequire, packagePath, consumer);
	if (mobile) {
		const mobilePath = path.join(consumer, "apps/mobile/package.json");
		const mobilePackage = JSON.parse(readFileSync(mobilePath, "utf8"));
		mobilePackage.devDependencies["@appelent/dev"] =
			pkg.devDependencies["@appelent/dev"];
		writeFileSync(mobilePath, module.exports.renderJson(mobilePackage));
	}
	writeFileSync(packagePath, module.exports.renderJson(pkg));
	run([pnpm, "install", "--ignore-scripts", "--no-frozen-lockfile"], consumer);
	if (mobile) {
		run([pnpm, "--dir", "apps/mobile", "typecheck"], consumer);
		run([pnpm, "--dir", "packages/core", "typecheck"], consumer);
		console.log(
			"Owned mobile scaffold passed: create, recipe apply, clean workspace install, mobile/core typechecks.",
		);
	} else {
		for (const command of ["typecheck", "test", "check", "build"])
			run([pnpm, command], consumer);
		assert(existsSync(path.join(consumer, "dist/server/index.js")));
		assert(existsSync(path.join(consumer, "dist/client")));
		console.log(
			"Owned starter passed: dry run, create, clean install, typecheck, generated behavior tests, lint and production web/Worker build.",
		);
	}
} finally {
	const relative = path.relative(tempBase, temporary);
	assert(relative && !relative.startsWith("..") && !path.isAbsolute(relative));
	rmSync(temporary, { recursive: true, force: true });
}
