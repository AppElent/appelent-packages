import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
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
const pnpm = process.env.npm_execpath;
assert(pnpm, "Run through pnpm test:native-packages");
const tempBase = realpathSync(tmpdir());
const temporary = mkdtempSync(path.join(tempBase, "appelent native packed "));
function run(args, cwd) {
	const result = spawnSync(process.execPath, args, {
		cwd,
		encoding: "utf8",
		shell: false,
		windowsHide: true,
		timeout: 180000,
		env: { ...process.env, CI: "true" },
	});
	assert.equal(
		result.status,
		0,
		"Native packed-consumer check failed; local provider output is intentionally omitted",
	);
	return result.stdout;
}
try {
	const dependencies = { react: "19.2.3" };
	for (const name of ["auth", "i18n"]) {
		const tarball = path.join(temporary, `${name}.tgz`);
		run([pnpm, "pack", "--out", tarball], path.join(root, "packages", name));
		dependencies[`@appelent/${name}`] = `file:${tarball}`;
	}
	const consumer = path.join(temporary, "native consumer");
	mkdirSync(consumer);
	writeFileSync(
		path.join(consumer, "package.json"),
		JSON.stringify({
			name: "native-packed-consumer",
			private: true,
			type: "module",
			dependencies,
		}),
	);
	run([pnpm, "install", "--ignore-scripts", "--no-frozen-lockfile"], consumer);
	const result = run(
		[
			"--input-type=module",
			"-e",
			'const auth=await import("@appelent/auth/native"); const locale=await import("@appelent/i18n/native"); console.log(JSON.stringify({auth:Object.keys(auth),locale:Object.keys(locale)}));',
		],
		consumer,
	);
	const imports = JSON.parse(result);
	assert(imports.auth.includes("resolveNativeAuthPhase"));
	assert(imports.locale.includes("createNativeI18n"));
	const lock = readFileSync(path.join(consumer, "pnpm-lock.yaml"), "utf8");
	for (const forbidden of [
		"react-dom@",
		"@clerk/clerk-react@",
		"@tanstack/react-start@",
		"expo@",
	])
		assert(
			!lock.includes(forbidden),
			`Native-only installation unexpectedly installed ${forbidden}`,
		);
	console.log(
		"Native packed consumers passed: React-only peer installation and both native exports.",
	);
} finally {
	const relative = path.relative(tempBase, temporary);
	assert(relative && !relative.startsWith("..") && !path.isAbsolute(relative));
	rmSync(temporary, { recursive: true, force: true });
}
