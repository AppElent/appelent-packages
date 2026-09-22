import { access, readdir, stat } from "node:fs/promises";
import { dirname, join, parse, resolve } from "node:path";
import { MANIFEST_FILE } from "./manifest";

export async function pathExists(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}

export async function findProjectRoot(start: string): Promise<string | null> {
	let current = resolve(start);
	try {
		if (!(await stat(current)).isDirectory()) current = dirname(current);
	} catch {
		return null;
	}
	const root = parse(current).root;
	for (;;) {
		if (await pathExists(join(current, MANIFEST_FILE))) return current;
		if (current === root) return null;
		current = dirname(current);
	}
}

async function childPackagePaths(
	root: string,
	directory: string,
): Promise<string[]> {
	const parent = join(root, directory);
	if (!(await pathExists(parent))) return [];
	const entries = await readdir(parent, { withFileTypes: true });
	const paths: string[] = [];
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const path = join(parent, entry.name);
		if (await pathExists(join(path, "package.json"))) paths.push(path);
	}
	return paths;
}

export async function detectPackageTargets(root: string): Promise<string[]> {
	const paths: string[] = [];
	if (await pathExists(join(root, "package.json"))) paths.push(root);
	paths.push(...(await childPackagePaths(root, "apps")));
	paths.push(...(await childPackagePaths(root, "packages")));
	return paths.sort((a, b) => a.localeCompare(b));
}
