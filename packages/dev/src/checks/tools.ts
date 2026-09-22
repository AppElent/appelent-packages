import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import type { DoctorCheck } from "./types";

export type ToolProbeResult = {
	found: boolean;
	version?: string;
};

export type ToolProbe = (
	command: string,
	args: string[],
	options?: { cwd?: string },
) => Promise<ToolProbeResult>;

function firstVersion(value: string): string | undefined {
	return value.match(/\bv?(\d+\.\d+(?:\.\d+)?)/u)?.[1];
}

export const probeTool: ToolProbe = async (command, args, options) =>
	new Promise((resolve) => {
		let settled = false;
		const finish = (result: ToolProbeResult) => {
			if (settled) return;
			settled = true;
			resolve(result);
		};
		const child = spawn(command, args, {
			cwd: options?.cwd,
			shell: false,
			windowsHide: true,
			stdio: ["ignore", "pipe", "pipe"],
		});
		let stdout = "";
		child.stdout?.on("data", (chunk: Buffer) => {
			if (stdout.length < 256) {
				stdout += chunk.toString("utf8", 0, 256 - stdout.length);
			}
		});
		child.stderr?.resume();
		const timer = setTimeout(() => {
			child.kill();
			finish({ found: false });
		}, 5_000);
		child.on("error", () => {
			clearTimeout(timer);
			finish({ found: false });
		});
		child.on("close", (code) => {
			clearTimeout(timer);
			finish({ found: code === 0, version: firstVersion(stdout) });
		});
	});

type Requirement = {
	id: string;
	command: string;
	args: string[];
	minimumMajor?: number;
	minimumMinor?: number;
	installedVersion?: string;
};

function meetsMinimum(
	version: string | undefined,
	requirement: Requirement,
): boolean | null {
	if (!version || requirement.minimumMajor === undefined) return null;
	const [major, minor = 0] = version.split(".").map(Number);
	return (
		major > requirement.minimumMajor ||
		(major === requirement.minimumMajor &&
			minor >= (requirement.minimumMinor ?? 0))
	);
}

function searchDirectories(): string[] {
	return [
		...(process.env.PATH ?? "").split(delimiter),
		dirname(process.execPath),
	].filter(Boolean);
}

function npmCliRequirement(
	id: string,
	commandName: string,
	packageName: string,
	binName = commandName,
): Requirement {
	if (process.platform !== "win32") {
		return { id, command: commandName, args: ["--version"] };
	}
	for (const directory of searchDirectories()) {
		const executable = join(directory, `${commandName}.exe`);
		if (existsSync(executable)) {
			return { id, command: executable, args: ["--version"] };
		}
		const packageRoot = join(
			directory,
			"node_modules",
			...packageName.split("/"),
		);
		try {
			const value = JSON.parse(
				readFileSync(join(packageRoot, "package.json"), "utf8"),
			) as {
				bin?: string | Record<string, string>;
				version?: string;
			};
			const bin =
				typeof value.bin === "string" ? value.bin : value.bin?.[binName];
			if (typeof bin === "string") {
				const launcher = join(packageRoot, bin);
				if (existsSync(launcher)) {
					return {
						id,
						command: process.execPath,
						args: [launcher, "--version"],
						installedVersion:
							typeof value.version === "string" ? value.version : undefined,
					};
				}
			}
		} catch {
			// Continue without exposing package-manager diagnostics.
		}
	}
	return { id, command: `${commandName}.exe`, args: ["--version"] };
}

function pnpmRequirement(): Requirement {
	const npmExecPath = process.env.npm_execpath;
	if (npmExecPath?.toLowerCase().includes("pnpm") && existsSync(npmExecPath)) {
		return {
			id: "pnpm",
			command: process.execPath,
			args: [npmExecPath, "--version"],
			minimumMajor: 11,
		};
	}
	if (process.platform === "win32") {
		for (const directory of searchDirectories()) {
			const executable = join(directory, "pnpm.exe");
			if (existsSync(executable)) {
				return {
					id: "pnpm",
					command: executable,
					args: ["--version"],
					minimumMajor: 11,
				};
			}
			for (const relativePath of [
				["node_modules", "pnpm", "bin", "pnpm.cjs"],
				["node_modules", "pnpm", "bin", "pnpm.mjs"],
				["node_modules", "corepack", "dist", "pnpm.js"],
			]) {
				const launcher = join(directory, ...relativePath);
				if (existsSync(launcher)) {
					return {
						id: "pnpm",
						command: process.execPath,
						args: [launcher, "--version"],
						minimumMajor: 11,
					};
				}
			}
		}
		return {
			id: "pnpm",
			command: "pnpm.exe",
			args: ["--version"],
			minimumMajor: 11,
		};
	}
	return {
		id: "pnpm",
		command: "pnpm",
		args: ["--version"],
		minimumMajor: 11,
	};
}

export async function checkTools(
	providerIds: string[],
	runProbe: ToolProbe,
	options: { cwd?: string; locallyInstalled?: ReadonlySet<string> } = {},
): Promise<DoctorCheck[]> {
	const requirements: Requirement[] = [
		{
			id: "node",
			command: process.execPath,
			args: ["--version"],
			minimumMajor: 22,
			minimumMinor: 15,
		},
		pnpmRequirement(),
	];
	const providers: Record<string, Requirement> = {
		convex: npmCliRequirement("convex", "convex", "convex"),
		cloudflare: npmCliRequirement("wrangler", "wrangler", "wrangler"),
		infisical: npmCliRequirement("infisical", "infisical", "@infisical/cli"),
		expo: npmCliRequirement("eas", "eas", "eas-cli"),
	};
	for (const id of providerIds) {
		const requirement = providers[id];
		if (
			requirement &&
			!requirements.some((item) => item.id === requirement.id)
		) {
			requirements.push(requirement);
		}
	}

	return Promise.all(
		requirements.map(async (requirement): Promise<DoctorCheck> => {
			if (runProbe === probeTool && requirement.installedVersion) {
				return {
					id: `tool.${requirement.id}`,
					status: "pass",
					summary: `${requirement.id} ${requirement.installedVersion} is installed globally`,
				};
			}
			if (options.locallyInstalled?.has(requirement.id)) {
				return {
					id: `tool.${requirement.id}`,
					status: "pass",
					summary: `${requirement.id} is installed in the project`,
				};
			}
			const result = await runProbe(requirement.command, requirement.args, {
				cwd: options.cwd,
			});
			if (!result.found) {
				return {
					id: `tool.${requirement.id}`,
					status: "fail",
					summary: `${requirement.id} is required but was not found`,
				};
			}
			const minimum = meetsMinimum(result.version, requirement);
			if (minimum === false) {
				return {
					id: `tool.${requirement.id}`,
					status: "fail",
					summary: `${requirement.id} does not meet the supported version range`,
				};
			}
			return {
				id: `tool.${requirement.id}`,
				status: minimum === null && requirement.minimumMajor ? "warn" : "pass",
				summary: result.version
					? `${requirement.id} ${result.version} is available`
					: `${requirement.id} is available; its version could not be determined`,
			};
		}),
	);
}
