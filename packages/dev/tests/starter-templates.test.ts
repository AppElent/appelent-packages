import ts from "typescript";
import { describe, expect, it } from "vitest";
import {
	STARTER_CONVEX_AUTH,
	STARTER_CONVEX_SCHEMA,
	STARTER_ENV_MANIFEST,
	STARTER_INDEX_ROUTE,
	STARTER_PROVIDERS,
	STARTER_ROOT_ROUTE,
	STARTER_ROUTER,
	STARTER_TEST,
	STARTER_VITE_CONFIG,
	STARTER_VITEST_CONFIG,
	starterPackageJson,
} from "../src/recipes/starter-templates";

describe("emitted starter source", () => {
	it.each(
		Object.entries({
			"root.tsx": STARTER_ROOT_ROUTE,
			"router.tsx": STARTER_ROUTER,
			"index.tsx": STARTER_INDEX_ROUTE,
			"providers.tsx": STARTER_PROVIDERS,
			"starter.test.ts": STARTER_TEST,
			"env.manifest.ts": STARTER_ENV_MANIFEST,
			"vite.config.ts": STARTER_VITE_CONFIG,
			"vitest.config.ts": STARTER_VITEST_CONFIG,
			"auth.config.ts": STARTER_CONVEX_AUTH,
			"schema.ts": STARTER_CONVEX_SCHEMA,
		}),
	)("parses %s as standalone generated source", (fileName, source) => {
		const result = ts.transpileModule(source, {
			fileName,
			reportDiagnostics: true,
			compilerOptions: {
				target: ts.ScriptTarget.ES2022,
				module: ts.ModuleKind.ESNext,
				jsx: ts.JsxEmit.ReactJSX,
			},
		});
		expect(
			result.diagnostics?.filter(
				(item) => item.category === ts.DiagnosticCategory.Error,
			),
		).toEqual([]);
	});
	it("pins scaffold dependencies to reproducible releases", () => {
		const pkg = JSON.parse(starterPackageJson("starter"));
		for (const version of Object.values({
			...pkg.dependencies,
			...pkg.devDependencies,
		})) {
			expect(version).toMatch(/^\d+\.\d+\.\d+$/u);
		}
	});
});
