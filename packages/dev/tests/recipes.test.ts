import {
	access,
	mkdir,
	mkdtemp,
	readFile,
	rm,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
	applyRecipePlan,
	planOwnedStarter,
	planRecipes,
	RECIPE_CAPABILITIES,
	runRecipeCli,
	verifyRecipes,
} from "../src/recipes/index";

const temporary: string[] = [];

async function fixture(): Promise<string> {
	const root = await mkdtemp(join(tmpdir(), "appelent recipe "));
	temporary.push(root);
	await writeFile(
		join(root, "package.json"),
		JSON.stringify({
			name: "fixture-app",
			private: true,
			type: "module",
			internalMetadata: "must-never-appear-in-plan-output",
			scripts: { dev: "vite dev --host --port 4321", build: "vite build" },
			dependencies: { "@tanstack/react-start": "1.168.27" },
			devDependencies: { vite: "8.1.4" },
		}),
	);
	await writeFile(
		join(root, "pnpm-workspace.yaml"),
		[
			"packages:",
			'  - "apps/*"',
			'  - "packages/*"',
			"allowBuilds:",
			"  esbuild: true",
			"minimumReleaseAge: 4320",
			"minimumReleaseAgeExclude:",
			'  - "@appelent/*"',
			"",
		].join("\n"),
	);
	await mkdir(join(root, "src"));
	await writeFile(join(root, "src", "styles.css"), "body { margin: 0; }\n");
	return root;
}

function capture() {
	const stdout: string[] = [];
	const stderr: string[] = [];
	return {
		stdout,
		stderr,
		io: {
			writeOut: (value: string) => stdout.push(value),
			writeErr: (value: string) => stderr.push(value),
		},
	};
}

async function missing(path: string): Promise<boolean> {
	try {
		await access(path);
		return false;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
		throw error;
	}
}

afterEach(async () => {
	await Promise.all(
		temporary
			.splice(0)
			.map((path) => rm(path, { recursive: true, force: true })),
	);
});

describe("recipe catalog and CLI", () => {
	it("exposes the named web and opt-in mobile capabilities", () => {
		expect(RECIPE_CAPABILITIES.map((capability) => capability.id)).toEqual([
			"baseline.config",
			"baseline.preview",
			"baseline.ci",
			"baseline.issue-reporter",
			"baseline.mobile-viewport",
			"baseline.pwa",
			"baseline.ui-hygiene",
			"baseline.web",
			"mobile.foundation",
			"mobile.release",
		]);
		expect(
			RECIPE_CAPABILITIES.filter((capability) =>
				capability.id.startsWith("mobile."),
			).every((capability) => !capability.defaultForWeb),
		).toBe(true);
	});

	it.each([
		"capabilities",
		"recipe",
		"create",
		"adopt",
		"add",
		"upgrade",
	] as const)("returns JSON help for %s", async (command) => {
		const root = await fixture();
		const output = capture();
		const result = await runRecipeCli(command, ["--help", "--json"], {
			root,
			io: output.io,
		});
		expect(result.exitCode).toBe(0);
		expect(JSON.parse(output.stdout.join(""))).toMatchObject({
			ok: true,
			exitCode: 0,
		});
	});

	it("keeps plan JSON metadata-only and leaves the project untouched", async () => {
		const root = await fixture();
		const before = await readFile(join(root, "package.json"), "utf8");
		const output = capture();
		const result = await runRecipeCli(
			"recipe",
			["plan", "baseline.config", "--json"],
			{ root, io: output.io },
		);
		const rendered = output.stdout.join("");
		expect(result.exitCode).toBe(0);
		expect(rendered).not.toContain("must-never-appear-in-plan-output");
		expect(rendered).not.toContain('"content"');
		expect(await readFile(join(root, "package.json"), "utf8")).toBe(before);
		expect(await missing(join(root, ".appelent"))).toBe(true);
	});
});

describe("baseline recipes", () => {
	it("applies config, preserves custom values, verifies, and repeats as a no-op", async () => {
		const root = await fixture();
		await writeFile(
			join(root, "wrangler.jsonc"),
			JSON.stringify({
				name: "fixture-custom",
				compatibility_date: "2026-01-02",
				main: "@tanstack/react-start/server-entry",
				env: { staging: { name: "fixture-staging" } },
				custom: { retained: true },
			}),
		);
		const plan = await planRecipes(root, ["baseline.config"]);
		expect(plan.conflicts).toEqual([]);
		const verification = await applyRecipePlan(plan);
		expect(verification.configured).toBe(true);

		const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
		expect(pkg.scripts.dev).toBe("vite dev --host --port 4321");
		expect(pkg.internalMetadata).toBe("must-never-appear-in-plan-output");
		const wrangler = JSON.parse(
			await readFile(join(root, "wrangler.jsonc"), "utf8"),
		);
		expect(wrangler.name).toBe("fixture-custom");
		expect(wrangler.compatibility_date).toBe("2026-01-02");
		expect(wrangler.env).toEqual({ staging: { name: "fixture-staging" } });
		expect(wrangler.custom).toEqual({ retained: true });
		const workspace = await readFile(join(root, "pnpm-workspace.yaml"), "utf8");
		expect(workspace).toContain(
			"allowBuilds:\nesbuild: true".replace("\nesbuild", "\n  esbuild"),
		);

		expect((await planRecipes(root, ["baseline.config"])).operations).toEqual(
			[],
		);
		expect((await verifyRecipes(root, ["baseline.config"])).configured).toBe(
			true,
		);
		const receipt = JSON.parse(
			await readFile(join(root, ".appelent", "recipes.json"), "utf8"),
		);
		expect(receipt.capabilities["baseline.config"]).toMatchObject({
			revision: 1,
			status: "configured",
		});
	});

	it("surfaces commented JSONC and competing Wrangler configuration as conflicts", async () => {
		const root = await fixture();
		await writeFile(join(root, ".vscode.json"), "{}\n");
		await writeFile(join(root, "wrangler.toml"), 'name = "custom"\n');
		await writeFile(
			join(root, "package.json"),
			'{\n  // app-owned comment\n  "name": "fixture-app",\n  "private": true\n}\n',
		);
		const plan = await planRecipes(root, ["baseline.config"]);
		expect(plan.conflicts.map((finding) => finding.code)).toEqual(
			expect.arrayContaining(["json.comments", "wrangler.competing-config"]),
		);
		expect(await missing(join(root, ".appelent", "recipes.json"))).toBe(true);
	});

	it("generates a complete configurable preview workflow and names retained provider work", async () => {
		const root = await fixture();
		const plan = await planRecipes(root, ["baseline.preview"], {
			seedCommand: "seed:preview",
			previewConvexSecret: "APP_PREVIEW_CONVEX_KEY",
			previewClerkVariable: "APP_PREVIEW_CLERK_KEY",
			nodeAuthSecret: "PACKAGES_TOKEN",
		});
		expect(plan.conflicts).toEqual([]);
		const workflow = plan.operations.find(
			(operation) => operation.path === ".github/workflows/preview.yml",
		)?.content;
		expect(workflow).toContain("runs-on: ubuntu-latest");
		expect(workflow).toContain("--preview-create");
		expect(workflow).toContain("--cmd-url-env-var-name CONVEX_URL");
		expect(workflow).toContain("--preview-run seed:preview");
		expect(workflow).toContain("secrets.APP_PREVIEW_CONVEX_KEY");
		expect(workflow).toContain("secrets.PACKAGES_TOKEN");
		expect(workflow).toContain("wrangler delete --force");
		expect(plan.manual.map((task) => task.id)).toContain(
			"preview.convex-expiry",
		);
	});

	it("adds the iOS input rule without blocking pinch zoom", async () => {
		const root = await fixture();
		const plan = await planRecipes(root, ["baseline.mobile-viewport"]);
		expect(plan.conflicts).toEqual([]);
		await applyRecipePlan(plan);
		const styles = await readFile(join(root, "src", "styles.css"), "utf8");
		expect(styles).toContain("@supports (-webkit-touch-callout: none)");
		expect(styles).not.toMatch(/user-scalable|maximum-scale/u);
		expect(
			(await planRecipes(root, ["baseline.mobile-viewport"])).operations,
		).toEqual([]);
	});

	it("keeps a custom PWA source shape app-owned", async () => {
		const root = await fixture();
		await mkdir(join(root, "public"));
		for (const icon of [
			"pwa-192x192.png",
			"pwa-512x512.png",
			"maskable-icon-512x512.png",
			"apple-touch-icon.png",
		])
			await writeFile(join(root, "public", icon), "synthetic image fixture");
		await mkdir(join(root, "scripts"));
		await writeFile(
			join(root, "scripts", "generate-sw.mjs"),
			"// app-owned custom worker\n",
		);
		const plan = await planRecipes(root, ["baseline.pwa"]);
		expect(plan.conflicts.length).toBeGreaterThan(0);
		expect(
			await readFile(join(root, "scripts", "generate-sw.mjs"), "utf8"),
		).toBe("// app-owned custom worker\n");
	});

	it("applies a fresh mobile foundation idempotently", async () => {
		const root = await fixture();
		const first = await planRecipes(root, ["mobile.foundation"]);
		expect(first.conflicts).toEqual([]);
		const verification = await applyRecipePlan(first);
		expect(verification.configured).toBe(true);
		const second = await planRecipes(root, ["mobile.foundation"]);
		expect(second.conflicts).toEqual([]);
		expect(second.operations).toEqual([]);
	});

	it("refuses a competing Expo app.json for dynamic config", async () => {
		const root = await fixture();
		await mkdir(join(root, "apps", "mobile"), { recursive: true });
		await writeFile(
			join(root, "apps", "mobile", "app.config.ts"),
			"export default {};",
		);
		const plan = await planRecipes(root, ["mobile.foundation"]);
		expect(plan.operations).toEqual([]);
		expect(plan.conflicts).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ code: "mobile.dynamic-config" }),
			]),
		);
	});

	it("preserves configured Expo plugin tuples without adding duplicate strings", async () => {
		const root = await fixture();
		const mobile = join(root, "apps", "mobile");
		await mkdir(mobile, { recursive: true });
		await writeFile(
			join(mobile, "package.json"),
			JSON.stringify({ name: "@fixture/mobile", scripts: {} }),
		);
		await writeFile(
			join(mobile, "app.json"),
			JSON.stringify({
				expo: {
					slug: "fixture",
					scheme: "fixture",
					plugins: [
						["expo-router", { root: "./app" }],
						["expo-splash-screen", { image: "./splash.png" }],
					],
				},
			}),
		);
		await writeFile(join(mobile, "eas.json"), JSON.stringify({ build: {} }));
		const plan = await planRecipes(root, ["mobile.foundation"]);
		const app = plan.operations.find(
			(operation) => operation.path === "apps/mobile/app.json",
		);
		expect(app).toBeUndefined();
	});

	it("wires PWA support into the formatted owned starter root", async () => {
		const root = await mkdtemp(join(tmpdir(), "appelent pwa starter "));
		temporary.push(root);
		await applyRecipePlan(await planOwnedStarter(root, "Example App"));
		await mkdir(join(root, "public"));
		for (const icon of [
			"pwa-192x192.png",
			"pwa-512x512.png",
			"maskable-icon-512x512.png",
			"apple-touch-icon.png",
		])
			await writeFile(join(root, "public", icon), "synthetic image fixture");
		const plan = await planRecipes(root, ["baseline.pwa"]);
		expect(plan.conflicts).toEqual([]);
		const rootOperation = plan.operations.find(
			(operation) => operation.path === "src/routes/__root.tsx",
		);
		expect(rootOperation?.content).toContain("<PwaRegistration />");
		expect(rootOperation?.content).toContain('rel: "manifest"');
	});

	it("scaffolds a fail-closed reporter boundary with explicit integration work", async () => {
		const root = await fixture();
		const plan = await planRecipes(root, ["baseline.issue-reporter"]);
		expect(plan.conflicts).toEqual([]);
		const server = plan.operations.find(
			(operation) => operation.path === "src/server/report-issue.ts",
		)?.content;
		expect(server).toContain("Authentication required");
		expect(server).toContain("authenticatedUserId");
		expect(server).toContain("GitHub could not be reached");
		expect(plan.manual.map((task) => task.id)).toEqual(
			expect.arrayContaining([
				"reporter.auth",
				"reporter.mount",
				"reporter.tests",
			]),
		);
	});
});

describe("owned starter", () => {
	it("plans a pinned starter for a missing directory without creating it", async () => {
		const parent = await mkdtemp(join(tmpdir(), "appelent create "));
		temporary.push(parent);
		const target = join(parent, "new-app");
		const plan = await planOwnedStarter(target, "Example App");
		expect(plan.conflicts).toEqual([]);
		expect(plan.operations.map((operation) => operation.path)).toEqual(
			expect.arrayContaining([
				"package.json",
				"vite.config.ts",
				"vitest.config.ts",
				"env.manifest.ts",
				"src/lib/providers.tsx",
				"src/lib/starter.test.ts",
			]),
		);
		expect(await missing(target)).toBe(true);
	});

	it("creates the pinned starter with safe defaults and honest opt-in tasks", async () => {
		const parent = await mkdtemp(join(tmpdir(), "appelent create apply "));
		temporary.push(parent);
		const output = capture();
		const result = await runRecipeCli(
			"create",
			["new-app", "--name", "Example App", "--json"],
			{ root: parent, io: output.io },
		);
		expect(result.exitCode).toBe(0);
		const response = JSON.parse(output.stdout.join(""));
		expect(response.result.configured).toBe(true);
		expect(response.result.manual).toEqual(
			expect.arrayContaining([
				expect.objectContaining({ id: "starter.providers" }),
				expect.objectContaining({ id: "create.preview-opt-in" }),
				expect.objectContaining({ id: "create.reporter-opt-in" }),
				expect.objectContaining({ id: "create.pwa-opt-in" }),
			]),
		);
		const target = join(parent, "new-app");
		expect(
			JSON.parse(await readFile(join(target, "package.json"), "utf8")),
		).toMatchObject({
			private: true,
			packageManager: "pnpm@11.8.0",
		});
		expect(await readFile(join(target, "env.manifest.ts"), "utf8")).toContain(
			"ENV_CONFIG",
		);
		const gitignore = await readFile(join(target, ".gitignore"), "utf8");
		expect(gitignore).toContain(".appelent/recipes.lock");
		expect(gitignore).not.toContain(".appelent/recipes.json");
		expect(
			JSON.parse(
				await readFile(join(target, ".appelent", "recipes.json"), "utf8"),
			).capabilities,
		).toMatchObject({
			"baseline.config": { status: "configured" },
			"baseline.ci": { status: "configured" },
			"baseline.mobile-viewport": { status: "configured" },
			"baseline.ui-hygiene": { status: "configured" },
		});
	});
});
