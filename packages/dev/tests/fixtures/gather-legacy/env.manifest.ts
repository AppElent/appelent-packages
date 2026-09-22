export const ENVIRONMENTS = ["local", "preview", "stg", "production"] as const;
export const CONSUMERS = [
	"vite-build",
	"convex-functions",
	"workflow",
	"expo-local",
] as const;

export const ENTRIES = [
	{
		key: "clerkPublishableKey",
		infisicalKey: "clerk-publishable-key",
		secret: false,
		lands: {
			"vite-build": {
				name: "VITE_CLERK_PUBLISHABLE_KEY",
				environments: ["local", "preview", "stg", "production"],
			},
			"expo-local": {
				name: "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY",
				environments: ["local"],
			},
		},
	},
	{
		key: "clerkJwtIssuerDomain",
		infisicalKey: "clerk-jwt-issuer-domain",
		secret: false,
		lands: {
			"convex-functions": {
				name: "CLERK_JWT_ISSUER_DOMAIN",
				environments: ["local", "preview", "stg", "production"],
			},
		},
	},
	{
		key: "convexUrl",
		infisicalKey: "convex-url",
		secret: false,
		lands: {
			"vite-build": {
				name: "VITE_CONVEX_URL",
				environments: ["local", "preview", "stg", "production"],
				suppliedIn: { preview: "convex deploy output" },
			},
			"expo-local": {
				name: "EXPO_PUBLIC_CONVEX_URL",
				environments: ["local"],
			},
		},
	},
	{
		key: "convexDeployKey",
		infisicalKey: "convex-deploy-key",
		secret: true,
		lands: {
			workflow: {
				name: "CONVEX_DEPLOY_KEY",
				environments: ["preview", "stg", "production"],
			},
		},
	},
	{
		key: "githubIssuesToken",
		infisicalKey: "github-issues-token",
		optional: true,
		secret: true,
		lands: {
			"convex-functions": {
				name: "GITHUB_ISSUES_TOKEN",
				environments: ["local", "preview", "stg", "production"],
			},
		},
	},
] as const;
