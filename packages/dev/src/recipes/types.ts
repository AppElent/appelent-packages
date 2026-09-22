export const RECIPE_RECEIPT_PATH = ".appelent/recipes.json";

export type RecipeCommand =
	| "capabilities"
	| "recipe"
	| "create"
	| "adopt"
	| "add"
	| "upgrade";

export type RecipeCapabilityId =
	| "baseline.config"
	| "baseline.preview"
	| "baseline.ci"
	| "baseline.issue-reporter"
	| "baseline.mobile-viewport"
	| "baseline.pwa"
	| "baseline.ui-hygiene"
	| "baseline.web"
	| "mobile.foundation"
	| "mobile.release";

export type RecipeCapability = {
	id: RecipeCapabilityId;
	revision: number;
	title: string;
	description: string;
	defaultForWeb: boolean;
	target: "web" | "mobile" | "repository" | "composite";
	expands?: RecipeCapabilityId[];
};

export type RecipeOptions = {
	appName?: string;
	mobilePath?: string;
	seedCommand?: string;
	webPort?: number;
	previewConvexSecret?: string;
	previewClerkVariable?: string;
	nodeAuthSecret?: string;
	cloudflareTokenSecret?: string;
	cloudflareAccountSecret?: string;
};

export type RecipeFinding = {
	code: string;
	message: string;
	path?: string;
	capability?: RecipeCapabilityId;
};

export type RecipeManualTask = {
	id: string;
	message: string;
	capability: RecipeCapabilityId;
	evidence: "provider" | "runtime" | "browser" | "device" | "review";
};

export type RecipeOperation = {
	id: string;
	capability: RecipeCapabilityId;
	path: string;
	kind: "create" | "update";
	ownership: "generated" | "managed-file" | "managed-range" | "managed-keys";
	description: string;
	content: string;
	expectedDigest: string | null;
};

export type RecipePlan = {
	schemaVersion: 1;
	root: string;
	capabilities: RecipeCapabilityId[];
	operations: RecipeOperation[];
	conflicts: RecipeFinding[];
	warnings: RecipeFinding[];
	manual: RecipeManualTask[];
};

export type RecipeVerification = {
	capabilities: RecipeCapabilityId[];
	configured: boolean;
	checks: Array<{
		id: string;
		capability: RecipeCapabilityId;
		status: "pass" | "fail" | "manual";
		message: string;
		path?: string;
	}>;
	manual: RecipeManualTask[];
};

export type RecipeReceipt = {
	schemaVersion: 1;
	starter?: { id: string; revision: number };
	capabilities: Partial<
		Record<
			RecipeCapabilityId,
			{
				revision: number;
				status: "configured";
				files: string[];
				digests?: Record<string, string>;
				manual: string[];
			}
		>
	>;
};

export type RecipeIo = {
	writeOut(value: string): void;
	writeErr(value: string): void;
};

export type RecipeCliOptions = {
	root: string;
	io?: RecipeIo;
};
