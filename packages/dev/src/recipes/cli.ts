import { mkdir } from "node:fs/promises";

import { resolve } from "node:path";

import { isRecipeCapabilityId, RECIPE_CAPABILITIES } from "./catalog";

import {
	applyRecipePlan,
	planOwnedStarter,
	planRecipes,
	verifyRecipes,
} from "./engine";

import { safeRelativePath } from "./files";

import type {
	RecipeCapabilityId,
	RecipeCliOptions,
	RecipeCommand,
	RecipeOptions,
	RecipePlan,
} from "./types";

const EXIT = { ok: 0, findings: 1, usage: 2 } as const;

type Parsed = {
	positionals: string[];

	capabilities: RecipeCapabilityId[];

	json: boolean;

	help: boolean;

	dryRun: boolean;

	options: RecipeOptions;

	error?: string;
};

function parse(args: string[]): Parsed {
	const result: Parsed = {
		positionals: [],

		capabilities: [],

		json: false,

		help: false,

		dryRun: false,

		options: {},
	};

	const values: Record<string, keyof RecipeOptions> = {
		"--name": "appName",

		"--mobile-path": "mobilePath",

		"--seed-command": "seedCommand",

		"--preview-convex-secret": "previewConvexSecret",

		"--preview-clerk-variable": "previewClerkVariable",

		"--node-auth-secret": "nodeAuthSecret",

		"--cloudflare-token-secret": "cloudflareTokenSecret",

		"--cloudflare-account-secret": "cloudflareAccountSecret",
	};

	for (let index = 0; index < args.length; index += 1) {
		const argument = args[index] as string;

		if (argument === "--json") result.json = true;
		else if (argument === "--help" || argument === "-h") result.help = true;
		else if (argument === "--dry-run") result.dryRun = true;
		else if (argument === "--capability") {
			const value = args[index + 1];

			if (!value || !isRecipeCapabilityId(value)) {
				result.error = `Unknown or missing capability: ${value ?? ""}`;

				break;
			}

			result.capabilities.push(value);

			index += 1;
		} else if (argument === "--port") {
			const value = Number(args[index + 1]);

			if (!Number.isInteger(value) || value < 1 || value > 65_535) {
				result.error = "--port requires a valid TCP port";

				break;
			}

			result.options.webPort = value;

			index += 1;
		} else if (values[argument]) {
			const value = args[index + 1];

			if (!value || value.startsWith("--")) {
				result.error = `${argument} requires a value`;

				break;
			}

			(result.options as Record<string, unknown>)[values[argument] as string] =
				value;

			index += 1;
		} else if (argument.startsWith("-")) {
			result.error = `Unsupported recipe option: ${argument}`;

			break;
		} else result.positionals.push(argument);
	}

	return result;
}

function publicPlan(plan: RecipePlan) {
	return {
		schemaVersion: plan.schemaVersion,

		capabilities: plan.capabilities,

		operations: plan.operations.map((operation) => ({
			id: operation.id,

			capability: operation.capability,

			path: operation.path,

			kind: operation.kind,

			ownership: operation.ownership,

			description: operation.description,
		})),

		conflicts: plan.conflicts,

		warnings: plan.warnings,

		manual: plan.manual,
	};
}

function output(
	command: string,

	root: string,

	exitCode: number,

	result: unknown,

	options: RecipeCliOptions,

	json: boolean,
): { exitCode: number } {
	const io = options.io ?? {
		writeOut: (value: string) => process.stdout.write(value),

		writeErr: (value: string) => process.stderr.write(value),
	};

	if (json) {
		io.writeOut(
			`${JSON.stringify({ schemaVersion: 1, command, ok: exitCode === 0, exitCode, projectRoot: root, result }, null, 2)}\n`,
		);

		return { exitCode };
	}

	const value = result as {
		message?: string;

		pendingPlanning?: string;

		followUpCapabilities?: string[];

		usage?: string[];

		capabilities?: Array<string | { id: string; description: string }>;

		operations?: Array<{ kind: string; path: string; description: string }>;

		checks?: Array<{ status: string; message: string; id: string }>;

		conflicts?: Array<{ path?: string; message: string }>;

		warnings?: Array<{ path?: string; message: string }>;

		manual?: Array<{ message: string }>;
	};

	const lines = [
		`appelent ${command}: ${exitCode === 0 ? "ok" : "findings require attention"}`,
	];

	if (value.message) lines.push(value.message);

	if (value.pendingPlanning) lines.push(value.pendingPlanning);

	if (value.followUpCapabilities)
		lines.push(`  next capabilities: ${value.followUpCapabilities.join(", ")}`);

	if (value.usage) lines.push(...value.usage);

	for (const capability of value.capabilities ?? []) {
		if (typeof capability === "string")
			lines.push(`  capability: ${capability}`);
		else lines.push(`  ${capability.id} — ${capability.description}`);
	}

	for (const operation of value.operations ?? [])
		lines.push(
			`  ${operation.kind} ${operation.path}: ${operation.description}`,
		);

	for (const check of value.checks ?? [])
		lines.push(`  ${check.status} ${check.id}: ${check.message}`);

	for (const conflict of value.conflicts ?? [])
		lines.push(
			`  conflict${conflict.path ? ` ${conflict.path}` : ""}: ${conflict.message}`,
		);

	for (const warning of value.warnings ?? [])
		lines.push(
			`  warning${warning.path ? ` ${warning.path}` : ""}: ${warning.message}`,
		);

	for (const task of value.manual ?? [])
		lines.push(`  needs acceptance: ${task.message}`);

	io[exitCode === 0 ? "writeOut" : "writeErr"](`${lines.join("\n")}\n`);

	return { exitCode };
}

function selected(
	parsed: Parsed,
	positional?: string,
): RecipeCapabilityId[] | null {
	if (parsed.capabilities.length > 0) return parsed.capabilities;

	if (positional) return isRecipeCapabilityId(positional) ? [positional] : null;

	return ["baseline.web"];
}

export async function runRecipeCli(
	command: RecipeCommand,

	args: string[],

	options: RecipeCliOptions,
): Promise<{ exitCode: number }> {
	const parsed = parse(args);

	const root = resolve(options.root);

	if (parsed.help) {
		return output(
			command,
			root,
			EXIT.ok,
			{
				usage: [
					"appelent capabilities",

					"appelent recipe list|plan|apply|verify <capability>",

					"appelent create <directory> --name <name> [--capability <id>]",

					"appelent adopt|upgrade [--capability <id>]",

					"appelent add <capability>",
				],
			},
			options,
			parsed.json,
		);
	}

	if (parsed.error) {
		return output(
			command,
			root,
			EXIT.usage,
			{ error: "usage", message: parsed.error },
			options,
			parsed.json,
		);
	}

	if (
		command === "capabilities" ||
		(command === "recipe" && parsed.positionals[0] === "list")
	) {
		return output(
			"capabilities",
			root,
			EXIT.ok,
			{ capabilities: RECIPE_CAPABILITIES },
			options,
			parsed.json,
		);
	}

	if (command === "create") {
		const directory = parsed.positionals[0];

		if (!directory || !safeRelativePath(directory) || !parsed.options.appName) {
			return output(
				command,
				root,
				EXIT.usage,
				{
					error: "usage",
					message: "create requires a safe relative directory and --name",
				},
				options,
				parsed.json,
			);
		}

		const target = resolve(root, directory);

		const starter = await planOwnedStarter(target, parsed.options.appName);

		const capabilities =
			parsed.capabilities.length > 0
				? parsed.capabilities
				: ([
						"baseline.config",

						"baseline.ci",

						"baseline.mobile-viewport",

						"baseline.ui-hygiene",
					] satisfies RecipeCapabilityId[]);

		if (starter.conflicts.length > 0 || parsed.dryRun) {
			const exitCode = starter.conflicts.length > 0 ? EXIT.findings : EXIT.ok;

			return output(
				command,

				target,

				exitCode,

				{
					...publicPlan(starter),

					followUpCapabilities: capabilities,

					pendingPlanning:
						"Capability operations are planned after the owned starter exists; no target was created",
				},

				options,

				parsed.json,
			);
		}

		await mkdir(target, { recursive: true });

		await applyRecipePlan(starter, parsed.options);

		const recipePlan = await planRecipes(target, capabilities, parsed.options);

		if (recipePlan.conflicts.length > 0) {
			return output(
				command,
				target,
				EXIT.findings,
				publicPlan(recipePlan),
				options,
				parsed.json,
			);
		}

		const verification = await applyRecipePlan(recipePlan, parsed.options);

		verification.manual.unshift(...starter.manual);

		verification.manual.push(
			{
				id: "create.preview-opt-in",

				capability: "baseline.preview",

				evidence: "provider",

				message:
					"Add baseline.preview after choosing seed and credential names",
			},

			{
				id: "create.reporter-opt-in",

				capability: "baseline.issue-reporter",

				evidence: "review",

				message:
					"Add baseline.issue-reporter after selecting its authenticated app-shell integration",
			},

			{
				id: "create.pwa-opt-in",

				capability: "baseline.pwa",

				evidence: "review",

				message: "Add baseline.pwa after providing production artwork",
			},
		);

		return output(
			command,
			target,
			verification.configured ? EXIT.ok : EXIT.findings,
			verification,
			options,
			parsed.json,
		);
	}

	let action: "plan" | "apply" | "verify" = parsed.dryRun ? "plan" : "apply";

	let positionalCapability: string | undefined;

	if (command === "recipe") {
		const requested = parsed.positionals[0];

		if (
			requested !== "plan" &&
			requested !== "apply" &&
			requested !== "verify"
		) {
			return output(
				command,
				root,
				EXIT.usage,
				{
					error: "usage",
					message: "recipe expects list or plan|apply|verify <capability>",
				},
				options,
				parsed.json,
			);
		}

		action = parsed.dryRun ? "plan" : requested;

		positionalCapability = parsed.positionals[1];
	} else if (command === "add") positionalCapability = parsed.positionals[0];

	const capabilities = selected(parsed, positionalCapability);

	if (!capabilities) {
		return output(
			command,
			root,
			EXIT.usage,
			{
				error: "usage",
				message: `Unknown capability: ${positionalCapability ?? ""}`,
			},
			options,
			parsed.json,
		);
	}

	if (action === "verify") {
		const verification = await verifyRecipes(
			root,
			capabilities,
			parsed.options,
		);

		return output(
			command,
			root,
			verification.configured ? EXIT.ok : EXIT.findings,
			verification,
			options,
			parsed.json,
		);
	}

	const plan = await planRecipes(root, capabilities, parsed.options);

	if (action === "plan" || plan.conflicts.length > 0) {
		return output(
			command,
			root,
			plan.conflicts.length > 0 ? EXIT.findings : EXIT.ok,
			publicPlan(plan),
			options,
			parsed.json,
		);
	}

	const verification = await applyRecipePlan(plan, parsed.options);

	return output(
		command,
		root,
		verification.configured ? EXIT.ok : EXIT.findings,
		verification,
		options,
		parsed.json,
	);
}
