// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { createNativeI18n } from "../native";

const messages = { en: { greeting: "Hello" }, nl: { greeting: "Hoi" } };
const locales = ["en", "nl"] as const;

describe("createNativeI18n", () => {
	it("prefers a valid stored locale over device order", () => {
		const runtime = createNativeI18n({
			locales,
			fallback: "en",
			messages,
			getDeviceLocales: () => [{ languageTag: "en-US" }, "nl-NL"],
			readStoredLocale: () => "nl",
		});
		expect(runtime.readInitialLocale()).toBe("nl");
		expect(runtime.hasExplicitLocaleChoice()).toBe(true);
	});

	it("falls back safely for invalid storage and unavailable device APIs", () => {
		const runtime = createNativeI18n({
			locales,
			fallback: "en",
			messages,
			getDeviceLocales: () => {
				throw new Error("native module unavailable");
			},
			readStoredLocale: () => "de",
		});
		expect(runtime.readInitialLocale()).toBe("en");
		expect(runtime.hasExplicitLocaleChoice()).toBe(false);
	});

	it("reads and writes the provider synchronously around first paint", () => {
		let stored: string | undefined;
		const writeStoredLocale = vi.fn((locale: (typeof locales)[number]) => {
			stored = locale;
		});
		const runtime = createNativeI18n({
			locales,
			fallback: "en",
			messages,
			getDeviceLocales: () => "nl-NL,en-US",
			readStoredLocale: () => stored,
			writeStoredLocale,
		});
		function Probe() {
			const value = runtime.useI18n();
			return (
				<button type="button" onClick={() => value.setLocale("en")}>
					{value.locale}:{value.messages.greeting}
				</button>
			);
		}
		render(
			<runtime.LocaleProvider>
				<Probe />
			</runtime.LocaleProvider>,
		);
		expect(screen.getByRole("button").textContent).toBe("nl:Hoi");
		act(() => fireEvent.click(screen.getByRole("button")));
		expect(screen.getByRole("button").textContent).toBe("en:Hello");
		expect(writeStoredLocale).toHaveBeenCalledWith("en");
	});
});
