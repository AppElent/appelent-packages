import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { applyHostPlan, planHost, runHostCli } from "../src/hosts";

const roots: string[] = [];
async function fixture(config: unknown) {
	const root = await mkdtemp(join(tmpdir(), "appelent host "));
	roots.push(root);
	await writeFile(join(root, "t3.json"), JSON.stringify(config));
	return root;
}
afterEach(async () => {
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});
it("merges one synchronous T3 action preserving host preferences and custom actions", async () => {
	const root = await fixture({
		defaultThreadEnvMode: "local",
		unknown: { keep: true },
		scripts: [
			{ name: "Run", command: "custom command", icon: "play", custom: true },
		],
	});
	const plan = await planHost(root, "t3");
	expect(plan.changed).toBe(true);
	expect((await applyHostPlan(root, plan)).status).toBe("configured");
	const config = JSON.parse(await readFile(join(root, "t3.json"), "utf8"));
	expect(config).toMatchObject({
		defaultThreadEnvMode: "local",
		unknown: { keep: true },
	});
	expect(config.scripts[0]).toMatchObject({
		command: "custom command",
		custom: true,
	});
	expect(config.scripts[1]).toMatchObject({
		runOnWorktreeCreate: true,
		async: false,
		command: "appelent workspace prepare --editor t3",
	});
	expect((await planHost(root, "t3")).changed).toBe(false);
});
it("requires explicit selection to replace automatic parent env copying", async () => {
	const root = await fixture({
		scripts: [
			{
				name: "Copy env",
				command: 'Copy-Item "$env:T3CODE_PROJECT_ROOT/.env.local" .env.local',
				runOnWorktreeCreate: true,
				icon: "custom",
			},
		],
	});
	expect((await planHost(root, "t3")).status).toBe("conflict");
	const plan = await planHost(root, "t3", { replaceAction: "Copy env" });
	expect((await applyHostPlan(root, plan)).status).toBe("configured");
	const config = JSON.parse(await readFile(join(root, "t3.json"), "utf8"));
	expect(config.scripts).toHaveLength(1);
	expect(config.scripts[0].icon).toBe("custom");
});
it("refuses stale or customized host settings without clobbering them", async () => {
	const root = await fixture({ scripts: [] });
	const plan = await planHost(root, "t3");
	const changed = JSON.stringify({ scripts: [], custom: "new" });
	await writeFile(join(root, "t3.json"), changed);
	expect((await applyHostPlan(root, plan)).status).toBe("conflict");
	expect(await readFile(join(root, "t3.json"), "utf8")).toBe(changed);
	await writeFile(
		join(root, "t3.json"),
		JSON.stringify({
			scripts: [{ name: "Appelent workspace setup", command: "custom" }],
		}),
	);
	expect((await planHost(root, "t3")).status).toBe("conflict");
});
it("reports Orca registration as pending unless a native adapter verifies it", async () => {
	const root = await fixture({ scripts: [] });
	const plan = await planHost(root, "orca");
	expect((await applyHostPlan(root, plan)).status).toBe(
		"registration-required",
	);
	const register = vi.fn(async () => ({ verified: true }));
	expect(
		(await applyHostPlan(root, plan, { registerOrcaHooks: register })).status,
	).toBe("configured");
	expect(register).toHaveBeenCalledWith(root, {
		setup: "appelent workspace prepare --editor orca",
		archive: "appelent workspace clean",
	});
});
it("emits redacted host plans and never writes on dry run", async () => {
	const root = await fixture({
		unknown: "fixture-private-config",
		scripts: [],
	});
	const original = await readFile(join(root, "t3.json"), "utf8");
	const lines: string[] = [];
	const result = await runHostCli(["apply", "t3", "--json", "--dry-run"], {
		root,
		io: { writeOut: (v) => lines.push(v), writeErr: () => undefined },
	});
	expect(result.exitCode).toBe(0);
	expect(JSON.parse(lines.join("")).result.status).toBe("planned");
	expect(lines.join("")).not.toContain("fixture-private-config");
	expect(await readFile(join(root, "t3.json"), "utf8")).toBe(original);
});
