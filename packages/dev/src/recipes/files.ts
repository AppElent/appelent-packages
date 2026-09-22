import { createHash, randomUUID } from "node:crypto";
import {
	access,
	lstat,
	mkdir,
	readFile,
	realpath,
	rename,
	rm,
	writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import ts from "typescript";
import { isSafeProjectPath } from "../project/manifest";

export function contentDigest(content: string): string {
	return createHash("sha256").update(content).digest("hex");
}

export async function readText(path: string): Promise<string | null> {
	try {
		return await readFile(path, "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}

export function normalizeText(content: string): string {
	return `${content.replaceAll("\r\n", "\n").trimEnd()}\n`;
}

export function safeRelativePath(path: string): boolean {
	return isSafeProjectPath(path);
}

async function nearestExisting(path: string): Promise<string> {
	let cursor = path;
	for (;;) {
		try {
			await access(cursor);
			return cursor;
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
			const parent = dirname(cursor);
			if (parent === cursor) throw error;
			cursor = parent;
		}
	}
}

export async function assertSafeRecipePath(
	root: string,
	relativePath: string,
): Promise<string> {
	if (!safeRelativePath(relativePath)) {
		throw new Error(`Unsafe recipe path: ${relativePath}`);
	}
	const canonicalRoot = await realpath(root);
	const target = resolve(canonicalRoot, relativePath);
	const existing = await nearestExisting(target);
	const canonicalExisting = await realpath(existing);
	const fromRoot = relative(canonicalRoot, canonicalExisting);
	if (
		fromRoot === ".." ||
		fromRoot.startsWith(`..${sep}`) ||
		isAbsolute(fromRoot)
	) {
		throw new Error(
			`Recipe path resolves outside the project: ${relativePath}`,
		);
	}
	try {
		const stat = await lstat(target);
		if (stat.isSymbolicLink()) {
			const canonicalTarget = await realpath(target);
			const fromCanonicalRoot = relative(canonicalRoot, canonicalTarget);
			if (
				fromCanonicalRoot === ".." ||
				fromCanonicalRoot.startsWith(`..${sep}`) ||
				isAbsolute(fromCanonicalRoot)
			) {
				throw new Error(
					`Recipe path resolves outside the project: ${relativePath}`,
				);
			}
		}
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
	}
	return target;
}

export async function atomicWrite(
	root: string,
	relativePath: string,
	content: string,
): Promise<void> {
	const target = await assertSafeRecipePath(root, relativePath);
	await mkdir(dirname(target), { recursive: true });
	const temporary = `${target}.appelent-${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, normalizeText(content), {
			encoding: "utf8",
			flag: "wx",
			mode: 0o600,
		});
		await rename(temporary, target);
	} finally {
		await rm(temporary, { force: true });
	}
}

export function parseJsonc(
	source: string,
): { value: Record<string, unknown>; hasComments: boolean } | null {
	const parsed = ts.parseConfigFileTextToJson("recipe.jsonc", source);
	const value: unknown = parsed.config;
	if (
		parsed.error ||
		typeof value !== "object" ||
		value === null ||
		Array.isArray(value)
	) {
		return null;
	}
	const scanner = ts.createScanner(
		ts.ScriptTarget.Latest,
		false,
		ts.LanguageVariant.Standard,
		source,
	);
	let token = scanner.scan();
	let hasComments = false;
	while (token !== ts.SyntaxKind.EndOfFileToken) {
		if (
			token === ts.SyntaxKind.SingleLineCommentTrivia ||
			token === ts.SyntaxKind.MultiLineCommentTrivia
		) {
			hasComments = true;
			break;
		}
		token = scanner.scan();
	}
	return { value: value as Record<string, unknown>, hasComments };
}
export function renderJson(value: unknown): string {
	const serializable: unknown = JSON.parse(JSON.stringify(value));
	const print = (item: unknown, depth: number, column: number): string => {
		const indent = "\t".repeat(depth);
		if (Array.isArray(item)) {
			if (item.length === 0) return "[]";
			if (item.every((value) => value === null || typeof value !== "object")) {
				const inline = `[${item.map((value) => JSON.stringify(value)).join(", ")}]`;
				if (column + inline.length <= 80) return inline;
			}
			return `[\n${item.map((value) => `${indent}\t${print(value, depth + 1, (depth + 1) * 2)}`).join(",\n")}\n${indent}]`;
		}
		if (item !== null && typeof item === "object") {
			const entries = Object.entries(item);
			if (entries.length === 0) return "{}";
			return `{\n${entries.map(([key, value]) => `${indent}\t${JSON.stringify(key)}: ${print(value, depth + 1, (depth + 1) * 2 + JSON.stringify(key).length + 2)}`).join(",\n")}\n${indent}}`;
		}
		return JSON.stringify(item);
	};
	return `${print(serializable, 0, 0)}\n`;
}

export function replaceManagedBlock(
	source: string,
	name: string,
	body: string,
): string {
	const start = `<!-- appelent-${name}:start -->`;
	const end = `<!-- appelent-${name}:end -->`;
	const block = `${start}\n${body.trim()}\n${end}`;
	if (source.split(start).length > 2 || source.split(end).length > 2)
		throw new Error("Duplicate managed block markers");
	const startAt = source.indexOf(start);
	const endAt = source.indexOf(end);
	if (startAt === -1 && endAt === -1) {
		return normalizeText(
			source.length === 0 ? block : `${source.trimEnd()}\n\n${block}`,
		);
	}
	if (startAt === -1 || endAt < startAt) {
		throw new Error(`Unbalanced managed block: ${name}`);
	}
	return normalizeText(
		`${source.slice(0, startAt)}${block}${source.slice(endAt + end.length)}`,
	);
}

// These edits intentionally support only ordinary top-level scalar/list keys.
// Flow collections, aliases, duplicate keys and ambiguous syntax become conflicts.
function yamlScalar(text: string): string | null {
	const input = text.trim();
	if (input.startsWith('"')) {
		const match = /^"(?:[^"\\]|\\.)*"/.exec(input);
		if (!match || !/^(?:\s*#.*)?$/.test(input.slice(match[0].length)))
			return null;
		try {
			const value: unknown = JSON.parse(match[0]);
			return typeof value === "string" ? value : null;
		} catch {
			return null;
		}
	}
	if (input.startsWith("'")) {
		const match = /^'((?:[^']|'')*)'/.exec(input);
		if (!match || !/^(?:\s*#.*)?$/.test(input.slice(match[0].length)))
			return null;
		return (match[1] ?? "").replaceAll("''", "'");
	}
	const value = input.replace(/\s+#.*$/, "").trim();
	if (
		!value ||
		/^[&*!>|[\]{}]/.test(value) ||
		/:\s/.test(value) ||
		value.includes("\t")
	)
		return null;
	return value;
}
function yamlKeyLines(
	source: string,
	key: string,
): { lines: string[]; indices: number[] } | null {
	if (!/^[A-Za-z][A-Za-z0-9]*$/.test(key)) return null;
	const lines = source.replaceAll("\r\n", "\n").split("\n");
	const indices: number[] = [];
	for (const [index, line] of lines.entries()) {
		if (!line.trim() || /^\s*#/.test(line)) continue;
		if (/^\t/.test(line) || /^\s*(?:---|\.\.\.)\s*$/.test(line)) return null;
		if (/^\s/.test(line)) continue;
		const match = /^([^:]+):(?:\s|$)/.exec(line);
		if (!match) return null;
		const name = yamlScalar(match[1] ?? "");
		if (name === key) indices.push(index);
	}
	return indices.length > 1 ? null : { lines, indices };
}
export function mergeTopLevelYamlList(
	source: string,
	key: string,
	values: readonly string[],
): string | null {
	const parsed = yamlKeyLines(source, key);
	if (!parsed) return null;
	const { lines, indices } = parsed;
	const start = indices[0];
	if (start === undefined)
		return normalizeText(
			`${source.trimEnd()}\n${key}:\n${[...new Set(values)].map((v) => `  - ${JSON.stringify(v)}`).join("\n")}`,
		);
	const keyLine = lines[start] ?? "";
	if (!/^\s*(?:#.*)?$/.test(keyLine.slice(keyLine.indexOf(":") + 1)))
		return null;
	let end = start + 1;
	const existing = new Set<string>();
	let indent = "  ";
	while (end < lines.length) {
		const line = lines[end] ?? "";
		if (!line.trim() || /^\s*#/.test(line)) {
			end++;
			continue;
		}
		if (!/^\s/.test(line)) break;
		const match = /^( +)-\s+(.*)$/.exec(line);
		if (!match) return null;
		const value = yamlScalar(match[2] ?? "");
		if (value === null) return null;
		indent = match[1] ?? indent;
		existing.add(value);
		end++;
	}
	const missing = [...new Set(values)].filter((v) => !existing.has(v));
	if (!missing.length) return normalizeText(source);
	lines.splice(
		end,
		0,
		...missing.map((v) => `${indent}- ${JSON.stringify(v)}`),
	);
	return normalizeText(lines.join("\n"));
}
export function mergeTopLevelYamlScalar(
	source: string,
	key: string,
	value: string | number | boolean,
): string | null {
	const parsed = yamlKeyLines(source, key);
	if (!parsed) return null;
	const index = parsed.indices[0];
	if (index !== undefined) {
		const line = parsed.lines[index] ?? "";
		const raw = line.slice(line.indexOf(":") + 1).trim();
		if (
			typeof value !== "string" &&
			(raw.startsWith('"') || raw.startsWith("'"))
		)
			return null;
		const existing = yamlScalar(raw);
		return existing !== null && existing === String(value)
			? normalizeText(source)
			: null;
	}
	return normalizeText(`${source.trimEnd()}\n${key}: ${JSON.stringify(value)}`);
}
