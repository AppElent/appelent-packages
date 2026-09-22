import { createHash } from "node:crypto";

export type GuidelineSet = {
	description: string;
	when: string;
	files: Record<string, string>;
};
export type GuidelineBundle = {
	schemaVersion: 1;
	name: "appelent-guidelines";
	version: string;
	sets: Record<string, GuidelineSet>;
};

export const SET_ID = /^[a-z][a-z0-9-]*$/;
export const FILE_NAME = /^[a-z][a-z0-9-]*\.md$/;
export const VERSION_PATTERN = /^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/;
export const HASH_PATTERN = /^[a-f0-9]{64}$/;
export const MAX_BUNDLE_BYTES = 2_000_000;

export function digest(text: string): string {
	return createHash("sha256").update(text).digest("hex");
}
export function canonicalText(text: string): string {
	return `${text.replaceAll("\r\n", "\n").trimEnd()}\n`;
}
export function record(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === "object" && !Array.isArray(value);
}
function sentence(value: unknown): value is string {
	return (
		typeof value === "string" &&
		value.length > 0 &&
		value.length <= 500 &&
		[...value].every(
			(char) => char.charCodeAt(0) >= 32 && char.charCodeAt(0) !== 127,
		)
	);
}

// Canonical ordering and LF endings make the same release portable across checkouts.
export function parseBundle(value: unknown): GuidelineBundle {
	if (
		!record(value) ||
		value.schemaVersion !== 1 ||
		value.name !== "appelent-guidelines" ||
		typeof value.version !== "string" ||
		!VERSION_PATTERN.test(value.version) ||
		!record(value.sets)
	) {
		throw new Error("Invalid guideline bundle header");
	}
	const sets: Record<string, GuidelineSet> = {};
	const names = Object.keys(value.sets).sort();
	if (names.length === 0 || names.length > 30)
		throw new Error("Bundle must contain 1–30 guideline sets");
	for (const name of names) {
		const set = value.sets[name];
		if (
			!SET_ID.test(name) ||
			!record(set) ||
			!sentence(set.description) ||
			!sentence(set.when) ||
			!record(set.files)
		)
			throw new Error(`Invalid guideline set: ${name}`);
		const files: Record<string, string> = {};
		const paths = Object.keys(set.files).sort();
		if (paths.length === 0 || paths.length > 100)
			throw new Error(`Invalid file count in set: ${name}`);
		for (const path of paths) {
			const content = set.files[path];
			if (
				!FILE_NAME.test(path) ||
				typeof content !== "string" ||
				!content.trim() ||
				content.includes("\0")
			)
				throw new Error(`Invalid guideline file: ${name}/${path}`);
			files[path] = canonicalText(content);
		}
		sets[name] = { description: set.description, when: set.when, files };
	}
	const bundle: GuidelineBundle = {
		schemaVersion: 1,
		name: "appelent-guidelines",
		version: value.version,
		sets,
	};
	if (Buffer.byteLength(JSON.stringify(bundle)) > MAX_BUNDLE_BYTES)
		throw new Error("Guideline bundle exceeds 2 MB");
	return bundle;
}
