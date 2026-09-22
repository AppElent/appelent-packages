import { fileURLToPath } from "node:url";
import { defineConfig } from "tsup";

export default defineConfig({
	entry: [
		"src/index.ts",
		"src/bin.ts",
		"src/env/index.ts",
		"src/workspace/index.ts",
		"src/hosts/index.ts",
		"src/recipes/index.ts",
	],
	format: ["esm"],
	dts: true,
	clean: true,
	platform: "node",
	target: "node22",
	noExternal: ["typescript"],
	banner: {
		js: '#!/usr/bin/env node\nimport { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);\nconst __filename = import.meta.filename;\nconst __dirname = import.meta.dirname;',
	},
	esbuildOptions(options) {
		options.alias = {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		};
	},
});
