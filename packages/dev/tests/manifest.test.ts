import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
	isSafeProjectPath,
	planManifestMigration,
	resolveProjectPath,
	validateManifest,
} from "../src/project/manifest";

describe("appelent manifest", () => {
	it("loads legacy feature records and preserves unknown data", () => {
		const legacy = {
			features: {
				baseline: { version: 5, steps: [6, 9], future: "preserve" },
				guidance: { version: 2, steps: [1], options: { mode: "review" } },
			},
			futureRoot: { enabled: true },
		};
		const result = validateManifest(legacy);
		expect(result).toBe(legacy);
		expect(JSON.parse(JSON.stringify(result))).toEqual(legacy);
	});

	it.each([
		[{ features: [] }, "features must be an object"],
		[{ features: { auth: { version: 0 } } }, "positive integer"],
		[
			{ features: { auth: { version: 1, steps: [1, 1] } } },
			"unique positive integers",
		],
		[
			{ features: {}, targets: { web: { path: "../outside" } } },
			"must stay inside",
		],
		[{ features: {}, envManifest: ".env.local" }, "TypeScript path inside"],
	])("rejects malformed known fields without echoing values", (value, message) => {
		expect(() => validateManifest(value)).toThrow(message);
	});

	it("accepts safe paths on every host and rejects foreign absolute paths", () => {
		expect(isSafeProjectPath("apps/..foo/package")).toBe(true);
		expect(isSafeProjectPath("apps/mobile")).toBe(true);
		expect(isSafeProjectPath("apps/../web")).toBe(false);
		expect(isSafeProjectPath("../outside")).toBe(false);
		expect(isSafeProjectPath("apps/../../outside")).toBe(false);
		expect(isSafeProjectPath("C:relative")).toBe(false);
		expect(isSafeProjectPath("C:\\outside")).toBe(false);
		expect(isSafeProjectPath("\\\\server\\share")).toBe(false);
		expect(isSafeProjectPath("/outside")).toBe(false);
		expect(isSafeProjectPath("bad\u0000path")).toBe(false);
		expect(resolveProjectPath(process.cwd(), "..foo")).toBe(
			resolve(process.cwd(), "..foo"),
		);
	});

	it("keeps published schema path rules aligned with runtime validation", () => {
		const schema = JSON.parse(
			readFileSync(new URL("../appelent.schema.json", import.meta.url), "utf8"),
		) as {
			properties: {
				targets: {
					additionalProperties: { properties: { path: { pattern: string } } };
				};
				envManifest: { pattern: string };
			};
		};
		const targetPattern = new RegExp(
			schema.properties.targets.additionalProperties.properties.path.pattern,
		);
		const envPattern = new RegExp(schema.properties.envManifest.pattern);
		for (const path of ["apps/mobile", "apps/..foo"]) {
			expect(targetPattern.test(path)).toBe(isSafeProjectPath(path));
		}
		for (const path of ["apps/../web", "C:relative", "../outside", "/root"]) {
			expect(targetPattern.test(path)).toBe(false);
			expect(isSafeProjectPath(path)).toBe(false);
		}
		expect(envPattern.test("env.manifest.ts")).toBe(true);
		expect(envPattern.test(".env.local")).toBe(false);
	});

	it("produces a metadata-only migration plan", () => {
		const manifest = validateManifest({
			features: {
				privateFeature: { version: 1, options: { token: "secret" } },
			},
		});
		const serialized = JSON.stringify(
			planManifestMigration(manifest, { envManifestDetected: true }),
		);
		expect(serialized).toContain("add-schema-version");
		expect(serialized).not.toContain("secret");
		expect(serialized).not.toContain("privateFeature");
	});
});
