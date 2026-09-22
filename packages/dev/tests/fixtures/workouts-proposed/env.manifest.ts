export const ENVIRONMENTS = ["local", "preview", "stg", "production"] as const;
export const CONSUMERS = [
	"vite-build",
	"convex-functions",
	"local-tooling",
	"workflow",
	"expo-local",
	"eas-tooling",
] as const;

export const ENTRIES = [
	{
		key: "clerkPublishableKey",
		infisicalKey: "fixture-clerk-publishable-key",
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
		key: "convexUrl",
		infisicalKey: "fixture-convex-url",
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
		key: "convexDeployment",
		infisicalKey: "fixture-convex-deployment",
		secret: false,
		lands: {
			"local-tooling": {
				name: "CONVEX_DEPLOYMENT",
				environments: ["local"],
			},
		},
	},
	{
		key: "clerkJwtIssuerDomain",
		infisicalKey: "fixture-clerk-jwt-issuer-domain",
		secret: false,
		lands: {
			"convex-functions": {
				name: "CLERK_JWT_ISSUER_DOMAIN",
				environments: ["local", "preview", "stg", "production"],
			},
		},
	},
	{
		key: "nodeAuthToken",
		infisicalKey: "fixture-node-auth-token",
		optional: true,
		secret: true,
		lands: {
			workflow: {
				name: "NODE_AUTH_TOKEN",
				environments: ["preview", "stg", "production"],
			},
			"eas-tooling": {
				name: "NODE_AUTH_TOKEN",
				environments: ["local", "preview", "stg", "production"],
			},
		},
	},
] as const;
