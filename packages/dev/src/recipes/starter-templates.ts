import { renderJson } from "./files";

export function starterPackageJson(appName: string): string {
	return renderJson({
		name: appName.toLowerCase().replace(/[^a-z0-9-]+/gu, "-"),
		private: true,
		type: "module",
		packageManager: "pnpm@11.8.0",
		engines: { node: ">=22.15.0", pnpm: ">=11" },
		scripts: {
			dev: "vite dev --port 3000 --host",
			build: "vite build",
			preview: "vite preview",
			typecheck: "tsr generate && tsc --noEmit",
			test: "vitest run",
			check: "biome check",
		},
		dependencies: {
			"@appelent/auth": "0.2.0",
			"@clerk/clerk-react": "5.61.8",
			"@tanstack/react-router": "1.170.17",
			"@tanstack/react-start": "1.168.27",
			convex: "1.42.1",
			react: "19.2.7",
			"react-dom": "19.2.7",
		},
		devDependencies: {
			"@biomejs/biome": "2.5.3",
			"@cloudflare/vite-plugin": "1.44.0",
			"@tanstack/router-plugin": "1.168.19",
			"@tanstack/router-cli": "1.167.38",
			"@appelent/dev": "0.3.0",
			concurrently: "10.0.3",
			"@types/node": "26.1.1",
			"@types/react": "19.2.0",
			"@types/react-dom": "19.2.0",
			"@vitejs/plugin-react": "6.0.3",
			typescript: "6.0.2",
			vite: "8.1.4",
			vitest: "4.1.10",
			wrangler: "4.110.0",
		},
	});
}

export const STARTER_TSCONFIG = `{
	"compilerOptions": {
		"target": "ES2022",
		"jsx": "react-jsx",
		"module": "ESNext",
		"moduleResolution": "Bundler",
		"strict": true,
		"noEmit": true,
		"skipLibCheck": true,
		"allowImportingTsExtensions": true,
		"types": ["vite/client", "node"]
	},
	"include": ["src", "convex", "vite.config.ts"]
}
`;

export const STARTER_VITE_CONFIG = `import { cloudflare } from "@cloudflare/vite-plugin";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
	plugins: [
		cloudflare({ viteEnvironment: { name: "ssr" } }),
		tanstackStart(),
		react(),
	],
});
`;

export const STARTER_ROOT_ROUTE = `import { createRootRoute, HeadContent, Scripts } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppProviders } from "../lib/providers";
import styles from "../styles.css?url";

export const Route = createRootRoute({
	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{ name: "viewport", content: "width=device-width, initial-scale=1" },
		],
		links: [{ rel: "stylesheet", href: styles }],
	}),
	shellComponent: Root,
});

function Root({ children }: { children: ReactNode }) {
	return (
		<html lang="en">
			<head>
				<HeadContent />
			</head>
			<body>
				<AppProviders>{children}</AppProviders>
				<Scripts />
			</body>
		</html>
	);
}
`;

export const STARTER_INDEX_ROUTE = `import { createFileRoute } from "@tanstack/react-router";
export const Route = createFileRoute("/")({ component: Home });
export function Home() {
	return (
		<main>
			<h1>Appelent starter</h1>
			<p>Replace this route with app-owned product UI.</p>
		</main>
	);
}
`;

export const STARTER_PROVIDERS = `import { ClerkProvider, useAuth } from "@clerk/clerk-react";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { type ReactNode, useState } from "react";

export function AppProviders({ children }: { children: ReactNode }) {
	const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY;
	const url = import.meta.env.VITE_CONVEX_URL;
	if (!key || !url)
		return (
			<main>
				<h1>Finish application setup</h1>
				<p>
					Configure the canonical credential source and workspace backend, then
					run appelent workspace prepare.
				</p>
			</main>
		);
	return (
		<ClerkProvider publishableKey={key}>
			<Backend url={url}>{children}</Backend>
		</ClerkProvider>
	);
}
function Backend({ url, children }: { url: string; children: ReactNode }) {
	const [client] = useState(() => new ConvexReactClient(url));
	return (
		<ConvexProviderWithClerk client={client} useAuth={useAuth}>
			{children}
		</ConvexProviderWithClerk>
	);
}
`;

export const STARTER_TEST = `import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Home } from "../routes/index";

test("the starter home can render on the server", () => {
	const html = renderToStaticMarkup(createElement(Home));
	expect(html).toContain("<main>");
	expect(html).toContain("<h1>Appelent starter</h1>");
});
`;

export const STARTER_ENV_MANIFEST = `import type {
	EnvironmentEntry,
	EnvironmentManifest,
	EnvironmentPlacement,
} from "@appelent/dev/env";

// Set the nonsecret project ID in .infisical.json and replace /app with your app folder.
export const ENV_CONFIG = {
	appName: "Appelent app",
	source: { environments: { local: "dev" }, paths: ["/", "/app"] },
} as const;
export const ENVIRONMENTS = ["local"] as const;
export const CONSUMERS = ["web", "backend"] as const;
export const ENTRIES = [
	{
		key: "clerk-public-key",
		infisicalKey: "VITE_CLERK_PUBLISHABLE_KEY",
		secret: false,
		lands: {
			web: { name: "VITE_CLERK_PUBLISHABLE_KEY", environments: ["local"] },
		},
	},
	{
		key: "clerk-issuer",
		infisicalKey: "CLERK_JWT_ISSUER_DOMAIN",
		secret: false,
		lands: {
			backend: { name: "CLERK_JWT_ISSUER_DOMAIN", environments: ["local"] },
		},
	},
	{
		key: "convex-url",
		infisicalKey: "VITE_CONVEX_URL",
		secret: false,
		lands: {
			web: {
				name: "VITE_CONVEX_URL",
				environments: ["local"],
				suppliedIn: { local: "workspace" },
			},
		},
	},
] as const satisfies readonly EnvironmentEntry[];
export function placementsFor(environment: string): EnvironmentPlacement[] {
	if (environment !== "local")
		throw new Error("Declare this environment before routing credentials");
	return (ENTRIES as readonly EnvironmentEntry[]).flatMap((entry) =>
		Object.entries(entry.lands).flatMap(([consumer, landing]) =>
			landing
				? [
						{
							entry,
							consumer,
							environment,
							name: landing.name,
							destination:
								consumer === "web"
									? { kind: "file" as const, path: ".env.local" }
									: { kind: "convex" as const, target: "dev" },
							suppliedBy: landing.suppliedIn?.[environment] ?? null,
						},
					]
				: [],
		),
	);
}
const manifest = {
	ENV_CONFIG,
	ENVIRONMENTS,
	CONSUMERS,
	ENTRIES,
	placementsFor,
} satisfies EnvironmentManifest;
export default manifest;
`;

export const STARTER_ROUTER = `import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
export function getRouter() {
	return createRouter({ routeTree, scrollRestoration: true });
}
declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
`;

export const STARTER_STYLES = `:root {
	font-family: system-ui, sans-serif;
	color: #111827;
	background: #ffffff;
}
body {
	margin: 0;
}
main {
	margin: 4rem auto;
	max-width: 48rem;
	padding: 1.5rem;
}
`;

export const STARTER_CONVEX_SCHEMA = `import { defineSchema } from "convex/server";
export default defineSchema({});
`;

export const STARTER_CONVEX_AUTH = `export default {
	providers: [
		{ domain: process.env.CLERK_JWT_ISSUER_DOMAIN, applicationID: "convex" },
	],
};
`;

export const STARTER_VITEST_CONFIG = `import { defineConfig } from "vitest/config";
export default defineConfig({ test: { include: ["src/**/*.test.{ts,tsx}"] } });
`;
