import { join, resolve } from "node:path";
import { type DoctorDependencies, runDoctor } from "../checks/doctor";
import { scanProject } from "../checks/scan";
import type { DoctorReport } from "../checks/types";
import { runEnvCli } from "../env/index";
import { runGuidelinesCli } from "../guidelines/cli";
import { runHostCli } from "../hosts/index";
import { findProjectRoot, pathExists } from "../project/discovery";
import {
	loadManifest,
	MANIFEST_FILE,
	resolveProjectPath,
} from "../project/manifest";
import { runRecipeCli } from "../recipes/index";
import { runWorkspaceCli } from "../workspace/index";

export const VERSION = "0.3.0";
export const OUTPUT_SCHEMA_VERSION = 1;

export const EXIT = {
	ok: 0,
	findings: 1,
	usage: 2,
	notImplemented: 3,
} as const;

export type CliIo = {
	writeOut(value: string): void;
	writeErr(value: string): void;
};

export type RunOptions = DoctorDependencies & {
	cwd?: string;
	io?: CliIo;
};

export type CliEnvelope = {
	schemaVersion: 1;
	command: string;
	ok: boolean;
	exitCode: number;
	projectRoot: string | null;
	result: unknown;
};

type Parsed = {
	positionals: string[];
	json: boolean;
	dryRun: boolean;
	help: boolean;
	version: boolean;
	invalidFlags: string[];
};

function parse(args: string[]): Parsed {
	const parsed: Parsed = {
		positionals: [],
		json: false,
		dryRun: false,
		help: false,
		version: false,
		invalidFlags: [],
	};
	for (const arg of args) {
		switch (arg) {
			case "--json":
				parsed.json = true;
				break;
			case "--dry-run":
				parsed.dryRun = true;
				break;
			case "--help":
			case "-h":
				parsed.help = true;
				break;
			case "--version":
			case "-v":
				parsed.version = true;
				break;
			default:
				if (arg.startsWith("-")) parsed.invalidFlags.push(arg);
				else parsed.positionals.push(arg);
		}
	}
	return parsed;
}

function help(): string {
	return [
		"Appelent developer CLI",
		"",
		"Usage:",
		"  appelent doctor [path] [--json] [--dry-run]",
		"  appelent env check|plan|apply|generate [environment] [options]",
		"  appelent scan [path] [--json]",
		"  appelent capabilities [--json]",
		"  appelent recipe list|plan|apply|verify <id> [options]",
		"  appelent create|adopt|add|upgrade [options]",
		"  appelent workspace prepare|clean|gc [options]",
		"  appelent host plan|apply [options]",
		"  appelent guidelines list|plan|apply|check [options]",
		"  appelent --help [--json]",
		"  appelent --version [--json]",
		"",
		"The doctor command is read-only. It never authenticates, fetches secrets,",
		"imports project TypeScript, or runs package scripts.",
		"",
	].join("\n");
}

function envelope(
	command: string,
	exitCode: number,
	projectRoot: string | null,
	result: unknown,
): CliEnvelope {
	return {
		schemaVersion: OUTPUT_SCHEMA_VERSION,
		command,
		ok: exitCode === EXIT.ok,
		exitCode,
		projectRoot,
		result,
	};
}

function writeJson(io: CliIo, value: CliEnvelope): void {
	io.writeOut(`${JSON.stringify(value, null, 2)}\n`);
}

function renderDoctor(report: DoctorReport, dryRun: boolean): string {
	const lines = [
		`Appelent doctor${dryRun ? " (dry run)" : ""}`,
		report.projectRoot
			? `Project: ${report.projectRoot}`
			: "Project: not found",
		"",
	];
	for (const check of report.checks) {
		lines.push(`[${check.status.toUpperCase()}] ${check.summary}`);
		for (const detail of check.details ?? []) lines.push(`  ${detail}`);
	}
	if (report.migration.length > 0) {
		lines.push("", "Read-only migration plan:");
		for (const operation of report.migration) {
			lines.push(`  - ${operation.description}`);
		}
	}
	lines.push(
		"",
		`Summary: ${report.summary.pass} pass, ${report.summary.warn} warning, ${report.summary.fail} fail, ${report.summary.info} info`,
	);
	return `${lines.join("\n")}\n`;
}

export async function runCli(
	args: string[],
	options: RunOptions = {},
): Promise<{ exitCode: number }> {
	const io: CliIo = options.io ?? {
		writeOut: (value) => process.stdout.write(value),
		writeErr: (value) => process.stderr.write(value),
	};
	const commandIndex = args.findIndex((argument) => !argument.startsWith("-"));
	const routed = args[commandIndex];
	if (
		[
			"workspace",
			"gc",
			"host",
			"recipe",
			"capabilities",
			"create",
			"adopt",
			"add",
			"upgrade",
			"guidelines",
		].includes(routed ?? "")
	) {
		const routedArgs = [
			...args.slice(0, commandIndex),
			...args.slice(commandIndex + 1),
		];
		try {
			const cwd = resolve(options.cwd ?? process.cwd());
			const root =
				routed === "create" ? cwd : ((await findProjectRoot(cwd)) ?? cwd);
			if (routed === "workspace" || routed === "gc")
				return await runWorkspaceCli(
					routed === "gc" ? ["gc", ...routedArgs] : routedArgs,
					{ root, io },
				);
			if (routed === "guidelines")
				return await runGuidelinesCli(routedArgs, { root, cwd, io });
			if (routed === "host") return await runHostCli(routedArgs, { root, io });
			return await runRecipeCli(
				routed as
					| "recipe"
					| "capabilities"
					| "create"
					| "adopt"
					| "add"
					| "upgrade",
				routedArgs,
				{ root, io },
			);
		} catch {
			const result = {
				error: "configuration",
				message:
					"Command could not complete; inspect configuration and prerequisites",
			};
			if (args.includes("--json"))
				writeJson(io, envelope(routed, EXIT.findings, null, result));
			else io.writeErr(`${result.message}.\n`);
			return { exitCode: EXIT.findings };
		}
	}
	if (args[commandIndex] === "env") {
		const envArgs = [
			...args.slice(0, commandIndex),
			...args.slice(commandIndex + 1),
		];
		try {
			const cwd = resolve(options.cwd ?? process.cwd());
			const root = (await findProjectRoot(cwd)) ?? cwd;
			let manifestPath: string | undefined;
			if (await pathExists(join(root, MANIFEST_FILE))) {
				const { manifest } = await loadManifest(join(root, MANIFEST_FILE));
				if (manifest.envManifest !== undefined) {
					manifestPath =
						resolveProjectPath(root, manifest.envManifest) ?? undefined;
					if (!manifestPath) throw new Error("Invalid manifest path");
				}
			}
			return await runEnvCli(envArgs, { root, manifestPath, io });
		} catch {
			const result = {
				error: "configuration",
				message: "Environment command could not inspect project configuration",
			};
			if (args.includes("--json"))
				writeJson(io, envelope("env", EXIT.findings, null, result));
			else io.writeErr(`${result.message}.\n`);
			return { exitCode: EXIT.findings };
		}
	}
	const parsed = parse(args);
	const command =
		parsed.positionals[0] ?? (parsed.version ? "version" : "help");

	if (parsed.invalidFlags.length > 0) {
		const result = {
			error: "usage",
			message: "An unsupported option was provided",
		};
		if (parsed.json) writeJson(io, envelope(command, EXIT.usage, null, result));
		else io.writeErr(`${result.message}. Run \`appelent --help\`.\n`);
		return { exitCode: EXIT.usage };
	}

	if (parsed.version && parsed.positionals.length === 0) {
		const result = { version: VERSION };
		if (parsed.json) writeJson(io, envelope("version", EXIT.ok, null, result));
		else io.writeOut(`appelent ${VERSION}\n`);
		return { exitCode: EXIT.ok };
	}

	if (parsed.help || parsed.positionals.length === 0) {
		const result = { version: VERSION, usage: help().split("\n") };
		if (parsed.json) writeJson(io, envelope("help", EXIT.ok, null, result));
		else io.writeOut(`${help()}\n`);
		return { exitCode: EXIT.ok };
	}

	if (command === "scan") {
		if (parsed.positionals.length > 2) {
			const result = {
				error: "usage",
				message: "scan accepts at most one path",
			};
			if (parsed.json)
				writeJson(io, envelope(command, EXIT.usage, null, result));
			else io.writeErr(`${result.message}\n`);
			return { exitCode: EXIT.usage };
		}
		try {
			const root = resolve(
				options.cwd ?? process.cwd(),
				parsed.positionals[1] ?? ".",
			);
			const report = await scanProject(root);
			if (parsed.json) writeJson(io, envelope(command, EXIT.ok, root, report));
			else
				io.writeOut(
					`${report.candidates.map((c) => `[${c.kind}; ${c.confidence}] ${c.summary}\n  ${c.evidence.join(", ")}\n  ${c.nextStep}`).join("\n")}\nCoverage: ${report.coverage.files} files${report.coverage.limited ? " (limited)" : ""}. Candidates require review.\n`,
				);
			return { exitCode: EXIT.ok };
		} catch {
			const result = {
				error: "inspection",
				message: "Scan could not read the requested project",
			};
			if (parsed.json)
				writeJson(io, envelope(command, EXIT.findings, null, result));
			else io.writeErr(`${result.message}\n`);
			return { exitCode: EXIT.findings };
		}
	}

	if (command === "doctor") {
		if (parsed.positionals.length > 2) {
			const result = {
				error: "usage",
				message: "doctor accepts at most one path",
			};
			if (parsed.json)
				writeJson(io, envelope(command, EXIT.usage, null, result));
			else io.writeErr(`${result.message}.\n`);
			return { exitCode: EXIT.usage };
		}
		try {
			const selectedPath = resolve(
				options.cwd ?? process.cwd(),
				parsed.positionals[1] ?? ".",
			);
			const report = await runDoctor(selectedPath, {
				toolProbe: options.toolProbe,
			});
			const exitCode = report.summary.fail > 0 ? EXIT.findings : EXIT.ok;
			if (parsed.json) {
				writeJson(io, envelope(command, exitCode, report.projectRoot, report));
			} else {
				io.writeOut(renderDoctor(report, parsed.dryRun));
			}
			return { exitCode };
		} catch {
			const result = {
				error: "internal",
				message: "Doctor could not complete its read-only inspection",
			};
			if (parsed.json)
				writeJson(io, envelope(command, EXIT.findings, null, result));
			else io.writeErr(`${result.message}.\n`);
			return { exitCode: EXIT.findings };
		}
	}

	const result = { error: "usage", message: `Unknown command: ${command}` };
	if (parsed.json) writeJson(io, envelope(command, EXIT.usage, null, result));
	else io.writeErr(`${result.message}. Run \`appelent --help\`.\n`);
	return { exitCode: EXIT.usage };
}
