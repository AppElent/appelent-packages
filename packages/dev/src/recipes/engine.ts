import { access, mkdir, open, readdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { expandCapabilities, recipeCapability } from "./catalog";
import {
	assertSafeRecipePath,
	atomicWrite,
	contentDigest,
	mergeTopLevelYamlList,
	mergeTopLevelYamlScalar,
	normalizeText,
	parseJsonc,
	readText,
	renderJson,
	replaceManagedBlock,
} from "./files";
import {
	CORE_INDEX,
	CORE_TSCONFIG,
	corePackageJson,
	EAS_BUILD_PRE_INSTALL,
	EAS_JSON,
	MOBILE_CI_WORKFLOW,
	MOBILE_INDEX,
	MOBILE_LAYOUT,
	MOBILE_TSCONFIG,
	mobileAppJson,
	mobilePackageJson,
} from "./mobile-templates";
import {
	STARTER_CONVEX_AUTH,
	STARTER_CONVEX_SCHEMA,
	STARTER_ENV_MANIFEST,
	STARTER_INDEX_ROUTE,
	STARTER_PROVIDERS,
	STARTER_ROOT_ROUTE,
	STARTER_ROUTER,
	STARTER_STYLES,
	STARTER_TEST,
	STARTER_TSCONFIG,
	STARTER_VITE_CONFIG,
	STARTER_VITEST_CONFIG,
	starterPackageJson,
} from "./starter-templates";
import {
	CI_WORKFLOW,
	CONFIRM_COMPONENT,
	EMPTY_STATE_COMPONENT,
	GENERATE_SW,
	ISSUE_REPORTER_COMPONENT,
	ISSUE_REPORTER_MODEL,
	ISSUE_REPORTER_SERVER,
	MANAGED_INSTRUCTIONS,
	MOBILE_VIEWPORT_CSS,
	PWA_REGISTRATION,
	previewWorkflow,
	ROUTE_ERROR_COMPONENT,
	SKELETON_COMPONENT,
	TOAST_COMPONENT,
	UI_HYGIENE_TEST,
	webManifest,
} from "./templates";
import type {
	RecipeCapabilityId,
	RecipeFinding,
	RecipeManualTask,
	RecipeOperation,
	RecipeOptions,
	RecipePlan,
	RecipeReceipt,
	RecipeVerification,
} from "./types";
import { RECIPE_RECEIPT_PATH } from "./types";

type JsonRecord = Record<string, unknown>;

function record(value: unknown): JsonRecord {
	return typeof value === "object" && value !== null && !Array.isArray(value)
		? (value as JsonRecord)
		: {};
}

async function exists(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
		throw error;
	}
}

class PlanBuilder {
	readonly operations: RecipeOperation[] = [];
	readonly conflicts: RecipeFinding[] = [];
	readonly warnings: RecipeFinding[] = [];
	readonly manual: RecipeManualTask[] = [];

	constructor(readonly root: string) {}

	conflict(
		capability: RecipeCapabilityId,
		code: string,
		message: string,
		path?: string,
	): void {
		this.conflicts.push({ capability, code, message, path });
	}

	warn(
		capability: RecipeCapabilityId,
		code: string,
		message: string,
		path?: string,
	): void {
		this.warnings.push({ capability, code, message, path });
	}

	manualTask(
		capability: RecipeCapabilityId,
		id: string,
		message: string,
		evidence: RecipeManualTask["evidence"],
	): void {
		if (!this.manual.some((task) => task.id === id)) {
			this.manual.push({ capability, id, message, evidence });
		}
	}

	async desired(
		capability: RecipeCapabilityId,
		path: string,
		content: string,
		ownership: RecipeOperation["ownership"],
		description: string,
	): Promise<void> {
		const absolute = await assertSafeRecipePath(this.root, path);
		const pending = this.operations.find(
			(operation) => operation.path === path,
		);
		const disk = await readText(absolute);
		const existing = pending?.content ?? disk;
		const normalized = normalizeText(content);
		if (existing !== null && normalizeText(existing) === normalized) return;
		if (
			!pending &&
			existing !== null &&
			(ownership === "generated" || ownership === "managed-file")
		) {
			const receipt = await readReceipt(this.root);
			const recorded = receipt.capabilities[capability]?.digests?.[path];
			if (!recorded || recorded !== contentDigest(existing)) {
				this.conflict(
					capability,
					"file.customized",
					"Existing source is app-owned or changed since the recorded recipe; merge deliberately",
					path,
				);
				return;
			}
		}
		if (pending) {
			pending.content = normalized;
			pending.description = `${pending.description}; ${description}`;
			return;
		}
		this.operations.push({
			id: `${capability}:${path}`,
			capability,
			path,
			kind: existing === null ? "create" : "update",
			ownership,
			description,
			content: normalized,
			expectedDigest: disk === null ? null : contentDigest(disk),
		});
	}

	async json(
		capability: RecipeCapabilityId,
		path: string,
		update: (value: JsonRecord) => JsonRecord,
		description: string,
	): Promise<JsonRecord | null> {
		const absolute = await assertSafeRecipePath(this.root, path);
		const pending = this.operations.find(
			(operation) => operation.path === path,
		);
		const existing = pending?.content ?? (await readText(absolute));
		const parsed =
			existing === null
				? { value: {}, hasComments: false }
				: parseJsonc(existing);
		if (!parsed) {
			this.conflict(
				capability,
				"json.unsupported",
				"File is not supported JSON/JSONC",
				path,
			);
			return null;
		}
		const next = update(structuredClone(parsed.value));
		if (isDeepStrictEqual(parsed.value, next)) return next;
		if (parsed.hasComments) {
			this.conflict(
				capability,
				"json.comments",
				"A structural edit would remove JSONC comments; review and merge it manually",
				path,
			);
			return null;
		}
		await this.desired(
			capability,
			path,
			renderJson(next),
			"managed-keys",
			description,
		);
		return next;
	}
}

const BASE_SCRIPTS: Record<string, string> = {
	dev: "vite dev --port 3000 --host",
	"dev:all": "pnpm exec convex dev --once && pnpm dev",
	"dev:watch":
		'concurrently -n convex,vite -c blue,green "pnpm exec convex dev" "pnpm dev"',
	"generate-routes": "tsr generate",
	build: "vite build",
	"build:development": "vite build --mode development",
	preview: "vite preview",
	typecheck: "tsc --noEmit",
	test: "vitest run",
	format: "biome format",
	lint: "biome lint",
	"lint:fix": "biome check --write",
	check: "biome check",
	"cf-typegen": "wrangler types",
};

async function appIdentity(
	builder: PlanBuilder,
	options: RecipeOptions,
): Promise<string> {
	if (options.appName) return options.appName;
	const source = await readText(join(builder.root, "package.json"));
	const parsed = source ? parseJsonc(source) : null;
	const name = parsed?.value.name;
	const raw =
		typeof name === "string" && name.length > 0
			? name.replace(/^@[^/]+\//u, "")
			: "appelent-app";
	return raw
		.toLowerCase()
		.replace(/[^a-z0-9-]+/gu, "-")
		.replace(/^-|-$/gu, "");
}

async function baselineConfig(
	builder: PlanBuilder,
	options: RecipeOptions,
): Promise<void> {
	const capability = "baseline.config";
	const packageSource = await readText(join(builder.root, "package.json"));
	if (!packageSource) {
		builder.conflict(
			capability,
			"package.missing",
			"package.json is required",
			"package.json",
		);
		return;
	}
	for (const lock of ["package-lock.json", "yarn.lock", "bun.lockb"]) {
		if (await exists(join(builder.root, lock))) {
			builder.conflict(
				capability,
				"package-manager.lockfile",
				`Migrate ${lock} with pnpm import before applying this recipe`,
				lock,
			);
		}
	}
	await builder.json(
		capability,
		"package.json",
		(value) => {
			value.packageManager ??= "pnpm@11.8.0";
			const engines = record(value.engines);
			engines.node ??= ">=22.15.0";
			engines.pnpm ??= ">=11";
			value.engines = engines;
			const scripts = record(value.scripts);
			for (const [name, command] of Object.entries(BASE_SCRIPTS))
				scripts[name] ??= command;
			value.scripts = scripts;
			const devDependencies = record(value.devDependencies);
			for (const [name, version] of Object.entries({
				"@biomejs/biome": "2.5.3",
				"@tanstack/router-cli": "1.167.38",
				concurrently: "10.0.3",
				typescript: "6.0.2",
				vitest: "4.1.10",
				wrangler: "4.110.0",
			}))
				devDependencies[name] ??= version;
			value.devDependencies = devDependencies;
			return value;
		},
		"Add missing package-manager metadata and canonical script roles",
	);

	const workspacePath = "pnpm-workspace.yaml";
	const workspaceSource = await readText(join(builder.root, workspacePath));
	let workspace = workspaceSource ?? "";
	for (const [key, values] of [
		["packages", ["apps/*", "packages/*"]],
		["minimumReleaseAgeExclude", ["@appelent/*"]],
	] as const) {
		const merged = mergeTopLevelYamlList(workspace, key, values);
		if (merged === null) {
			builder.conflict(
				capability,
				"yaml.unsupported",
				`Cannot conservatively merge ${key}; inline, duplicate, anchored, or mapped YAML is app-owned`,
				workspacePath,
			);
			workspace = "";
			break;
		}
		workspace = merged;
	}
	if (workspace) {
		const merged = mergeTopLevelYamlScalar(
			workspace,
			"minimumReleaseAge",
			4320,
		);
		if (merged === null) {
			builder.conflict(
				capability,
				"yaml.unsupported",
				"Cannot conservatively merge minimumReleaseAge",
				workspacePath,
			);
		} else {
			await builder.desired(
				capability,
				workspacePath,
				merged,
				"managed-keys",
				"Merge pnpm workspace policy without changing build allowlists",
			);
		}
	}

	const attributes =
		(await readText(join(builder.root, ".gitattributes"))) ?? "";
	if (!/^\* text=auto eol=lf$/mu.test(attributes)) {
		await builder.desired(
			capability,
			".gitattributes",
			`${attributes.trimEnd()}\n* text=auto eol=lf`,
			"managed-range",
			"Pin text files to LF",
		);
	}
	const npmrc = (await readText(join(builder.root, ".npmrc"))) ?? "";
	const registry = /^@appelent:registry=(.+)$/mu.exec(npmrc)?.[1]?.trim();
	if (/(?:_authToken|npmAuthToken)\s*=/u.test(npmrc)) {
		builder.conflict(
			capability,
			"registry.token",
			"Repository .npmrc must not contain a registry token",
			".npmrc",
		);
	} else if (registry && registry !== "https://npm.pkg.github.com") {
		builder.conflict(
			capability,
			"registry.customized",
			"Existing @appelent registry mapping is customized",
			".npmrc",
		);
	} else if (!registry) {
		await builder.desired(
			capability,
			".npmrc",
			`${npmrc.trimEnd()}\n@appelent:registry=https://npm.pkg.github.com`,
			"managed-range",
			"Declare the private package registry without credentials",
		);
	}

	await builder.json(
		capability,
		".vscode/settings.json",
		(value) => ({
			...value,
			"files.watcherExclude": {
				...record(value["files.watcherExclude"]),
				"**/routeTree.gen.ts":
					record(value["files.watcherExclude"])["**/routeTree.gen.ts"] ?? true,
			},
			"search.exclude": {
				...record(value["search.exclude"]),
				"**/routeTree.gen.ts":
					record(value["search.exclude"])["**/routeTree.gen.ts"] ?? true,
			},
			"files.readonlyInclude": {
				...record(value["files.readonlyInclude"]),
				"**/routeTree.gen.ts":
					record(value["files.readonlyInclude"])["**/routeTree.gen.ts"] ?? true,
			},
			"[typescript]": {
				...record(value["[typescript]"]),
				"editor.defaultFormatter":
					record(value["[typescript]"])["editor.defaultFormatter"] ??
					"biomejs.biome",
			},
			"[typescriptreact]": {
				...record(value["[typescriptreact]"]),
				"editor.defaultFormatter":
					record(value["[typescriptreact]"])["editor.defaultFormatter"] ??
					"biomejs.biome",
			},
		}),
		"Merge editor settings",
	);
	if (
		!(await exists(join(builder.root, "biome.json"))) &&
		!(await exists(join(builder.root, "biome.jsonc")))
	) {
		await builder.desired(
			capability,
			"biome.json",
			renderJson({
				$schema: "https://biomejs.dev/schemas/2.5.3/schema.json",
				vcs: { enabled: true, clientKind: "git", useIgnoreFile: true },
				files: {
					ignoreUnknown: true,
					includes: [
						"**",
						"!**/.appelent",
						"!**/dist",
						"!**/node_modules",
						"!**/routeTree.gen.ts",
						"!**/convex/_generated",
					],
				},
				formatter: { enabled: true, indentStyle: "tab", lineEnding: "lf" },
				linter: { enabled: true },
			}),
			"generated",
			"Create the baseline Biome configuration",
		);
	}

	const name = await appIdentity(builder, options);
	const hasWranglerJson = await exists(join(builder.root, "wrangler.jsonc"));
	const hasWranglerToml = await exists(join(builder.root, "wrangler.toml"));
	const existingWranglerSource = hasWranglerJson
		? await readText(join(builder.root, "wrangler.jsonc"))
		: null;
	const existingWrangler = existingWranglerSource
		? parseJsonc(existingWranglerSource)?.value
		: undefined;
	const existingEnvironments = Object.keys(record(existingWrangler?.env));
	const supportsDevDeploy =
		existingEnvironments.length === 0 || existingEnvironments.includes("dev");
	if (hasWranglerToml && !hasWranglerJson) {
		builder.conflict(
			capability,
			"wrangler.competing-config",
			"Existing wrangler.toml must be adopted explicitly; a competing wrangler.jsonc will not be created",
			"wrangler.toml",
		);
	} else
		await builder.json(
			capability,
			"wrangler.jsonc",
			(value) => {
				value.$schema ??= "node_modules/wrangler/config-schema.json";
				value.name ??= name;
				value.compatibility_date ??= "2026-09-21";
				const flags = Array.isArray(value.compatibility_flags)
					? value.compatibility_flags
					: [];
				if (!flags.includes("nodejs_compat")) flags.push("nodejs_compat");
				value.compatibility_flags = flags;
				value.main ??= "@tanstack/react-start/server-entry";
				const environments = record(value.env);
				if (Object.keys(environments).length === 0) {
					environments.dev = { name: `${name}-dev`, workers_dev: true };
				}
				value.env = environments;
				return value;
			},
			"Add missing Wrangler keys while preserving names, dates, vars, and environments",
		);
	await builder.json(
		capability,
		"package.json",
		(value) => {
			const scripts = record(value.scripts);
			scripts.deploy ??= "pnpm run deploy:prod";
			scripts["deploy:prod"] ??=
				"pnpm exec convex deploy && pnpm run build && wrangler deploy";
			if (supportsDevDeploy) {
				scripts["deploy:dev"] ??=
					"pnpm exec convex dev --once && pnpm run build:development && wrangler deploy --env dev";
			}
			value.scripts = scripts;
			return value;
		},
		"Add deployment scripts only for environments supported by this app",
	);
	if (!supportsDevDeploy) {
		builder.manualTask(
			capability,
			"baseline.deploy-environment",
			"Map the development deploy script to the app's existing Wrangler environment; the recipe preserved custom environment names",
			"review",
		);
	}
	await builder.json(
		capability,
		".claude/launch.json",
		(value) => {
			const configurations = Array.isArray(value.configurations)
				? value.configurations
				: [];
			if (
				!configurations.some((item) => record(item).name === "All (dev:watch)")
			) {
				configurations.push({
					name: "All (dev:watch)",
					runtimeExecutable: "pnpm",
					runtimeArgs: ["run", "dev:watch"],
					port: options.webPort ?? 3000,
				});
			}
			return { ...value, version: value.version ?? "0.0.1", configurations };
		},
		"Add the named local preview command",
	);
	for (const path of ["CLAUDE.md", "AGENTS.md"]) {
		const source = (await readText(join(builder.root, path))) ?? "";
		try {
			await builder.desired(
				capability,
				path,
				replaceManagedBlock(source, "managed", MANAGED_INSTRUCTIONS),
				"managed-range",
				"Merge the Appelent instruction pointer",
			);
		} catch {
			builder.conflict(
				capability,
				"instructions.markers",
				"Managed instruction markers are unbalanced",
				path,
			);
		}
	}
	builder.manualTask(
		capability,
		"baseline.cf-typegen",
		"Run the app's cf-typegen script and review generated Worker bindings",
		"runtime",
	);
}

async function baselinePreview(
	builder: PlanBuilder,
	options: RecipeOptions,
): Promise<void> {
	const capability = "baseline.preview";
	const metadataNames = [
		options.previewConvexSecret ?? "PREVIEW_CONVEX_DEPLOY_KEY",
		options.previewClerkVariable ?? "PREVIEW_VITE_CLERK_PUBLISHABLE_KEY",
		options.nodeAuthSecret ?? "NODE_AUTH_TOKEN",
		options.cloudflareTokenSecret ?? "CLOUDFLARE_API_TOKEN",
		options.cloudflareAccountSecret ?? "CLOUDFLARE_ACCOUNT_ID",
	];
	if (metadataNames.some((name) => !/^[A-Z][A-Z0-9_]*$/u.test(name))) {
		builder.conflict(
			capability,
			"workflow.metadata-name",
			"Workflow secret and variable names must be uppercase identifiers",
		);
		return;
	}
	if (!/^[A-Za-z0-9_:-]+$/u.test(options.seedCommand ?? "seed:seedPreview")) {
		builder.conflict(
			capability,
			"workflow.seed-command",
			"Preview seed command must be a Convex function identifier",
		);
		return;
	}
	const path = ".github/workflows/preview.yml";
	const existing = await readText(join(builder.root, path));
	if (existing !== null) {
		const required = [
			"--preview-create",
			"--cmd-url-env-var-name",
			"pull_request",
			"wrangler delete",
			"runs-on:",
		];
		if (required.some((part) => !existing.includes(part))) {
			builder.conflict(
				capability,
				"workflow.customized",
				"Existing preview workflow lacks required isolated deploy/build/cleanup structure",
				path,
			);
		}
	} else {
		const name = await appIdentity(builder, options);
		await builder.desired(
			capability,
			path,
			previewWorkflow({
				appName: name,
				seedCommand: options.seedCommand ?? "seed:seedPreview",
				convexSecret:
					options.previewConvexSecret ?? "PREVIEW_CONVEX_DEPLOY_KEY",
				clerkVariable:
					options.previewClerkVariable ?? "PREVIEW_VITE_CLERK_PUBLISHABLE_KEY",
				nodeAuthSecret: options.nodeAuthSecret ?? "NODE_AUTH_TOKEN",
				cloudflareTokenSecret:
					options.cloudflareTokenSecret ?? "CLOUDFLARE_API_TOKEN",
				cloudflareAccountSecret:
					options.cloudflareAccountSecret ?? "CLOUDFLARE_ACCOUNT_ID",
			}),
			"generated",
			"Create the isolated PR preview workflow",
		);
	}
	builder.manualTask(
		capability,
		"preview.env-routing",
		"Confirm secret/variable names and preview defaults against env.manifest.ts",
		"provider",
	);
	builder.manualTask(
		capability,
		"preview.convex-expiry",
		"Configure or document Convex preview expiry; the recipe only deletes the owned Worker",
		"provider",
	);
	builder.manualTask(
		capability,
		"preview.pilot",
		"Run one isolated PR preview pilot before treating delivery as ready",
		"runtime",
	);
}

async function baselineCi(
	builder: PlanBuilder,
	options: RecipeOptions,
): Promise<void> {
	const capability = "baseline.ci";
	const path = ".github/workflows/ci.yml";
	const existing = await readText(join(builder.root, path));
	if (existing === null) {
		const nodeAuthSecret = options.nodeAuthSecret ?? "NODE_AUTH_TOKEN";
		if (!/^[A-Z][A-Z0-9_]*$/u.test(nodeAuthSecret)) {
			builder.conflict(
				capability,
				"workflow.metadata-name",
				"Node registry secret name must be an uppercase identifier",
			);
			return;
		}
		await builder.desired(
			capability,
			path,
			CI_WORKFLOW.replace(
				"secrets.NODE_AUTH_TOKEN",
				`secrets.${nodeAuthSecret}`,
			),
			"generated",
			"Create baseline CI coverage",
		);
	} else if (
		![
			"pnpm install --frozen-lockfile",
			"pnpm typecheck",
			"pnpm test",
			"pnpm build",
		].every((part) => existing.includes(part))
	) {
		builder.conflict(
			capability,
			"workflow.customized",
			"Existing CI owns the gate but does not expose all required roles",
			path,
		);
	}
}

async function issueReporter(builder: PlanBuilder): Promise<void> {
	const capability = "baseline.issue-reporter";
	for (const [path, content] of [
		["src/lib/issue-reporter.ts", ISSUE_REPORTER_MODEL],
		["src/server/report-issue.ts", ISSUE_REPORTER_SERVER],
		["src/components/IssueReporter.tsx", ISSUE_REPORTER_COMPONENT],
	] as const) {
		const existing = await readText(join(builder.root, path));
		if (existing === null)
			await builder.desired(
				capability,
				path,
				content,
				"generated",
				"Create the fail-closed issue reporter boundary",
			);
		else if (
			!existing.includes(
				path.includes("server") ? "GITHUB_ISSUES_TOKEN" : "Issue",
			)
		) {
			builder.conflict(
				capability,
				"source.customized",
				"Existing issue reporter source has an unsupported contract",
				path,
			);
		}
	}
	builder.manualTask(
		capability,
		"reporter.auth",
		"Wire submitIssueToGitHub through the app's authenticated server-function boundary; it fails closed without a user id",
		"review",
	);
	builder.manualTask(
		capability,
		"reporter.mount",
		"Mount the app-owned reporter UI in the appropriate shell",
		"review",
	);
	builder.manualTask(
		capability,
		"reporter.tests",
		"Mock GitHub and test validation, auth rejection, network failure, and success",
		"runtime",
	);
}

async function mobileViewport(builder: PlanBuilder): Promise<void> {
	const capability = "baseline.mobile-viewport";
	const candidates = [
		"src/styles.css",
		"src/styles/globals.css",
		"src/index.css",
		"app/globals.css",
	];
	const present: string[] = [];
	for (const path of candidates)
		if (await exists(join(builder.root, path))) present.push(path);
	if (present.length !== 1) {
		builder.conflict(
			capability,
			"css.entry",
			present.length === 0
				? "No supported global CSS entry was found"
				: "Multiple possible global CSS entries require an explicit choice",
		);
		return;
	}
	const path = present[0] as string;
	const source = (await readText(join(builder.root, path))) ?? "";
	if (!source.includes("-webkit-touch-callout")) {
		await builder.desired(
			capability,
			path,
			`${source.trimEnd()}\n\n${MOBILE_VIEWPORT_CSS}`,
			"managed-range",
			"Add the scoped iOS input-size rule",
		);
	}
	if (/(?:user-scalable\s*=\s*no|maximum-scale\s*=\s*1)/u.test(source)) {
		builder.conflict(
			capability,
			"viewport.accessibility",
			"Remove the pinch-zoom restriction before claiming this capability",
			path,
		);
	}
	builder.manualTask(
		capability,
		"viewport.browser",
		"Verify input focus and pinch zoom in iOS Safari",
		"browser",
	);
}

async function pwa(
	builder: PlanBuilder,
	options: RecipeOptions,
): Promise<void> {
	const capability = "baseline.pwa";
	const icons = [
		"public/pwa-192x192.png",
		"public/pwa-512x512.png",
		"public/maskable-icon-512x512.png",
		"public/apple-touch-icon.png",
	];
	const missing: string[] = [];
	for (const path of icons)
		if (!(await exists(join(builder.root, path)))) missing.push(path);
	if (missing.length > 0) {
		builder.conflict(
			capability,
			"pwa.artwork",
			`Production artwork is required: ${missing.join(", ")}`,
		);
		return;
	}
	const name = await appIdentity(builder, options);
	await builder.desired(
		capability,
		"public/manifest.webmanifest",
		webManifest(name),
		"generated",
		"Create the static web manifest",
	);
	await builder.desired(
		capability,
		"scripts/generate-sw.mjs",
		GENERATE_SW,
		"generated",
		"Create the Workbox post-build generator",
	);
	await builder.desired(
		capability,
		"src/components/PwaRegistration.tsx",
		PWA_REGISTRATION,
		"generated",
		"Create client-only service-worker registration",
	);
	await builder.json(
		capability,
		"package.json",
		(value) => {
			const scripts = record(value.scripts);
			for (const name of ["build", "build:development"]) {
				const command = scripts[name];
				if (typeof command === "string" && !command.includes("generate-sw.mjs"))
					scripts[name] = `${command} && node scripts/generate-sw.mjs`;
			}
			value.scripts = scripts;
			const devDependencies = record(value.devDependencies);
			devDependencies["workbox-build"] ??= "7.4.1";
			value.devDependencies = devDependencies;
			return value;
		},
		"Append service-worker generation without replacing the build chain",
	);
	const rootPath = "src/routes/__root.tsx";
	const root = await readText(join(builder.root, rootPath));
	if (!root)
		builder.conflict(
			capability,
			"pwa.root",
			"A supported TanStack root route is required",
			rootPath,
		);
	else if (
		!root.includes("navigator.serviceWorker.register") &&
		!root.includes("<PwaRegistration")
	) {
		if (normalizeText(root) === normalizeText(STARTER_ROOT_ROUTE)) {
			const next = root
				.replace(
					'import styles from "../styles.css?url";',
					'import styles from "../styles.css?url";\nimport { PwaRegistration } from "../components/PwaRegistration";',
				)
				.replace(
					'links: [{ rel: "stylesheet", href: styles }]',
					'links: [{ rel: "stylesheet", href: styles }, { rel: "manifest", href: "/manifest.webmanifest" }, { rel: "apple-touch-icon", href: "/apple-touch-icon.png" }]',
				)
				.replace("<body>", "<body>\n\t\t\t\t<PwaRegistration />");
			await builder.desired(
				capability,
				rootPath,
				next,
				"managed-range",
				"Wire manifest links and client-only registration into the owned starter root",
			);
		} else
			builder.conflict(
				capability,
				"pwa.root-shape",
				"Root route wiring is customized; mount PwaRegistration and manifest links manually",
				rootPath,
			);
	}
	builder.manualTask(
		capability,
		"pwa.build",
		"Run the real app build and confirm dist/client/sw.js and manifest.webmanifest",
		"runtime",
	);
	builder.manualTask(
		capability,
		"pwa.browser",
		"Verify installation and confirm API/Convex traffic is absent from service-worker caches",
		"browser",
	);
}

async function uiHygiene(builder: PlanBuilder): Promise<void> {
	const capability = "baseline.ui-hygiene";
	await builder.json(
		capability,
		"package.json",
		(value) => {
			const dependencies = record(value.dependencies);
			dependencies["@base-ui/react"] ??= "1.6.0";
			value.dependencies = dependencies;
			const devDependencies = record(value.devDependencies);
			devDependencies["@testing-library/react"] ??= "16.3.0";
			devDependencies.jsdom ??= "29.1.1";
			value.devDependencies = devDependencies;
			return value;
		},
		"Add the pinned accessible primitive dependency",
	);
	for (const [path, content] of [
		["src/components/ui/skeleton.tsx", SKELETON_COMPONENT],
		["src/components/ui/empty-state.tsx", EMPTY_STATE_COMPONENT],
		["src/components/ui/toast.tsx", TOAST_COMPONENT],
		["src/components/ui/confirm-dialog.tsx", CONFIRM_COMPONENT],
		["src/components/ui/RouteErrorFallback.tsx", ROUTE_ERROR_COMPONENT],
		["src/components/ui/ui-hygiene.test.tsx", UI_HYGIENE_TEST],
	] as const) {
		if (!(await exists(join(builder.root, path))))
			await builder.desired(
				capability,
				path,
				content,
				"generated",
				"Create an app-owned UI hygiene primitive",
			);
	}
	builder.manualTask(
		capability,
		"ui.root",
		"Mount toast/confirm providers and the route error boundary in the app's existing root",
		"review",
	);
	builder.manualTask(
		capability,
		"ui.retrofit",
		"Review existing confirm, notification, loading, empty, and error mechanisms before bounded retrofit",
		"review",
	);
	builder.manualTask(
		capability,
		"ui.visual",
		"Complete browser/device and accessibility review; configured primitives do not prove screen quality",
		"browser",
	);
}

function mergeEas(value: JsonRecord): JsonRecord {
	const build = record(value.build);
	build.development = {
		developmentClient: true,
		distribution: "internal",
		channel: "development",
		environment: "development",
		...record(build.development),
	};
	build.preview = {
		channel: "preview",
		environment: "preview",
		...record(build.preview),
	};
	build.production = {
		channel: "production",
		environment: "production",
		...record(build.production),
	};
	return {
		...value,
		cli: {
			version: ">=16.32.0",
			appVersionSource: "remote",
			...record(value.cli),
		},
		build,
		submit: { production: {}, ...record(value.submit) },
	};
}

async function mobileFoundation(
	builder: PlanBuilder,
	options: RecipeOptions,
): Promise<void> {
	const capability = "mobile.foundation";
	const mobilePath = options.mobilePath ?? "apps/mobile";
	const appName = await appIdentity(builder, options);
	const prefix = (path: string) => `${mobilePath}/${path}`;
	const nodeAuthSecret = options.nodeAuthSecret ?? "NODE_AUTH_TOKEN";
	if (!/^[A-Z][A-Z0-9_]*$/u.test(nodeAuthSecret)) {
		builder.conflict(
			capability,
			"workflow.metadata-name",
			"Node registry secret name must be an uppercase identifier",
		);
		return;
	}
	for (const config of [
		"app.config.ts",
		"app.config.js",
		"app.config.mjs",
		"app.config.cjs",
	]) {
		if (await exists(join(builder.root, prefix(config)))) {
			builder.conflict(
				capability,
				"mobile.dynamic-config",
				"Adopt the existing dynamic Expo configuration explicitly; the recipe will not create a competing app.json",
				prefix(config),
			);
			return;
		}
	}
	const mobilePackage = JSON.parse(mobilePackageJson(appName)) as JsonRecord;
	const mobileDependencies = record(mobilePackage.dependencies);
	const corePackageName =
		Object.keys(mobileDependencies).find(
			(name) => name.startsWith("@") && name.endsWith("/core"),
		) ?? "@app/core";
	if (!(await exists(join(builder.root, prefix("package.json"))))) {
		await builder.desired(
			capability,
			prefix("package.json"),
			mobilePackageJson(appName),
			"generated",
			"Create the pinned Expo package",
		);
		await builder.desired(
			capability,
			prefix("app.json"),
			mobileAppJson(appName),
			"generated",
			"Create the Expo app declaration",
		);
		await builder.desired(
			capability,
			prefix("eas.json"),
			EAS_JSON,
			"generated",
			"Create EAS development, preview, and production profiles",
		);
		await builder.desired(
			capability,
			prefix("app/_layout.tsx"),
			MOBILE_LAYOUT,
			"generated",
			"Create Clerk and safe-area provider wiring",
		);
		await builder.desired(
			capability,
			prefix("app/index.tsx"),
			MOBILE_INDEX,
			"generated",
			"Create the initial app-owned route",
		);
		await builder.desired(
			capability,
			prefix("tsconfig.json"),
			MOBILE_TSCONFIG,
			"generated",
			"Create native TypeScript configuration",
		);
		await builder.desired(
			capability,
			prefix("scripts/eas-build-pre-install.mjs"),
			EAS_BUILD_PRE_INSTALL,
			"generated",
			"Configure authenticated private-package installation in EAS builds",
		);
	} else {
		await builder.json(
			capability,
			prefix("package.json"),
			(value) => {
				const scripts = record(value.scripts);
				for (const [name, command] of Object.entries(
					record(record(JSON.parse(mobilePackageJson(appName))).scripts),
				))
					scripts[name] ??= command;
				value.scripts = scripts;
				return value;
			},
			"Merge missing Expo scripts while preserving dependency compatibility",
		);
		await builder.json(
			capability,
			prefix("app.json"),
			(value) => {
				const expo = record(value.expo);
				expo.scheme ??= expo.slug;
				const plugins = Array.isArray(expo.plugins) ? expo.plugins : [];
				for (const plugin of ["expo-router", "expo-splash-screen"]) {
					const configured = plugins.some(
						(entry) =>
							entry === plugin || (Array.isArray(entry) && entry[0] === plugin),
					);
					if (!configured) plugins.push(plugin);
				}
				expo.plugins = plugins;
				return { ...value, expo };
			},
			"Add missing Expo Router/splash wiring while preserving identity",
		);
		await builder.json(
			capability,
			prefix("eas.json"),
			mergeEas,
			"Merge EAS profiles while preserving project identities",
		);
	}
	if (!(await exists(join(builder.root, "packages/core/package.json")))) {
		await builder.desired(
			capability,
			"packages/core/package.json",
			corePackageJson(corePackageName),
			"generated",
			"Create the source-compatible core workspace package",
		);
		await builder.desired(
			capability,
			"packages/core/src/index.ts",
			CORE_INDEX,
			"generated",
			"Create the empty core public entry",
		);
		await builder.desired(
			capability,
			"packages/core/tsconfig.json",
			CORE_TSCONFIG,
			"generated",
			"Create the core TypeScript configuration",
		);
	}
	const workspacePath = "pnpm-workspace.yaml";
	const workspaceSource =
		(await readText(join(builder.root, workspacePath))) ?? "";
	const workspace = mergeTopLevelYamlList(workspaceSource, "packages", [
		"apps/*",
		"packages/*",
	]);
	if (workspace === null)
		builder.conflict(
			capability,
			"yaml.unsupported",
			"Cannot conservatively add workspace package globs",
			workspacePath,
		);
	else
		await builder.desired(
			capability,
			workspacePath,
			workspace,
			"managed-keys",
			"Declare mobile/core workspaces",
		);
	const ciPath = ".github/workflows/mobile-ci.yml";
	if (!(await exists(join(builder.root, ciPath))))
		await builder.desired(
			capability,
			ciPath,
			MOBILE_CI_WORKFLOW.replaceAll("apps/mobile", mobilePath).replace(
				"secrets.NODE_AUTH_TOKEN",
				`secrets.${nodeAuthSecret}`,
			),
			"generated",
			"Create explicit mobile CI coverage",
		);
	builder.manualTask(
		capability,
		"mobile.identifiers",
		"Replace generated example bundle/package identifiers or confirm preserved existing identifiers and EAS project ID",
		"review",
	);
	builder.manualTask(
		capability,
		"mobile.backend",
		"Connect Expo public environment placements to the workspace-prepared backend",
		"provider",
	);
	builder.manualTask(
		capability,
		"mobile.device",
		"Verify auth, navigation, safe areas, splash, and physical-device reachability in a dev client",
		"device",
	);
}

async function mobileRelease(
	builder: PlanBuilder,
	options: RecipeOptions,
): Promise<void> {
	const capability = "mobile.release";
	const mobilePath = options.mobilePath ?? "apps/mobile";
	const easPath = `${mobilePath}/eas.json`;
	const packagePath = `${mobilePath}/package.json`;
	if (!(await exists(join(builder.root, packagePath)))) {
		builder.conflict(
			capability,
			"mobile.missing",
			"Apply mobile.foundation before mobile.release",
			packagePath,
		);
		return;
	}
	await builder.json(
		capability,
		easPath,
		mergeEas,
		"Align EAS profiles, environments, and channels",
	);
	await builder.json(
		capability,
		packagePath,
		(value) => {
			const scripts = record(value.scripts);
			scripts["build:internal"] ??=
				"eas build --platform all --profile development";
			value.scripts = scripts;
			return value;
		},
		"Add an explicit internal-build command without publishing an update",
	);
	builder.manualTask(
		capability,
		"release.ota-guard",
		"Wire the explicit native OTA compatibility evidence check before adding any EAS update command",
		"review",
	);
	builder.manualTask(
		capability,
		"release.runtime",
		"Check runtime-version compatibility and create a native build when required",
		"provider",
	);
	builder.manualTask(
		capability,
		"release.internal",
		"Verify an internal build before any production update, build, or submission",
		"device",
	);
	builder.manualTask(
		capability,
		"release.acceptance",
		"Record device acceptance for locales, states, keyboard, safe areas, accessibility sizing, and changed interactions",
		"device",
	);
	builder.manualTask(
		capability,
		"release.store",
		"Complete signing, store-account, submission, and production approval separately",
		"provider",
	);
}

const PLANNERS: Record<
	Exclude<RecipeCapabilityId, "baseline.web">,
	(builder: PlanBuilder, options: RecipeOptions) => Promise<void>
> = {
	"baseline.config": baselineConfig,
	"baseline.preview": baselinePreview,
	"baseline.ci": baselineCi,
	"baseline.issue-reporter": issueReporter,
	"baseline.mobile-viewport": mobileViewport,
	"baseline.pwa": pwa,
	"baseline.ui-hygiene": uiHygiene,
	"mobile.foundation": mobileFoundation,
	"mobile.release": mobileRelease,
};

export async function planRecipes(
	root: string,
	capabilities: readonly RecipeCapabilityId[],
	options: RecipeOptions = {},
): Promise<RecipePlan> {
	const canonicalRoot = resolve(root);
	const expanded = expandCapabilities(capabilities);
	const builder = new PlanBuilder(canonicalRoot);
	for (const capability of expanded) {
		const planner =
			PLANNERS[capability as Exclude<RecipeCapabilityId, "baseline.web">];
		await planner(builder, options);
	}
	return {
		schemaVersion: 1,
		root: canonicalRoot,
		capabilities: expanded,
		operations: builder.operations,
		conflicts: builder.conflicts,
		warnings: builder.warnings,
		manual: builder.manual,
	};
}

export const detectRecipes = planRecipes;

export async function verifyRecipes(
	root: string,
	capabilities: readonly RecipeCapabilityId[],
	options: RecipeOptions = {},
): Promise<RecipeVerification> {
	const plan = await planRecipes(root, capabilities, options);
	return {
		capabilities: plan.capabilities,
		configured: plan.operations.length === 0 && plan.conflicts.length === 0,
		checks: plan.capabilities.map((capability) => {
			const conflicts = plan.conflicts.filter(
				(finding) => finding.capability === capability,
			);
			const operations = plan.operations.filter(
				(operation) => operation.capability === capability,
			);
			return conflicts.length > 0 || operations.length > 0
				? {
						id: `recipe.${capability}`,
						capability,
						status: "fail" as const,
						message:
							conflicts[0]?.message ??
							`${operations.length} configuration operation(s) remain`,
						path: conflicts[0]?.path,
					}
				: {
						id: `recipe.${capability}`,
						capability,
						status: "pass" as const,
						message: "Configured files match this recipe revision",
					};
		}),
		manual: plan.manual,
	};
}

async function readReceipt(root: string): Promise<RecipeReceipt> {
	const path = await assertSafeRecipePath(root, RECIPE_RECEIPT_PATH);
	const source = await readText(path);
	if (source === null) return { schemaVersion: 1, capabilities: {} };
	const parsed = parseJsonc(source);
	if (
		parsed?.value.schemaVersion !== 1 ||
		!parsed.value.capabilities ||
		typeof parsed.value.capabilities !== "object" ||
		Array.isArray(parsed.value.capabilities)
	)
		throw new Error("Invalid recipe receipt");
	for (const value of Object.values(parsed.value.capabilities)) {
		if (!value || typeof value !== "object" || Array.isArray(value))
			throw new Error("Invalid recipe receipt");
		const item = value as Record<string, unknown>;
		if (
			!Array.isArray(item.files) ||
			item.files.some((path) => typeof path !== "string") ||
			!Array.isArray(item.manual) ||
			item.manual.some((id) => typeof id !== "string")
		)
			throw new Error("Invalid recipe receipt");
		if (
			item.digests !== undefined &&
			(!item.digests ||
				typeof item.digests !== "object" ||
				Array.isArray(item.digests) ||
				Object.values(item.digests).some(
					(digest) =>
						typeof digest !== "string" || !/^[a-f0-9]{64}$/u.test(digest),
				))
		)
			throw new Error("Invalid recipe receipt");
	}
	return parsed.value as RecipeReceipt;
}

async function recordReceipt(root: string, plan: RecipePlan): Promise<void> {
	const receipt = await readReceipt(root);
	for (const capability of plan.capabilities) {
		const descriptor = recipeCapability(capability);
		const previous = receipt.capabilities[capability];
		const operations = plan.operations.filter(
			(operation) => operation.capability === capability,
		);
		const digests = { ...previous?.digests };
		for (const operation of operations)
			digests[operation.path] = contentDigest(operation.content);
		receipt.capabilities[capability] = {
			...previous,
			revision: descriptor.revision,
			status: "configured",
			files: [
				...new Set([
					...(previous?.files ?? []),
					...operations.map((operation) => operation.path),
				]),
			].sort(),
			digests,
			manual: plan.manual
				.filter((task) => task.capability === capability)
				.map((task) => task.id)
				.sort(),
		};
	}
	await atomicWrite(root, RECIPE_RECEIPT_PATH, renderJson(receipt));
}

export async function applyRecipePlan(
	plan: RecipePlan,
	options: RecipeOptions = {},
): Promise<RecipeVerification> {
	if (plan.conflicts.length > 0)
		throw new Error("Recipe plan contains conflicts");
	const lock = await assertSafeRecipePath(plan.root, ".appelent/recipes.lock");
	await mkdir(dirname(lock), { recursive: true });
	const handle = await open(lock, "wx", 0o600);
	try {
		await handle.writeFile(
			JSON.stringify({ pid: process.pid, createdAt: new Date().toISOString() }),
		);
		await readReceipt(plan.root);
		// Validate every snapshot and destination before touching the first file.
		for (const operation of plan.operations) {
			const path = await assertSafeRecipePath(plan.root, operation.path);
			const current = await readText(path);
			if (
				(current === null ? null : contentDigest(current)) !==
				operation.expectedDigest
			)
				throw new Error(`Recipe plan is stale for ${operation.path}`);
		}
		for (const operation of plan.operations)
			await atomicWrite(plan.root, operation.path, operation.content);
		const verification = await verifyRecipes(
			plan.root,
			plan.capabilities,
			options,
		);
		if (verification.configured) await recordReceipt(plan.root, plan);
		return verification;
	} finally {
		await handle.close();
		await rm(lock, { force: true });
	}
}

export async function planOwnedStarter(
	root: string,
	appName: string,
): Promise<RecipePlan> {
	const canonicalRoot = resolve(root);
	if (
		(await exists(canonicalRoot)) &&
		(await readdir(canonicalRoot)).length > 0
	) {
		return {
			schemaVersion: 1,
			root: canonicalRoot,
			capabilities: [],
			operations: [],
			conflicts: [
				{ code: "starter.not-empty", message: "Create target must be empty" },
			],
			warnings: [],
			manual: [],
		};
	}
	const capability = "baseline.config";
	const files = [
		["package.json", starterPackageJson(appName)],
		["tsconfig.json", STARTER_TSCONFIG],
		["vite.config.ts", STARTER_VITE_CONFIG],
		["vitest.config.ts", STARTER_VITEST_CONFIG],
		["src/router.tsx", STARTER_ROUTER],
		["src/lib/providers.tsx", STARTER_PROVIDERS],
		["src/lib/starter.test.ts", STARTER_TEST],
		["src/routes/__root.tsx", STARTER_ROOT_ROUTE],
		["src/routes/index.tsx", STARTER_INDEX_ROUTE],
		["src/styles.css", STARTER_STYLES],
		["convex/schema.ts", STARTER_CONVEX_SCHEMA],
		["convex/auth.config.ts", STARTER_CONVEX_AUTH],
		["env.manifest.ts", STARTER_ENV_MANIFEST],
		[
			"appelent.json",
			renderJson({
				schemaVersion: 1,
				features: {},
				targets: {
					web: {
						path: ".",
						kind: "web",
						scripts: { build: "build", test: "test", check: "check" },
					},
				},
			}),
		],
		[
			".gitignore",
			"node_modules/\ndist/\n.env\n.env.*\n!.env.example\n.appelent/recipes.lock",
		],
	] as const;
	const operations: RecipeOperation[] = files.map(([path, content]) => ({
		id: `starter:${path}`,
		capability,
		path,
		kind: "create",
		ownership: "generated",
		description: "Create the pinned owned starter",
		content: normalizeText(content),
		expectedDigest: null,
	}));
	return {
		schemaVersion: 1,
		root: canonicalRoot,
		capabilities: [],
		operations,
		conflicts: [],
		warnings: [],
		manual: [
			{
				id: "starter.providers",
				capability,
				evidence: "provider",
				message:
					"Configure Clerk, Convex, Cloudflare, and the nonsecret environment source reference before runtime verification",
			},
		],
	};
}
