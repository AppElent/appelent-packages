import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runWorkspaceCommand } from "../src/workspace/process";

const roots: string[] = [];
afterEach(async () => {
	vi.unstubAllEnvs();
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});
async function fixture(source: string) {
	const root = await mkdtemp(join(tmpdir(), "appelent process test "));
	roots.push(root);
	const pkg = join(root, "node_modules/pnpm");
	await mkdir(pkg, { recursive: true });
	await writeFile(
		join(pkg, "package.json"),
		JSON.stringify({ bin: { pnpm: "cli.cjs" } }),
	);
	await writeFile(join(pkg, "cli.cjs"), source);
	return root;
}
describe("workspace process execution", () => {
	it("keeps arguments separate and removes inherited deployment credentials", async () => {
		const root = await fixture(
			"console.log(JSON.stringify({args:process.argv.slice(2),key:process.env.CONVEX_DEPLOY_KEY??null}));",
		);
		vi.stubEnv("CONVEX_DEPLOY_KEY", "must-not-inherit");
		const result = await runWorkspaceCommand({
			tool: "pnpm",
			args: ["with spaces", "$(not-a-shell)"],
			cwd: root,
			removeEnv: ["CONVEX_DEPLOY_KEY"],
		});
		expect(result.status).toBe("ok");
		if (result.status === "ok")
			expect(JSON.parse(result.stdout)).toEqual({
				args: ["with spaces", "$(not-a-shell)"],
				key: null,
			});
	});
	it.runIf(process.platform === "win32")(
		"resolves a global npm shim without npm_execpath",
		async () => {
			const installed = await fixture("console.log('standalone-pnpm');");
			const bare = await mkdtemp(join(tmpdir(), "appelent bare process "));
			roots.push(bare);
			vi.stubEnv("PATH", installed);
			vi.stubEnv("npm_execpath", "");
			const result = await runWorkspaceCommand({
				tool: "pnpm",
				args: ["--version"],
				cwd: bare,
			});
			expect(result).toEqual({ status: "ok", stdout: "standalone-pnpm\n" });
		},
	);
	it("terminates child writers before a timed-out command returns", async () => {
		const root = await fixture(`const {spawn}=require('node:child_process');
   spawn(process.execPath,['-e',"setTimeout(()=>require('node:fs').writeFileSync('late-write','bad'),1500)"],{stdio:'inherit'});
   setInterval(()=>{},1000);`);
		const result = await runWorkspaceCommand({
			tool: "pnpm",
			args: [],
			cwd: root,
			timeoutMs: 300,
		});
		expect(result.status).toBe("failed");
		await new Promise((resolve) => setTimeout(resolve, 1800));
		await expect(readFile(join(root, "late-write"))).rejects.toMatchObject({
			code: "ENOENT",
		});
	});
});
