import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSafeProjectPath, atomicWrite, parseEnvText } from "../env/files";

const ASSIGNMENT = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/u;

export async function readProjectText(
	root: string,
	path: string,
): Promise<string> {
	await assertSafeProjectPath(root, path);
	try {
		return await readFile(join(root, path), "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return "";
		throw error;
	}
}

export function removeEnvNames(
	text: string,
	names: ReadonlySet<string>,
): string {
	return text
		.split(/(?<=\n)/u)
		.filter((line) => {
			const match = ASSIGNMENT.exec(line);
			return !match || !names.has(match[1] ?? "");
		})
		.join("");
}

function quote(value: string): string {
	if (/^[A-Za-z0-9_./:@%+,-]+$/u.test(value)) return value;
	if (!value.includes("'")) return `'${value}'`;
	throw new Error(
		"Workspace output cannot be represented safely in dotenv syntax",
	);
}

export function setEnvName(text: string, name: string, value: string): string {
	if (!/^[A-Za-z_][A-Za-z0-9_]*$/u.test(name))
		throw new Error("Invalid workspace output name");
	const newline = text.includes("\r\n") ? "\r\n" : "\n";
	const filtered = removeEnvNames(text, new Set([name]));
	const separator =
		filtered.length > 0 && !filtered.endsWith("\n") ? newline : "";
	return `${filtered}${separator}${name}=${quote(value)}${newline}`;
}

export async function writeProjectText(
	root: string,
	path: string,
	text: string,
): Promise<void> {
	await atomicWrite(root, path, text);
}

export function readEnvValues(text: string): Record<string, string> {
	return text
		? parseEnvText(text)
		: (Object.create(null) as Record<string, string>);
}
export function digestText(text: string): string {
	return createHash("sha256").update(text).digest("hex");
}
