// Development-only formatter for emitted source; never executes in consuming apps.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const devRequire = createRequire(path.join(root, "packages/dev/package.json"));
const ts = devRequire("typescript");
const { buildSync } = createRequire(devRequire.resolve("tsup"))("esbuild");
const biome = path.join(root, "node_modules/@biomejs/biome/bin/biome");
const groups = {
	"starter-templates.ts": {
		STARTER_TSCONFIG: "json",
		STARTER_VITE_CONFIG: "ts",
		STARTER_ROOT_ROUTE: "tsx",
		STARTER_INDEX_ROUTE: "tsx",
		STARTER_PROVIDERS: "tsx",
		STARTER_TEST: "ts",
		STARTER_ENV_MANIFEST: "ts",
		STARTER_ROUTER: "tsx",
		STARTER_STYLES: "css",
		STARTER_CONVEX_SCHEMA: "ts",
		STARTER_CONVEX_AUTH: "ts",
		STARTER_VITEST_CONFIG: "ts",
	},
	"templates.ts": {
		MOBILE_VIEWPORT_CSS: "css",
		ISSUE_REPORTER_MODEL: "ts",
		ISSUE_REPORTER_SERVER: "ts",
		ISSUE_REPORTER_COMPONENT: "tsx",
		GENERATE_SW: "mjs",
		PWA_REGISTRATION: "tsx",
		SKELETON_COMPONENT: "tsx",
		EMPTY_STATE_COMPONENT: "tsx",
		TOAST_COMPONENT: "tsx",
		CONFIRM_COMPONENT: "tsx",
		UI_HYGIENE_TEST: "tsx",
		ROUTE_ERROR_COMPONENT: "tsx",
	},
	"mobile-templates.ts": {
		EAS_JSON: "json",
		MOBILE_LAYOUT: "tsx",
		MOBILE_INDEX: "tsx",
		EAS_BUILD_PRE_INSTALL: "mjs",
		CORE_PACKAGE: "json",
		CORE_TSCONFIG: "json",
		MOBILE_TSCONFIG: "json",
		CORE_INDEX: "ts",
	},
};
for (const [name, extensions] of Object.entries(groups)) {
	if (process.argv.length > 2 && !process.argv.slice(2).includes(name))
		continue;
	const file = path.join(root, "packages/dev/src/recipes", name);
	const source = readFileSync(file, "utf8");
	const compiled = buildSync({
		entryPoints: [file],
		bundle: true,
		platform: "node",
		format: "cjs",
		write: false,
		logLevel: "silent",
	}).outputFiles[0].text;
	const module = { exports: {} };
	new Function(
		"module",
		"exports",
		"require",
		"__filename",
		"__dirname",
		compiled,
	)(module, module.exports, createRequire(file), file, path.dirname(file));
	const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
	const edits = [];
	for (const statement of tree.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const declaration of statement.declarationList.declarations) {
			const key = declaration.name.getText(tree),
				extension = extensions[key];
			if (!extension || !declaration.initializer) continue;
			const value = module.exports[key];
			if (typeof value !== "string")
				throw Error(`Missing string export ${key}`);
			const formatted = spawnSync(
				process.execPath,
				[
					biome,
					"check",
					"--write",
					"--stdin-file-path",
					`generated.${extension}`,
				],
				{
					cwd: root,
					input: value,
					encoding: "utf8",
					windowsHide: true,
					shell: false,
				},
			);
			if (formatted.status !== 0)
				throw Error(
					`Generated ${key} does not pass Biome: ${formatted.stderr}`,
				);
			const escaped = formatted.stdout
				.replaceAll("\\", "\\\\")
				.replaceAll("`", "\\`")
				.replaceAll("${", "\\${");
			edits.push({
				start: declaration.initializer.getStart(tree),
				end: declaration.initializer.end,
				text: `\`${escaped}\``,
			});
		}
	}
	let next = source;
	for (const edit of edits.sort((a, b) => b.start - a.start))
		next = next.slice(0, edit.start) + edit.text + next.slice(edit.end);
	writeFileSync(file, next);
	console.log(`Formatted ${edits.length} emitted source templates in ${name}`);
}
