import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { describe, expect, it } from "vitest";
import { validateNativeOtaRelease } from "../src/recipes/mobile-release";
import {
	CORE_TSCONFIG,
	corePackageJson,
	EAS_BUILD_PRE_INSTALL,
	EAS_JSON,
	MOBILE_LAYOUT,
	MOBILE_TSCONFIG,
	mobileAppJson,
	mobilePackageJson,
} from "../src/recipes/mobile-templates";

describe("native recipe templates", () => {
	it("leaves fresh app identities unset until explicit values are provided", () => {
		const fresh = JSON.parse(mobileAppJson("My App")) as {
			expo: Record<string, unknown>;
		};
		expect(fresh.expo.slug).toBe("my-app");
		expect(fresh.expo.ios).toEqual({ supportsTablet: true });
		expect(fresh.expo.android).toEqual({});
		expect(JSON.stringify(fresh)).not.toContain("com.example");

		const existing = JSON.parse(
			mobileAppJson("Gather", {
				iosBundleIdentifier: "com.appelent.gather",
				androidPackage: "com.appelent.gather",
				easProjectId: "project_gather",
				runtimeVersion: "fingerprint",
				owner: "appelent",
			}),
		) as { expo: Record<string, unknown> };
		expect(existing.expo.ios).toMatchObject({
			bundleIdentifier: "com.appelent.gather",
		});
		expect(existing.expo.android).toEqual({ package: "com.appelent.gather" });
		expect(existing.expo.extra).toEqual({
			router: {},
			eas: { projectId: "project_gather" },
		});
	});

	it("pins a compatible Expo 57 foundation and native wiring", () => {
		const manifest = JSON.parse(mobilePackageJson("Gather")) as {
			dependencies: Record<string, string>;
		};
		expect(manifest.dependencies).toMatchObject({
			"@clerk/expo": "4.2.3",
			convex: "1.42.3",
			expo: "57.0.22",
			"expo-router": "57.0.21",
			"expo-splash-screen": "57.0.9",
			"react-native": "0.86.3",
			"react-native-safe-area-context": "5.7.0",
		});
		expect(manifest.dependencies).not.toHaveProperty("expo-safe-area-context");
		expect(MOBILE_LAYOUT).toContain("@clerk/expo/token-cache");
		expect(MOBILE_LAYOUT).toContain("ConvexProviderWithClerk");
		expect(MOBILE_LAYOUT).toContain("EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY");
		expect(MOBILE_LAYOUT).toContain("EXPO_PUBLIC_CONVEX_URL");
		expect(MOBILE_LAYOUT).toContain("preventAutoHideAsync");
	});

	it("keeps EAS profile environment and channel pairs explicit", () => {
		const eas = JSON.parse(EAS_JSON) as {
			build: Record<string, { channel?: string; environment?: string }>;
		};
		expect(eas.build.development).toMatchObject({
			channel: "development",
			environment: "development",
		});
		expect(eas.build.preview).toMatchObject({
			channel: "preview",
			environment: "preview",
		});
		expect(eas.build.production).toMatchObject({
			channel: "production",
			environment: "production",
		});
	});

	it("generates a portable registry bootstrap without embedding credentials", () => {
		expect(EAS_BUILD_PRE_INSTALL).toContain("NPM_CONFIG_USERCONFIG");
		expect(EAS_BUILD_PRE_INSTALL).toContain("NODE_AUTH_TOKEN");
		expect(EAS_BUILD_PRE_INSTALL).not.toContain("ghp_");
	});
});

describe("generated source safety", () => {
	it("emits parseable registry bootstrap JavaScript", () => {
		const emitted = transpileModule(EAS_BUILD_PRE_INSTALL, {
			compilerOptions: {
				module: ModuleKind.ESNext,
				target: ScriptTarget.ES2022,
			},
			reportDiagnostics: true,
		});
		expect(emitted.diagnostics ?? []).toHaveLength(0);
		expect(EAS_BUILD_PRE_INSTALL).toMatch(/split\(\/\\r\?\\n\/u\)/);
	});

	it("keeps generated core and mobile package paths compatible", () => {
		const mobile = JSON.parse(mobilePackageJson("Gather")) as {
			name: string;
			scripts: Record<string, string>;
			dependencies: Record<string, string>;
		};
		expect(mobile.dependencies["@gather/core"]).toBe("workspace:*");
		expect(mobile.scripts.test).toBe("vitest run --passWithNoTests");
		expect(JSON.parse(corePackageJson("@gather/core")).name).toBe(
			"@gather/core",
		);
		expect(JSON.parse(CORE_TSCONFIG).compilerOptions).toMatchObject({
			moduleResolution: "Bundler",
			noEmit: true,
		});
		expect(JSON.parse(MOBILE_TSCONFIG).extends).toBe("expo/tsconfig.base");
	});
});
describe("native OTA release guard", () => {
	const expected = {
		expectedProfile: "preview",
		expectedEnvironment: "preview",
		expectedChannel: "preview",
		nativeRuntimeVersion: "fingerprint-123",
	};

	it("accepts a selected runtime that matches the installed binary", () => {
		expect(
			validateNativeOtaRelease(
				{
					profile: "preview",
					environment: "preview",
					channel: "preview",
					runtimeVersion: "fingerprint-123",
				},
				expected,
			),
		).toEqual({
			ok: true,
			selection: {
				profile: "preview",
				environment: "preview",
				channel: "preview",
				runtimeVersion: "fingerprint-123",
			},
			resolvedRuntimeVersion: "fingerprint-123",
		});
	});

	it("rejects channel and unresolved runtime mismatches", () => {
		expect(
			validateNativeOtaRelease(
				{
					profile: "preview",
					environment: "preview",
					channel: "production",
					runtimeVersion: "fingerprint-123",
				},
				expected,
			),
		).toMatchObject({ ok: false, code: "channel-mismatch" });

		expect(
			validateNativeOtaRelease(
				{
					profile: "preview",
					environment: "preview",
					channel: "preview",
					runtimeVersion: "fingerprint",
				},
				{ ...expected, nativeRuntimeVersion: "fingerprint" },
			),
		).toMatchObject({ ok: false, code: "native-runtime-unresolved" });
	});
});
