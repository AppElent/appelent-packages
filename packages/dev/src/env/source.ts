import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSafeProjectPath } from "./files";
import type { EnvironmentManifest, ProcessRunner, SourceValues } from "./types";

export class EnvironmentSourceError extends Error {
	constructor(
		message: string,
		readonly kind: "missing" | "denied" | "invalid" | "unavailable",
	) {
		super(message);
		this.name = "EnvironmentSourceError";
	}
}

function safeRecord(): Record<string, string> {
	return Object.create(null) as Record<string, string>;
}

function addValue(
	result: Record<string, string>,
	key: unknown,
	value: unknown,
): void {
	if (
		typeof key !== "string" ||
		key.length === 0 ||
		typeof value !== "string"
	) {
		throw new EnvironmentSourceError(
			"Infisical export returned a malformed key or value",
			"invalid",
		);
	}
	if (Object.hasOwn(result, key)) {
		throw new EnvironmentSourceError(
			"Infisical export returned a duplicate key",
			"invalid",
		);
	}
	Object.defineProperty(result, key, {
		value,
		enumerable: true,
		writable: true,
		configurable: true,
	});
}

export function normalizeInfisicalExport(
	parsed: unknown,
): Record<string, string> {
	const result = safeRecord();
	if (Array.isArray(parsed)) {
		for (const item of parsed) {
			if (!item || typeof item !== "object") {
				throw new EnvironmentSourceError(
					"Infisical export returned an unsupported JSON shape",
					"invalid",
				);
			}
			const row = item as Record<string, unknown>;
			addValue(result, row.secretKey ?? row.key, row.secretValue ?? row.value);
		}
		return result;
	}
	if (parsed && typeof parsed === "object") {
		for (const [key, raw] of Object.entries(parsed)) {
			const value =
				raw && typeof raw === "object" && Object.hasOwn(raw, "value")
					? (raw as { value: unknown }).value
					: raw;
			addValue(result, key, value);
		}
		return result;
	}
	throw new EnvironmentSourceError(
		"Infisical export returned an unsupported JSON shape",
		"invalid",
	);
}

export function mergeSourceFolders(
	folders: readonly {
		path: string;
		values: Readonly<Record<string, string>>;
	}[],
): SourceValues {
	const values = safeRecord();
	const byFolder: Record<
		string,
		Readonly<Record<string, string>>
	> = Object.create(null);
	const owner = new Map<string, string>();
	const overrides: { name: string; from: string; to: string }[] = [];
	for (const folder of folders) {
		byFolder[folder.path] = { ...folder.values };
		for (const [name, value] of Object.entries(folder.values)) {
			const previous = owner.get(name);
			if (previous !== undefined)
				overrides.push({ name, from: previous, to: folder.path });
			values[name] = value;
			owner.set(name, folder.path);
		}
	}
	return { values, folders: byFolder, overrides };
}

/** Backwards-compatible two-folder helper used by Gather's legacy tests. */
export function mergeInfisicalFolders(
	rootValues: Readonly<Record<string, string>>,
	appValues: Readonly<Record<string, string>>,
): { values: Record<string, string>; overrides: string[] } {
	const merged = mergeSourceFolders([
		{ path: "/", values: rootValues },
		{ path: "/app", values: appValues },
	]);
	return {
		values: { ...merged.values },
		overrides: merged.overrides.map((item) => item.name).sort(),
	};
}

export async function readInfisicalConfig(
	root: string,
): Promise<Record<string, unknown>> {
	let text: string;
	try {
		await assertSafeProjectPath(root, ".infisical.json");
		text = await readFile(join(root, ".infisical.json"), "utf8");
	} catch (error) {
		const code = (error as NodeJS.ErrnoException).code;
		if (code === "ENOENT") {
			throw new EnvironmentSourceError("Missing .infisical.json", "missing");
		}
		if (code === "EACCES" || code === "EPERM") {
			throw new EnvironmentSourceError("Cannot read .infisical.json", "denied");
		}
		throw new EnvironmentSourceError(
			"Cannot read .infisical.json",
			"unavailable",
		);
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(text);
	} catch {
		throw new EnvironmentSourceError("Invalid .infisical.json", "invalid");
	}
	if (!parsed || typeof parsed !== "object") {
		throw new EnvironmentSourceError("Invalid .infisical.json", "invalid");
	}
	const config = parsed as Record<string, unknown>;
	const projectId = config.projectId ?? config.workspaceId;
	if (typeof projectId !== "string" || projectId.trim().length === 0) {
		throw new EnvironmentSourceError(
			"Invalid .infisical.json: expected workspaceId or projectId",
			"invalid",
		);
	}
	return config;
}

export async function loadInfisicalSource(request: {
	root: string;
	environment: string;
	manifest: EnvironmentManifest;
	runProcess: ProcessRunner;
}): Promise<SourceValues> {
	const config = await readInfisicalConfig(request.root);
	const slug =
		request.manifest.ENV_CONFIG.source.environments[request.environment];
	if (!slug) {
		throw new EnvironmentSourceError(
			"The manifest has no source environment mapping for the selected environment",
			"invalid",
		);
	}
	const projectId = String(config.projectId ?? config.workspaceId);
	const folders: { path: string; values: Record<string, string> }[] = [];
	for (const path of request.manifest.ENV_CONFIG.source.paths) {
		const result = await request.runProcess({
			tool: "infisical",
			args: [
				"export",
				"--format=json",
				`--env=${slug}`,
				`--path=${path}`,
				`--projectId=${projectId}`,
				"--silent",
			],
			cwd: request.root,
		});
		if (result.status !== "ok") {
			throw new EnvironmentSourceError(
				`Infisical source ${path} is ${result.status}`,
				result.status === "missing"
					? "missing"
					: result.status === "denied"
						? "denied"
						: "unavailable",
			);
		}
		let parsed: unknown;
		try {
			parsed = JSON.parse(result.stdout);
		} catch {
			throw new EnvironmentSourceError(
				`Infisical source ${path} returned invalid JSON`,
				"invalid",
			);
		}
		folders.push({ path, values: normalizeInfisicalExport(parsed) });
	}
	return mergeSourceFolders(folders);
}
