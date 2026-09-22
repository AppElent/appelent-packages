import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { applyRecipePlan, planRecipes } from "../src/recipes/engine";
import { contentDigest } from "../src/recipes/files";
import { STARTER_ROOT_ROUTE } from "../src/recipes/starter-templates";
import type { RecipePlan } from "../src/recipes/types";

const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});
async function fixture(files: Record<string, string> = {}) {
	const root = await mkdtemp(join(tmpdir(), "appelent ownership "));
	roots.push(root);
	for (const [path, content] of Object.entries(files)) {
		await mkdir(dirname(join(root, path)), { recursive: true });
		await writeFile(join(root, path), content);
	}
	return root;
}
async function pwaFixture() {
	return fixture({
		"package.json": JSON.stringify({
			name: "example",
			scripts: { build: "vite build" },
		}),
		"src/routes/__root.tsx": STARTER_ROOT_ROUTE,
		...Object.fromEntries(
			[
				"pwa-192x192.png",
				"pwa-512x512.png",
				"maskable-icon-512x512.png",
				"apple-touch-icon.png",
			].map((name) => [`public/${name}`, "fixture artwork"]),
		),
	});
}
describe("recipe ownership and application", () => {
	it("preserves app-owned PWA source instead of replacing it", async () => {
		const root = await pwaFixture();
		const path = join(root, "public/manifest.webmanifest");
		const custom = JSON.stringify({ name: "Custom", start_url: "/my-home" });
		await writeFile(path, custom);
		const plan = await planRecipes(root, ["baseline.pwa"]);
		expect(plan.conflicts).toContainEqual(
			expect.objectContaining({
				code: "file.customized",
				path: "public/manifest.webmanifest",
			}),
		);
		await expect(applyRecipePlan(plan)).rejects.toThrow("conflicts");
		expect(await readFile(path, "utf8")).toBe(custom);
	});
	it("permits upgrades only while recorded generated content remains unchanged", async () => {
		const root = await pwaFixture();
		const first = await planRecipes(root, ["baseline.pwa"], {
			appName: "First",
		});
		expect(first.conflicts).toEqual([]);
		expect(
			(await applyRecipePlan(first, { appName: "First" })).configured,
		).toBe(true);
		const upgrade = await planRecipes(root, ["baseline.pwa"], {
			appName: "Second",
		});
		expect(upgrade.conflicts).toEqual([]);
		expect(
			upgrade.operations.some(
				(item) => item.path === "public/manifest.webmanifest",
			),
		).toBe(true);
		await writeFile(join(root, "public/manifest.webmanifest"), "customized");
		const custom = await planRecipes(root, ["baseline.pwa"], {
			appName: "Second",
		});
		expect(
			custom.conflicts.some((item) => item.code === "file.customized"),
		).toBe(true);
	});
	it("checks every stale snapshot before writing any source file", async () => {
		const root = await fixture({
			"a.txt": "original-a",
			"b.txt": "original-b",
		});
		const plan: RecipePlan = {
			schemaVersion: 1,
			root,
			capabilities: [],
			conflicts: [],
			warnings: [],
			manual: [],
			operations: ["a", "b"].map((name) => ({
				id: name,
				capability: "baseline.config",
				path: `${name}.txt`,
				kind: "update",
				ownership: "managed-keys",
				description: "test",
				content: "next",
				expectedDigest: contentDigest(`original-${name}`),
			})),
		};
		await writeFile(join(root, "b.txt"), "concurrent edit");
		await expect(applyRecipePlan(plan)).rejects.toThrow("stale");
		expect(await readFile(join(root, "a.txt"), "utf8")).toBe("original-a");
	});
	it("retains ownership evidence on an already-applied recipe", async () => {
		const root = await fixture();
		await applyRecipePlan(await planRecipes(root, ["baseline.ci"]));
		const before = await readFile(join(root, ".appelent/recipes.json"), "utf8");
		await applyRecipePlan(await planRecipes(root, ["baseline.ci"]));
		expect(await readFile(join(root, ".appelent/recipes.json"), "utf8")).toBe(
			before,
		);
	});
	it("refuses overlapping application and invalid receipt data before file writes", async () => {
		const root = await fixture({ ".appelent/recipes.lock": "active" });
		const plan = await planRecipes(root, ["baseline.ci"]);
		await expect(applyRecipePlan(plan)).rejects.toMatchObject({
			code: "EEXIST",
		});
		await rm(join(root, ".appelent/recipes.lock"));
		await writeFile(
			join(root, ".appelent/recipes.json"),
			'{"schemaVersion":1,"capabilities":null}',
		);
		await expect(applyRecipePlan(plan)).rejects.toThrow("receipt");
		await expect(
			readFile(join(root, ".github/workflows/ci.yml")),
		).rejects.toMatchObject({ code: "ENOENT" });
	});
});
