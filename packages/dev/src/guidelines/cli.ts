import { resolve } from "node:path";
import type { CliIo } from "../commands/runtime";
import {
	applyGuidelines,
	checkGuidelines,
	loadBundle,
	planGuidelines,
	publicPlan,
} from "./engine";

const HELP = [
	"Appelent guidelines",
	"",
	"  appelent guidelines list --source <bundle.json>",
	"  appelent guidelines plan --source <bundle.json> [--set general --set web]",
	"  appelent guidelines apply --source <bundle.json> [--set general --set mobile]",
	"  appelent guidelines check",
	"",
	"Options: --path <repo> --json --dry-run --help",
	"First installation requires --set. Omit sets on update to retain the selection.",
	"Providing sets replaces the selection; unchanged retired files are removed.",
	"plan and apply --dry-run never write. check is offline and reports local drift,",
	"not whether a newer central release exists. Apply stops on local conflicts.",
	"Commit docs/guidelines, the AGENTS.md block, and .appelent/guidelines.json.",
	"Generate a versioned bundle in agent-plugins with pnpm guidelines:pack.",
].join("\n");

export async function runGuidelinesCli(
	args: string[],
	options: { root: string; cwd: string; io: CliIo },
): Promise<{ exitCode: number }> {
	const json = args.includes("--json");
	let root = options.root;
	const output = (exitCode: number, result: unknown, human: string) => {
		if (json)
			options.io.writeOut(
				`${JSON.stringify(
					{
						schemaVersion: 1,
						command: "guidelines",
						ok: exitCode === 0,
						exitCode,
						projectRoot: root,
						result,
					},
					null,
					2,
				)}\n`,
			);
		else if (exitCode === 2) options.io.writeErr(`${human.trimEnd()}\n`);
		else options.io.writeOut(`${human.trimEnd()}\n`);
		return { exitCode };
	};
	const usage = (message: string) =>
		output(2, { error: "usage", message }, message);
	let source: string | undefined;
	let path: string | undefined;
	const sets: string[] = [];
	const positionals: string[] = [];
	let dryRun = false;
	let help = false;
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === "--json") continue;
		if (arg === "--help" || arg === "-h") {
			help = true;
			continue;
		}
		if (arg === "--dry-run") {
			dryRun = true;
			continue;
		}
		if (arg === "--source" || arg === "--path" || arg === "--set") {
			const value = args[++i];
			if (!value || value.startsWith("-"))
				return usage(`${arg} requires a value`);
			if (arg === "--source") {
				if (source) return usage("--source can only be provided once");
				source = value;
			} else if (arg === "--path") {
				if (path) return usage("--path can only be provided once");
				path = value;
			} else sets.push(value);
		} else if (arg?.startsWith("-")) return usage(`Unknown option: ${arg}`);
		else if (arg) positionals.push(arg);
	}
	if (help || positionals.length === 0)
		return output(0, { usage: HELP.split("\n") }, HELP);
	const command = positionals[0];
	if (
		positionals.length !== 1 ||
		!["list", "plan", "apply", "check"].includes(command ?? "")
	)
		return usage("Use guidelines list, plan, apply, or check");
	if (
		(command === "check" && (source || sets.length)) ||
		(command === "list" && sets.length)
	)
		return usage("--source/--set are not supported for this operation");
	if (command !== "check" && !source)
		return usage("--source <bundle.json> is required");
	root = path ? resolve(options.cwd, path) : root;
	try {
		if (command === "check") {
			const result = await checkGuidelines(root);
			return output(
				result.findings.length ? 1 : 0,
				result,
				result.findings.length
					? result.findings.join("\n")
					: "Guidelines " +
							result.version +
							": clean (" +
							result.sets.join(", ") +
							")",
			);
		}
		const bundle = await loadBundle(resolve(options.cwd, source as string));
		if (command === "list")
			return output(
				0,
				{
					version: bundle.version,
					sets: Object.entries(bundle.sets).map(([name, set]) => ({
						name,
						description: set.description,
					})),
				},
				"Guidelines " +
					bundle.version +
					"\n" +
					Object.entries(bundle.sets)
						.map(([name, set]) => `${name}: ${set.description}`)
						.join("\n"),
			);
		const selected = sets.length ? sets : undefined;
		const plan =
			command === "apply" && !dryRun
				? await applyGuidelines(root, bundle, selected)
				: await planGuidelines(root, bundle, selected);
		const result = {
			...publicPlan(plan),
			applied: command === "apply" && !dryRun && !plan.conflicts.length,
		};
		return output(
			plan.conflicts.length ? 1 : 0,
			result,
			[
				"Guidelines " +
					plan.version +
					" (" +
					plan.sets.join(", ") +
					") — " +
					(result.applied ? "applied" : "preview"),
				...plan.changes.map(({ path, action }) => `${action}: ${path}`),
				...plan.conflicts.map((message) => `CONFLICT: ${message}`),
			].join("\n"),
		);
	} catch (error) {
		const message =
			error instanceof Error
				? error.message
				: "Could not inspect guideline files";
		return output(1, { error: "guidelines", message }, message);
	}
}
