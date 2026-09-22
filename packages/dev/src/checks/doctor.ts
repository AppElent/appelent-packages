import { readFile, realpath } from "node:fs/promises";
import { basename, isAbsolute, join, relative, sep } from "node:path";
import {
	detectPackageTargets,
	findProjectRoot,
	pathExists,
} from "../project/discovery";
import type { AppelentManifest } from "../project/manifest";
import {
	loadManifest,
	MANIFEST_FILE,
	ManifestValidationError,
	planManifestMigration,
	resolveProjectPath,
} from "../project/manifest";
import { readWorkspacePolicy } from "../workspace/policy";
import { checkEnvironmentManifest } from "./environment";
import { checkTools, probeTool, type ToolProbe } from "./tools";
import { type DoctorCheck, type DoctorReport, summarizeChecks } from "./types";

type PackageMetadata = {
	path: string;
	name: string;
	scripts: string[];
	dependencies: string[];
};

export type DoctorDependencies = {
	toolProbe?: ToolProbe;
};

async function readPackage(path: string): Promise<PackageMetadata | null> {
	try {
		const value = JSON.parse(
			await readFile(join(path, "package.json"), "utf8"),
		);
		if (typeof value !== "object" || value === null || Array.isArray(value)) {
			return null;
		}
		const record = value as Record<string, unknown>;
		const scripts =
			typeof record.scripts === "object" && record.scripts !== null
				? Object.keys(record.scripts).sort()
				: [];
		const dependencyKeys = [
			"dependencies",
			"devDependencies",
			"peerDependencies",
		]
			.flatMap((key) => {
				const group = record[key];
				return typeof group === "object" && group !== null
					? Object.keys(group)
					: [];
			})
			.sort();
		return {
			path,
			name: typeof record.name === "string" ? record.name : basename(path),
			scripts,
			dependencies: dependencyKeys,
		};
	} catch {
		return null;
	}
}

async function canonicalInside(
	root: string,
	candidate: string,
): Promise<boolean> {
	try {
		const [canonicalRoot, canonicalCandidate] = await Promise.all([
			realpath(root),
			realpath(candidate),
		]);
		const fromRoot = relative(canonicalRoot, canonicalCandidate);
		return (
			fromRoot !== ".." &&
			!fromRoot.startsWith(`..${sep}`) &&
			!isAbsolute(fromRoot)
		);
	} catch {
		return false;
	}
}

async function checkTargets(
	root: string,
	manifest: AppelentManifest,
): Promise<{ checks: DoctorCheck[]; packages: PackageMetadata[] }> {
	const checks: DoctorCheck[] = [];
	const detectedPaths = await detectPackageTargets(root);
	const packages = (
		await Promise.all(detectedPaths.map((path) => readPackage(path)))
	).filter((item): item is PackageMetadata => item !== null);
	checks.push({
		id: "targets.detected",
		status: "info",
		summary: `Detected ${packages.length} package target${packages.length === 1 ? "" : "s"}`,
		details: packages.map((item) => {
			const scripts =
				item.scripts.length > 0 ? item.scripts.join(", ") : "none";
			return `${item.name}: scripts ${scripts}`;
		}),
	});

	if (!manifest.targets) {
		checks.push({
			id: "targets.declared",
			status: "warn",
			summary:
				"No targets are declared; detected packages are observations only",
		});
		return { checks, packages };
	}

	for (const [id, declaration] of Object.entries(manifest.targets)) {
		const candidate = resolveProjectPath(root, declaration.path);
		if (!candidate || !(await canonicalInside(root, candidate))) {
			checks.push({
				id: `target.${id}.path`,
				status: "fail",
				summary: `Declared target ${id} is missing or resolves outside the project`,
			});
			continue;
		}
		const ownMetadata = await readPackage(candidate);
		const metadata =
			ownMetadata ??
			(declaration.kind === "backend" ? await readPackage(root) : null);
		if (!ownMetadata && metadata && declaration.kind === "backend") {
			checks.push({
				id: `target.${id}.coverage`,
				status: "info",
				summary: `Backend target ${id} uses root package scripts; their coverage must include backend source`,
			});
		}
		if (!metadata) {
			checks.push({
				id: `target.${id}.package`,
				status: "fail",
				summary: `Declared target ${id} has no readable package.json`,
			});
			continue;
		}
		if (!packages.some((item) => item.path === metadata.path)) {
			packages.push(metadata);
		}
		const missing = Object.values(declaration.scripts ?? {}).filter(
			(script) => !metadata.scripts.includes(script),
		);
		checks.push({
			id: `target.${id}.scripts`,
			status: missing.length === 0 ? "pass" : "fail",
			summary:
				missing.length === 0
					? `Declared target ${id} exists and its declared scripts are present`
					: `Declared target ${id} is missing ${missing.length} declared script${missing.length === 1 ? "" : "s"}`,
			details: [
				`Available script names: ${metadata.scripts.length > 0 ? metadata.scripts.join(", ") : "none"}`,
			],
		});
	}
	return { checks, packages };
}

function checkCapabilities(
	manifest: AppelentManifest,
	packages: PackageMetadata[],
): DoctorCheck[] {
	const checks: DoctorCheck[] = [];
	const dependencies = new Set(packages.flatMap((item) => item.dependencies));
	const packageCapabilities = new Set(["auth", "cli", "i18n", "dev"]);
	for (const [name, feature] of Object.entries(manifest.features)) {
		if (name === "baseline") {
			const recordedSteps = feature.steps?.length ?? 0;
			checks.push({
				id: "capability.baseline",
				status: "info",
				summary:
					recordedSteps > 0
						? `Baseline version ${feature.version} records ${recordedSteps} adopted step${recordedSteps === 1 ? "" : "s"}; full compliance is not inferred`
						: `Baseline version ${feature.version} is recorded; full compliance is not mechanically verified`,
			});
			continue;
		}
		if (packageCapabilities.has(name)) {
			const observed = dependencies.has(`@appelent/${name}`);
			checks.push({
				id: `capability.${name}`,
				status: observed ? "pass" : "warn",
				summary: observed
					? `${name} version ${feature.version} is recorded and its package is observed`
					: `${name} version ${feature.version} is recorded but its package was not observed`,
			});
			continue;
		}
		checks.push({
			id: `capability.${name}`,
			status: "warn",
			summary: `${name} version ${feature.version} is recorded but has no supported observation rule`,
		});
	}
	return checks;
}

async function locallyInstalledProviderTools(
	root: string,
	packages: PackageMetadata[],
	providerIds: string[],
): Promise<Set<string>> {
	const packageForTool: Record<
		string,
		{ packageName: string; binName: string }
	> = {
		convex: { packageName: "convex", binName: "convex" },
		cloudflare: { packageName: "wrangler", binName: "wrangler" },
		expo: { packageName: "eas-cli", binName: "eas" },
	};
	const found = new Set<string>();
	for (const providerId of providerIds) {
		const expected = packageForTool[providerId];
		if (!expected) continue;
		for (const base of new Set([root, ...packages.map((item) => item.path)])) {
			const packageRoot = join(
				base,
				"node_modules",
				...expected.packageName.split("/"),
			);
			try {
				const value = JSON.parse(
					await readFile(join(packageRoot, "package.json"), "utf8"),
				) as {
					bin?: string | Record<string, string>;
				};
				const bin =
					typeof value.bin === "string"
						? value.bin
						: value.bin?.[expected.binName];
				if (
					typeof bin === "string" &&
					(await pathExists(join(packageRoot, bin)))
				) {
					found.add(expected.binName);
					break;
				}
			} catch {
				// Missing or malformed package metadata means the local CLI is unavailable.
			}
		}
	}
	return found;
}

async function applicableProviders(
	root: string,
	packages: PackageMetadata[],
): Promise<string[]> {
	const dependencies = new Set(packages.flatMap((item) => item.dependencies));
	const locations = [...new Set([root, ...packages.map((item) => item.path)])];
	const hasAtAnyLocation = async (name: string) =>
		(
			await Promise.all(
				locations.map((location) => pathExists(join(location, name))),
			)
		).some(Boolean);
	const providers = new Set<string>();
	if (dependencies.has("convex") || (await hasAtAnyLocation("convex"))) {
		providers.add("convex");
	}
	if (
		dependencies.has("wrangler") ||
		dependencies.has("@cloudflare/vite-plugin") ||
		(await hasAtAnyLocation("wrangler.jsonc")) ||
		(await hasAtAnyLocation("wrangler.toml"))
	) {
		providers.add("cloudflare");
	}
	if (await pathExists(join(root, ".infisical.json")))
		providers.add("infisical");
	if (await hasAtAnyLocation("eas.json")) providers.add("expo");
	return [...providers].sort();
}
async function environmentPath(
	root: string,
	manifest: AppelentManifest,
): Promise<{ path: string | null; declared: boolean; safe: boolean }> {
	const declared = manifest.envManifest !== undefined;
	const path = manifest.envManifest
		? resolveProjectPath(root, manifest.envManifest)
		: (await pathExists(join(root, "env.manifest.ts")))
			? join(root, "env.manifest.ts")
			: null;
	if (!path) return { path: null, declared, safe: !declared };
	return { path, declared, safe: await canonicalInside(root, path) };
}

export async function runDoctor(
	startPath: string,
	dependencies: DoctorDependencies = {},
): Promise<DoctorReport> {
	const checks: DoctorCheck[] = [];
	const root = await findProjectRoot(startPath);
	if (!root) {
		checks.push({
			id: "project.manifest",
			status: "fail",
			summary: `No ${MANIFEST_FILE} was found at or above the selected path`,
		});
		checks.push(
			...(await checkTools([], dependencies.toolProbe ?? probeTool, {
				cwd: startPath,
			})),
		);
		return {
			projectRoot: null,
			summary: summarizeChecks(checks),
			checks,
			migration: [],
		};
	}

	let manifest: AppelentManifest;
	try {
		manifest = (await loadManifest(join(root, MANIFEST_FILE))).manifest;
		checks.push({
			id: "project.manifest",
			status: "pass",
			summary: `${MANIFEST_FILE} is valid`,
		});
	} catch (error) {
		checks.push({
			id: "project.manifest",
			status: "fail",
			summary:
				error instanceof ManifestValidationError
					? error.message
					: `${MANIFEST_FILE} could not be read`,
		});
		checks.push(
			...(await checkTools([], dependencies.toolProbe ?? probeTool, {
				cwd: root,
			})),
		);
		return {
			projectRoot: root,
			summary: summarizeChecks(checks),
			checks,
			migration: [],
		};
	}

	if (manifest.workspace !== undefined) {
		const workspace = readWorkspacePolicy(manifest);
		checks.push(
			...workspace.findings.map((finding) => ({
				id: finding.code,
				status:
					finding.level === "error" ? ("fail" as const) : ("warn" as const),
				summary: finding.message,
			})),
		);
		if (workspace.findings.length === 0)
			checks.push({
				id: "workspace.policy",
				status: "pass",
				summary:
					"Workspace policy shape is valid; resource readiness has not been checked",
			});
	}
	if (manifest.guidelines !== undefined)
		checks.push({
			id: "guidelines.review",
			status: "info",
			summary:
				"Guidelines are selected; compliance requires a scoped review and is not inferred from configuration",
		});
	const targetResult = await checkTargets(root, manifest);
	checks.push(...targetResult.checks);
	checks.push(...checkCapabilities(manifest, targetResult.packages));
	const providers = await applicableProviders(root, targetResult.packages);
	const locallyInstalled = await locallyInstalledProviderTools(
		root,
		targetResult.packages,
		providers,
	);
	checks.push(
		...(await checkTools(providers, dependencies.toolProbe ?? probeTool, {
			cwd: root,
			locallyInstalled,
		})),
	);

	const env = await environmentPath(root, manifest);
	if (!env.path && env.declared) {
		checks.push({
			id: "environment.manifest",
			status: "fail",
			summary: "The declared environment manifest path is invalid",
		});
	} else if (!env.path) {
		checks.push({
			id: "environment.manifest",
			status: "info",
			summary: "No environment manifest is declared or detected",
		});
	} else if (!env.safe) {
		checks.push({
			id: "environment.manifest",
			status: "fail",
			summary:
				"The environment manifest is missing or resolves outside the project",
		});
	} else {
		checks.push(...(await checkEnvironmentManifest(env.path)));
	}

	const migration = planManifestMigration(manifest, {
		envManifestDetected: env.path !== null,
	});
	if (migration.length > 0) {
		checks.push({
			id: "project.migration",
			status: "info",
			summary: `${migration.length} read-only migration suggestion${migration.length === 1 ? " is" : "s are"} available`,
		});
	}
	return {
		projectRoot: root,
		summary: summarizeChecks(checks),
		checks,
		migration,
	};
}
