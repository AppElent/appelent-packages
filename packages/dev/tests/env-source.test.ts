import { describe, expect, it } from "vitest";
import {
	EnvironmentSourceError,
	mergeInfisicalFolders,
	mergeSourceFolders,
	normalizeInfisicalExport,
} from "../src/env";

describe("environment source normalization", () => {
	it("normalizes supported shapes without losing empty, quoted, Unicode, or multiline values", () => {
		expect(
			normalizeInfisicalExport([
				{ secretKey: "EMPTY", secretValue: "" },
				{ key: "COMPLEX", value: "héllo 'quoted'\n$(unsafe)" },
			]),
		).toEqual({ EMPTY: "", COMPLEX: "héllo 'quoted'\n$(unsafe)" });
		expect(normalizeInfisicalExport({ ONE: { value: "1" }, TWO: "2" })).toEqual(
			{
				ONE: "1",
				TWO: "2",
			},
		);
	});

	it("rejects malformed values, duplicate rows, and prototype-shaped keys safely", () => {
		expect(() => normalizeInfisicalExport({ BAD: null })).toThrow(
			EnvironmentSourceError,
		);
		expect(() =>
			normalizeInfisicalExport([
				{ key: "DUP", value: "1" },
				{ key: "DUP", value: "2" },
			]),
		).toThrow("duplicate");
		const normalized = normalizeInfisicalExport(
			JSON.parse('{"__proto__":"safe","constructor":"also-safe"}'),
		);
		expect(Object.hasOwn(normalized, "__proto__")).toBe(true);
		expect(
			Object.getOwnPropertyDescriptor(normalized, "__proto__")?.value,
		).toBe("safe");
		expect({}.constructor).toBe(Object);
	});

	it("applies ordered folder precedence without mutating inputs", () => {
		const root = { SHARED: "root", ROOT: "yes" };
		const app = { SHARED: "app", APP: "yes" };
		expect(
			mergeSourceFolders([
				{ path: "/", values: root },
				{ path: "/gather", values: app },
			]),
		).toEqual({
			values: { SHARED: "app", ROOT: "yes", APP: "yes" },
			folders: { "/": root, "/gather": app },
			overrides: [{ name: "SHARED", from: "/", to: "/gather" }],
		});
		expect(mergeInfisicalFolders(root, app)).toEqual({
			values: { SHARED: "app", ROOT: "yes", APP: "yes" },
			overrides: ["SHARED"],
		});
		expect(root.SHARED).toBe("root");
	});
});
