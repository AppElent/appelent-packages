import { expect, it } from "vitest";
import {
	mergeTopLevelYamlList,
	mergeTopLevelYamlScalar,
	parseJsonc,
	replaceManagedBlock,
	safeRelativePath,
} from "../src/recipes/files";

it("parses JSONC punctuation inside strings without rewriting it", () => {
	expect(
		parseJsonc('{"value":",}","url":"https://example.com/a/*b",}')?.value,
	).toEqual({ value: ",}", url: "https://example.com/a/*b" });
	expect(parseJsonc('{/* keep */"value":1}')?.hasComments).toBe(true);
	expect(parseJsonc('{"url":"https://example.com"}')?.hasComments).toBe(false);
});
it("merges block YAML lists idempotently while keeping comments and quoted wildcards", () => {
	const original =
		'# policy\nminimumReleaseAgeExclude: # private scope\n  - "@appelent/*" # keep\nminimumReleaseAge: 4320\n';
	const next = mergeTopLevelYamlList(original, "minimumReleaseAgeExclude", [
		"@appelent/*",
		"example",
	]);
	if (next === null) throw new Error("Expected supported YAML");
	expect(next).toContain('"@appelent/*" # keep');
	expect(next).toContain('- "example"');
	expect(next).toContain("minimumReleaseAge: 4320");
	expect(
		mergeTopLevelYamlList(next, "minimumReleaseAgeExclude", [
			"@appelent/*",
			"example",
		]),
	).toBe(next);
	expect(mergeTopLevelYamlScalar(next, "minimumReleaseAge", 4320)).toBe(next);
});
it("conflicts on custom scalars and unsupported YAML rather than adding duplicate keys", () => {
	for (const source of [
		'packages: ["apps/*"]\n',
		'packages: &x\n  - "apps/*"\n',
		"packages:\n  - *x\n",
		"packages:\n  x: true\n",
		'packages:\n  - a\n"packages":\n  - b\n',
	])
		expect(mergeTopLevelYamlList(source, "packages", ["apps/*"])).toBeNull();
	expect(
		mergeTopLevelYamlScalar(
			"minimumReleaseAge: 100\n",
			"minimumReleaseAge",
			4320,
		),
	).toBeNull();
});
it("rejects unsafe paths and ambiguous managed blocks", () => {
	for (const path of [
		"../outside",
		"C:\\outside",
		"\\\\server\\file",
		"line\nbreak",
	])
		expect(safeRelativePath(path)).toBe(false);
	expect(() =>
		replaceManagedBlock(
			"<!-- appelent-x:start --><!-- appelent-x:start --><!-- appelent-x:end -->",
			"x",
			"new",
		),
	).toThrow();
});
