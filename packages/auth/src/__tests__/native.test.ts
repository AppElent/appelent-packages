import { describe, expect, it, vi } from "vitest";
import {
	createCore2PasswordSignInAdapter,
	createCore3PasswordSignInAdapter,
	pickClerkError,
	readClerkError,
	resolveNativeAuthPhase,
} from "../native";

const messages = {
	generic: "Generic",
	passwordIncorrect: "Wrong password",
	network: "Network unavailable",
};

const options = { messages };

describe("native Clerk error normalization", () => {
	it("uses the Core 3 field signal before the returned wrapper", () => {
		expect(
			pickClerkError(
				{ fields: { password: { code: "form_password_incorrect" } } },
				{ code: "api_response_error" },
				options,
			),
		).toBe("Wrong password");
	});

	it("uses nested thrown codes and a generic fallback", () => {
		expect(
			readClerkError({ errors: [{ code: "network_error" }] }, options),
		).toBe("Network unavailable");
		expect(readClerkError({ code: "unknown_code" }, options)).toBe("Generic");
	});
});

describe("native Clerk generation adapters", () => {
	it("finalizes a Core 3 sign-in and trims the identifier", async () => {
		const finalize = vi.fn().mockResolvedValue({ error: null });
		const signIn = {
			status: "complete",
			password: vi.fn().mockResolvedValue({ error: null }),
			finalize,
		};
		expect(
			await createCore3PasswordSignInAdapter(signIn).submit({
				identifier: " person@example.test ",
				password: "secret",
			}),
		).toEqual({ status: "complete" });
		expect(signIn.password).toHaveBeenCalledWith({
			identifier: "person@example.test",
			password: "secret",
		});
		expect(finalize).toHaveBeenCalledOnce();
	});

	it("adapts Core 2 setActive and reports incomplete status", async () => {
		const setActive = vi.fn();
		const signIn = {
			create: vi.fn().mockResolvedValue({
				status: "complete",
				createdSessionId: "sess_test",
			}),
		};
		expect(
			await createCore2PasswordSignInAdapter(signIn, setActive).submit({
				identifier: "person@example.test",
				password: "secret",
			}),
		).toEqual({ status: "complete" });
		expect(setActive).toHaveBeenCalledWith({ session: "sess_test" });

		signIn.create.mockResolvedValue({ status: "needs_second_factor" });
		expect(
			await createCore2PasswordSignInAdapter(signIn, setActive).submit({
				identifier: "person@example.test",
				password: "secret",
			}),
		).toEqual({ status: "unsupported", clerkStatus: "needs_second_factor" });
	});
});

describe("resolveNativeAuthPhase", () => {
	it("keeps the guard loading until Clerk has resolved", () => {
		expect(resolveNativeAuthPhase({ isLoaded: false, isSignedIn: false })).toBe(
			"loading",
		);
		expect(
			resolveNativeAuthPhase({ isLoaded: true, isSignedIn: undefined }),
		).toBe("loading");
	});

	it("uses Clerk signed-in state independently of backend readiness", () => {
		expect(resolveNativeAuthPhase({ isLoaded: true, isSignedIn: true })).toBe(
			"signed-in",
		);
		expect(resolveNativeAuthPhase({ isLoaded: true, isSignedIn: false })).toBe(
			"signed-out",
		);
	});
});
