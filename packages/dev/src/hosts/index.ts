import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSafeProjectPath, atomicWrite } from "../env/files";
import type { EnvironmentIo } from "../env/types";

export type HostName = "t3" | "orca";
export type HostHooks = { setup: string; archive: string };
export type HostDependencies = {
	/** A version-matched Orca integration owns its actual native schema and merge. */
	registerOrcaHooks?: (
		root: string,
		hooks: HostHooks,
	) => Promise<{ verified: boolean }>;
};
export type HostReport = {
	host: HostName;
	status: "planned" | "configured" | "conflict" | "registration-required";
	changed: boolean;
	hooks: HostHooks;
	prerequisites: string[];
	findings: string[];
};
export type HostPlan = HostReport & {
	configuration?: string;
	expectedDigest?: string | null;
};
const ACTION_NAME = "Appelent workspace setup";
const digest = (value: string) =>
	createHash("sha256").update(value).digest("hex");
export function hostHooks(host: HostName): HostHooks {
	return {
		setup: `appelent workspace prepare --editor ${host}`,
		archive: "appelent workspace clean",
	};
}
async function t3Source(root: string): Promise<string | null> {
	await assertSafeProjectPath(root, "t3.json");
	try {
		return await readFile(join(root, "t3.json"), "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
		throw error;
	}
}
function record(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === "object" && !Array.isArray(value);
}
export async function planHost(
	root: string,
	host: HostName,
	options: { replaceAction?: string } = {},
): Promise<HostPlan> {
	const hooks = hostHooks(host);
	const plan: HostPlan = {
		host,
		status: "planned",
		changed: false,
		hooks,
		prerequisites: [
			"Install the reviewed pinned @appelent/dev release globally before host setup; app dependencies may not exist yet.",
			"Select workspace backend policy in appelent.json. Persistent backend, web and Metro run actions are separate from setup.",
		],
		findings: [],
	};
	if (host === "orca") {
		plan.status = "registration-required";
		plan.findings.push(
			"Register setup/archive commands in Orca native repository settings. The inspected public CLI exposes no hook setter. No Orca configuration file is invented.",
		);
		return plan;
	}
	const source = await t3Source(root);
	let configuration: Record<string, unknown>;
	try {
		const parsed: unknown = source === null ? {} : JSON.parse(source);
		if (!record(parsed)) throw Error();
		configuration = parsed;
	} catch {
		return {
			...plan,
			status: "conflict",
			findings: ["t3.json must contain a JSON object"],
		};
	}
	const scripts = configuration.scripts ?? [];
	if (!Array.isArray(scripts) || scripts.some((s) => !record(s)))
		return {
			...plan,
			status: "conflict",
			findings: ["T3 scripts have an unsupported shape"],
		};
	const existing = scripts as Record<string, unknown>[];
	const matches = existing.filter((s) => s.name === ACTION_NAME);
	const replacements = options.replaceAction
		? existing.filter((s) => s.name === options.replaceAction)
		: [];
	if (
		matches.length > 1 ||
		(options.replaceAction && replacements.length !== 1) ||
		(replacements.length && matches.length && replacements[0] !== matches[0])
	)
		return {
			...plan,
			status: "conflict",
			findings: ["Setup action selection is missing or ambiguous"],
		};
	const selected = replacements[0] ?? matches[0];
	if (
		matches[0] &&
		!options.replaceAction &&
		matches[0].command !== hooks.setup
	)
		return {
			...plan,
			status: "conflict",
			findings: [
				"The existing Appelent setup action is customized; review it and explicitly select replacement",
			],
		};
	if (
		existing.some(
			(s) =>
				s !== selected &&
				s.runOnWorktreeCreate === true &&
				typeof s.command === "string" &&
				/(?:copy|cp|Copy-Item).*\.env/i.test(s.command),
		)
	)
		return {
			...plan,
			status: "conflict",
			findings: [
				"An automatic env-copy action remains; explicitly select it with --replace-action before enabling isolated setup",
			],
		};
	const action = {
		...(selected ?? {}),
		name: ACTION_NAME,
		command: hooks.setup,
		icon: selected?.icon ?? "configure",
		runOnWorktreeCreate: true,
		async: false,
	};
	const next = selected
		? existing.map((s) => (s === selected ? action : s))
		: [...existing, action];
	const updated = { ...configuration, scripts: next };
	plan.changed = JSON.stringify(updated) !== JSON.stringify(configuration);
	plan.configuration = plan.changed
		? `${JSON.stringify(updated, null, "\t")}\n`
		: (source ?? `${JSON.stringify(updated, null, "\t")}\n`);
	plan.expectedDigest = source === null ? null : digest(source);
	plan.findings.push(
		"T3 has no assumed teardown field; run workspace clean before removal or use GC afterward.",
	);
	return plan;
}
export async function applyHostPlan(
	root: string,
	plan: HostPlan,
	dependencies: HostDependencies = {},
): Promise<HostReport> {
	const { configuration, expectedDigest, ...report } = plan;
	if (plan.status === "conflict") return report;
	if (plan.host === "orca") {
		if (!dependencies.registerOrcaHooks) return report;
		const result = await dependencies.registerOrcaHooks(root, plan.hooks);
		return {
			...report,
			status: result.verified ? "configured" : "registration-required",
			changed: result.verified,
			findings: result.verified
				? []
				: ["Orca hook registration was not verified"],
		};
	}
	if (configuration === undefined || expectedDigest === undefined)
		throw Error("Invalid host plan");
	const current = await t3Source(root);
	if ((current === null ? null : digest(current)) !== expectedDigest)
		return {
			...report,
			status: "conflict",
			findings: ["t3.json changed after planning; create a new plan"],
		};
	if (plan.changed) await atomicWrite(root, "t3.json", configuration);
	const verified = await t3Source(root);
	if (verified !== configuration)
		throw Error("Host settings verification failed");
	return { ...report, status: "configured" };
}
const HELP = [
	"appelent host plan|apply t3|orca [--json] [--dry-run] [--replace-action <exact name>]",
	"Host-owned worktrees; Appelent setup/cleanup commands. Install the pinned global CLI first.",
	"Orca registration uses native settings unless a version-matched adapter is supplied.",
];
export async function runHostCli(
	args: string[],
	options: {
		root: string;
		io?: EnvironmentIo;
		dependencies?: HostDependencies;
	},
): Promise<{ exitCode: number }> {
	const io = options.io ?? {
		writeOut: (value: string) => process.stdout.write(value),
		writeErr: (value: string) => process.stderr.write(value),
	};
	const json = args.includes("--json");
	function emit(exitCode: number, result: unknown) {
		const value = {
			schemaVersion: 1,
			command: "host",
			ok: exitCode === 0,
			exitCode,
			projectRoot: options.root,
			result,
		};
		if (json) io.writeOut(`${JSON.stringify(value, null, 2)}\n`);
		else io.writeOut(`${JSON.stringify(result, null, 2)}\n`);
		return { exitCode };
	}
	if (args.includes("--help") || args.includes("-h"))
		return emit(0, { usage: HELP });
	let replaceAction: string | undefined;
	const positional: string[] = [];
	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg === "--json" || arg === "--dry-run") continue;
		if (arg === "--replace-action") {
			replaceAction = args[++i];
			if (!replaceAction || replaceAction.startsWith("--"))
				return emit(2, { error: "usage", usage: HELP });
			continue;
		}
		if (arg?.startsWith("--")) return emit(2, { error: "usage", usage: HELP });
		if (arg) positional.push(arg);
	}
	const [verb, host] = positional;
	if (
		!["plan", "apply"].includes(verb ?? "") ||
		!["t3", "orca"].includes(host ?? "") ||
		positional.length !== 2
	)
		return emit(2, { error: "usage", usage: HELP });
	try {
		const plan = await planHost(options.root, host as HostName, {
			replaceAction,
		});
		const apply = verb === "apply" && !args.includes("--dry-run");
		const result = apply
			? await applyHostPlan(options.root, plan, options.dependencies)
			: plan;
		const {
			configuration: _configuration,
			expectedDigest: _expectedDigest,
			...publicResult
		} = result as HostPlan;
		return emit(
			result.status === "conflict" ||
				(apply && result.status === "registration-required")
				? 1
				: 0,
			publicResult,
		);
	} catch {
		return emit(1, {
			error: "host-configuration",
			message: "Host settings could not be safely read, merged or verified",
		});
	}
}
