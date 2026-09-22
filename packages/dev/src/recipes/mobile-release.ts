export const EAS_NATIVE_VERSIONS = {
	clerkExpo: "4.2.3",
	convex: "1.42.3",
	expo: "57.0.22",
	expoConstants: "~57.0.18",
	expoDevClient: "57.0.19",
	expoLinking: "~57.0.10",
	expoLocalization: "57.0.2",
	expoRouter: "57.0.21",
	expoSecureStore: "57.0.4",
	expoSplashScreen: "57.0.9",
	expoSqlite: "57.0.3",
	expoUpdates: "57.0.22",
	react: "19.2.3",
	reactNative: "0.86.3",
	reactNativeScreens: "~4.26.0",
	safeAreaContext: "5.7.0",
	typesReact: "19.2.17",
	typescript: "6.0.3",
	vitest: "4.1.9",
} as const;

export type NativeOtaSelection = {
	profile: string;
	environment: string;
	channel: string;
	/** A resolved runtime fingerprint/version from the selected EAS build. */
	runtimeVersion: string;
};

export type NativeOtaGuardOptions = {
	expectedProfile: string;
	expectedEnvironment: string;
	expectedChannel: string;
	/** The runtime fingerprint/version recorded by the existing native binary. */
	nativeRuntimeVersion: string;
};

export type NativeOtaGuardResult =
	| { ok: true; selection: NativeOtaSelection; resolvedRuntimeVersion: string }
	| { ok: false; code: string; message: string };

function isResolvedRuntimeVersion(value: string): boolean {
	const normalized = value.trim().toLowerCase();
	return (
		normalized.length > 0 &&
		normalized !== "fingerprint" &&
		normalized !== "policy" &&
		normalized !== "fingerprint-policy"
	);
}

/**
 * Fail closed until the caller supplies evidence from the actual native binary.
 * This pure helper does not query EAS or calculate an Expo fingerprint.
 */
export function validateNativeOtaRelease(
	selection: NativeOtaSelection,
	options: NativeOtaGuardOptions,
): NativeOtaGuardResult {
	const pairs: Array<[keyof NativeOtaSelection, string]> = [
		["profile", options.expectedProfile],
		["environment", options.expectedEnvironment],
		["channel", options.expectedChannel],
	];
	for (const [key, expected] of pairs) {
		if (!selection[key] || selection[key] !== expected) {
			return {
				ok: false,
				code: `${key}-mismatch`,
				message: `${key} must be ${expected} for this OTA release`,
			};
		}
	}
	if (!isResolvedRuntimeVersion(options.nativeRuntimeVersion)) {
		return {
			ok: false,
			code: "native-runtime-unresolved",
			message:
				"OTA requires the installed native binary runtime fingerprint/version",
		};
	}
	if (!isResolvedRuntimeVersion(selection.runtimeVersion)) {
		return {
			ok: false,
			code: "selected-runtime-unresolved",
			message:
				"OTA requires a resolved runtime fingerprint/version from the selected build",
		};
	}
	if (selection.runtimeVersion !== options.nativeRuntimeVersion) {
		return {
			ok: false,
			code: "runtime-mismatch",
			message: "OTA runtime version does not match the selected native binary",
		};
	}
	return {
		ok: true,
		selection,
		resolvedRuntimeVersion: selection.runtimeVersion,
	};
}
