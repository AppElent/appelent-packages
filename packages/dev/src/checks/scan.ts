import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { extname, join, relative } from "node:path";

export type Candidate = {
	id: string;
	kind: "configuration" | "recipe" | "package" | "guideline" | "check";
	confidence: "observed" | "review-needed";
	summary: string;
	evidence: string[];
	nextStep: string;
};
export type ScanReport = {
	root: string;
	coverage: { files: number; bytes: number; limited: boolean; skipped: number };
	targets: { path: string; dependencies: string[]; scripts: string[] }[];
	candidates: Candidate[];
	limitations: string[];
};
const OMIT = new Set([
	"node_modules",
	"dist",
	"build",
	"coverage",
	"vendor",
	"android",
	"ios",
	"test-results",
	"playwright-report",
]);
const ROOTS = new Set(["src", "app", "apps", "packages", "convex", "scripts"]);
const TEXT = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"]);
const MAX_FILES = 3000;
const MAX_BYTES = 12 * 1024 * 1024;
const MAX_FILE = 512 * 1024;

/** Bounded source inventory. Never executes repo code or reads dotenv/credential files. */
export async function scanProject(input: string): Promise<ScanReport> {
	const root = await realpath(input);
	const report: ScanReport = {
		root,
		coverage: { files: 0, bytes: 0, limited: false, skipped: 0 },
		targets: [],
		candidates: [],
		limitations: [
			"Static candidates require source review; file or dependency presence is not proof of correct behavior.",
			"Product opportunities require domain and user-flow evidence; this command does not infer demand.",
			"Hidden directories, native generated projects, dependency trees, dotenv files, symlinks, and oversized files are excluded.",
		],
	};
	const files = new Map<string, string>();
	async function walk(directory: string, depth: number): Promise<void> {
		if (depth > 10) {
			report.coverage.limited = true;
			return;
		}
		const entries = (await readdir(directory, { withFileTypes: true })).sort(
			(a, b) => a.name.localeCompare(b.name),
		);
		for (const entry of entries) {
			if (
				report.coverage.files >= MAX_FILES ||
				report.coverage.bytes >= MAX_BYTES
			) {
				report.coverage.limited = true;
				return;
			}
			if (
				entry.isSymbolicLink() ||
				entry.name.startsWith(".") ||
				OMIT.has(entry.name)
			) {
				report.coverage.skipped++;
				continue;
			}
			const path = join(directory, entry.name);
			if (entry.isDirectory()) {
				if (depth > 0 || ROOTS.has(entry.name)) await walk(path, depth + 1);
				continue;
			}
			if (
				!entry.isFile() ||
				!TEXT.has(extname(entry.name)) ||
				/(?:secret|credential|token|lock)(?:[.-]|$)/i.test(entry.name)
			)
				continue;
			const stat = await lstat(path);
			if (
				!stat.isFile() ||
				stat.size > MAX_FILE ||
				report.coverage.bytes + stat.size > MAX_BYTES
			) {
				report.coverage.skipped++;
				report.coverage.limited = true;
				continue;
			}
			const source = await readFile(path, "utf8");
			const name = relative(root, path).replaceAll("\\", "/");
			files.set(name, source);
			report.coverage.files++;
			report.coverage.bytes += stat.size;
		}
	}
	await walk(root, 0);
	const add = (candidate: Candidate) => report.candidates.push(candidate);
	for (const [path, source] of files) {
		if (!path.endsWith("package.json")) continue;
		let pkg: Record<string, unknown>;
		try {
			pkg = JSON.parse(source);
			if (!pkg || typeof pkg !== "object" || Array.isArray(pkg)) throw Error();
		} catch {
			add({
				id: `invalid-package:${path}`,
				kind: "check",
				confidence: "observed",
				summary: "Package metadata cannot be parsed",
				evidence: [path],
				nextStep: "Repair JSON before making dependency or recipe changes.",
			});
			continue;
		}
		const scripts =
			pkg.scripts && typeof pkg.scripts === "object"
				? Object.keys(pkg.scripts)
				: [];
		const groups = [
			pkg.dependencies,
			pkg.devDependencies,
			pkg.peerDependencies,
		].filter(
			(v): v is Record<string, unknown> =>
				!!v && typeof v === "object" && !Array.isArray(v),
		);
		const dependencies = [...new Set(groups.flatMap(Object.keys))].sort();
		report.targets.push({ path, dependencies, scripts: scripts.sort() });
		if (!scripts.includes("typecheck"))
			add({
				id: `verification:${path}`,
				kind: "check",
				confidence: "observed",
				summary: "Target has no named typecheck script",
				evidence: [path],
				nextStep:
					"Inspect target build/test coverage and add the appropriate check role; JavaScript-only targets may not need TypeScript.",
			});
		if (
			groups.some((g) =>
				Object.values(g).some((v) => v === "latest" || v === "*"),
			)
		)
			add({
				id: `versions:${path}`,
				kind: "configuration",
				confidence: "observed",
				summary:
					"Dependency declarations include mutable latest or wildcard versions",
				evidence: [path],
				nextStep:
					"Review resolved lockfile versions and pin intentionally without refreshing unrelated dependencies.",
			});
		if (dependencies.includes("expo")) {
			add({
				id: `native:${path}`,
				kind: "recipe",
				confidence: "review-needed",
				summary:
					"Native target can adopt shared setup, release checks, and explicit device verification",
				evidence: [path],
				nextStep:
					"Compare existing identifiers, provider wiring, EAS profiles and native build compatibility with mobile-foundation and mobile-release recipes.",
			});
			if (dependencies.includes("@clerk/expo"))
				add({
					id: `native-auth:${path}`,
					kind: "package",
					confidence: "review-needed",
					summary:
						"Native Clerk flows are candidates for shared headless auth helpers",
					evidence: [path],
					nextStep:
						"Compare session finalization, error codes, secure token storage, and provisioning gates with @appelent/auth/native; keep navigation and copy local.",
				});
		}
	}
	if (!files.has("appelent.json"))
		add({
			id: "adoption",
			kind: "configuration",
			confidence: "observed",
			summary: "No appelent.json declaration found",
			evidence: ["package.json"].filter((p) => files.has(p)),
			nextStep:
				"Plan adoption and declare only verified targets and completed capabilities.",
		});
	if (files.has("env.manifest.ts"))
		add({
			id: "environment",
			kind: "check",
			confidence: "observed",
			summary: "Environment manifest is available for deterministic checks",
			evidence: ["env.manifest.ts"],
			nextStep:
				"Run appelent env check; review runtime placements and workspace-owned outputs without printing source values.",
		});
	const setup = [...files.keys()].filter((p) =>
		/scripts\/.*(?:worktree|workspace)/.test(p),
	);
	if (setup.length)
		add({
			id: "workspace",
			kind: "recipe",
			confidence: "review-needed",
			summary: "App-owned workspace preparation can use the shared lifecycle",
			evidence: setup.slice(0, 12),
			nextStep:
				"Compare options and provisioning semantics, then retain compatibility delegates while piloting setup and cleanup in two worktrees.",
		});
	const components = [...files.keys()].filter(
		(p) => /\.(tsx|jsx)$/.test(p) && !/(?:__tests__|\.test\.|\.spec\.)/.test(p),
	);
	if (components.length)
		add({
			id: "ui-states",
			kind: "guideline",
			confidence: "review-needed",
			summary:
				"Review initial loading, empty, error, refresh, and mutation states",
			evidence: components.slice(0, 8),
			nextStep:
				"Sample real user journeys against web/native guidance; use content-shaped skeletons where appropriate and keep app-specific layout local. Imports alone cannot verify UX.",
		});
	const locales = [...files.keys()].filter((p) =>
		/(?:i18n|locale|translation)/i.test(p),
	);
	if (locales.length)
		add({
			id: "locale",
			kind: "package",
			confidence: "review-needed",
			summary:
				"Locale persistence and fallback behavior can share the locale adapter",
			evidence: locales.slice(0, 8),
			nextStep:
				"Compare device locale normalization, explicit user preference, hydration, and missing-key behavior; retain app dictionaries and glossary.",
		});
	report.candidates.sort((a, b) => a.id.localeCompare(b.id));
	return report;
}
