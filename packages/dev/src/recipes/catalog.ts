import type { RecipeCapability, RecipeCapabilityId } from "./types";

export const OWNED_STARTER = {
	id: "appelent-tanstack-convex-clerk-cloudflare",
	revision: 1,
	node: "22.15.0",
	pnpm: "11.8.0",
} as const;

export const RECIPE_CAPABILITIES = [
	{
		id: "baseline.config",
		revision: 1,
		title: "Web baseline configuration",
		description:
			"pnpm policy, scripts, registry, editor, Biome, Wrangler, launch, and managed instructions",
		defaultForWeb: true,
		target: "repository",
	},
	{
		id: "baseline.preview",
		revision: 1,
		title: "Pull request previews",
		description:
			"isolated Convex and Worker preview workflow with explicit seed and cleanup",
		defaultForWeb: true,
		target: "web",
	},
	{
		id: "baseline.ci",
		revision: 1,
		title: "Continuous integration",
		description: "pnpm install, check, typecheck, test, and build coverage",
		defaultForWeb: true,
		target: "repository",
	},
	{
		id: "baseline.issue-reporter",
		revision: 1,
		title: "Issue reporter",
		description:
			"server-only GitHub token boundary, request validation, and app-owned reporter UI",
		defaultForWeb: true,
		target: "web",
	},
	{
		id: "baseline.mobile-viewport",
		revision: 1,
		title: "iOS browser input sizing",
		description: "scoped input font sizing without disabling pinch zoom",
		defaultForWeb: true,
		target: "web",
	},
	{
		id: "baseline.pwa",
		revision: 1,
		title: "Progressive Web App",
		description:
			"static manifest, Workbox post-build generation, and client-only registration",
		defaultForWeb: true,
		target: "web",
	},
	{
		id: "baseline.ui-hygiene",
		revision: 1,
		title: "UI hygiene primitives",
		description:
			"toast, confirm, loading, empty, and error primitives with bounded wiring",
		defaultForWeb: true,
		target: "web",
	},
	{
		id: "baseline.web",
		revision: 1,
		title: "Complete web baseline",
		description: "the supported default web capabilities",
		defaultForWeb: false,
		target: "composite",
		expands: [
			"baseline.config",
			"baseline.preview",
			"baseline.ci",
			"baseline.issue-reporter",
			"baseline.mobile-viewport",
			"baseline.pwa",
			"baseline.ui-hygiene",
		],
	},
	{
		id: "mobile.foundation",
		revision: 1,
		title: "Expo mobile foundation",
		description:
			"opt-in Expo Router target, preserved app identity, workspace core, EAS development, and CI",
		defaultForWeb: false,
		target: "mobile",
	},
	{
		id: "mobile.release",
		revision: 1,
		title: "Mobile release configuration",
		description:
			"EAS profile, environment, channel, internal build, and fail-closed OTA evidence boundary",
		defaultForWeb: false,
		target: "mobile",
	},
] as const satisfies readonly RecipeCapability[];

const CAPABILITY_MAP = new Map(
	RECIPE_CAPABILITIES.map((capability) => [capability.id, capability]),
);

export function recipeCapability(id: RecipeCapabilityId): RecipeCapability {
	const capability = CAPABILITY_MAP.get(id);
	if (!capability) throw new Error(`Unknown recipe capability: ${id}`);
	return capability;
}

export function isRecipeCapabilityId(
	value: string,
): value is RecipeCapabilityId {
	return CAPABILITY_MAP.has(value as RecipeCapabilityId);
}

export function expandCapabilities(
	ids: readonly RecipeCapabilityId[],
): RecipeCapabilityId[] {
	const expanded: RecipeCapabilityId[] = [];
	const visit = (id: RecipeCapabilityId): void => {
		const capability = recipeCapability(id);
		if (capability.expands) {
			for (const child of capability.expands) visit(child);
			return;
		}
		if (!expanded.includes(id)) expanded.push(id);
	};
	for (const id of ids) visit(id);
	return expanded;
}
