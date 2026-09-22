import { spawn } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path";
import type { ProcessResult, ProcessRunner, ProcessSpec } from "./types";

type Resolved = { command: string; prefix: string[] };
async function exists(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}

async function resolveExternal(name: string): Promise<Resolved | null> {
	if (isAbsolute(name))
		return (await exists(name)) ? { command: name, prefix: [] } : null;
	const extensions = process.platform === "win32" ? [".exe", ""] : [""];
	for (const folder of (process.env.PATH ?? "").split(delimiter))
		for (const extension of extensions) {
			const candidate = join(folder, `${name}${extension}`);
			if (await exists(candidate)) return { command: candidate, prefix: [] };
		}
	return null;
}

const packageByTool = {
	convex: "convex",
	wrangler: "wrangler",
	eas: "eas-cli",
} as const;
async function resolvePackageBin(
	root: string,
	tool: keyof typeof packageByTool,
): Promise<Resolved | null> {
	let cursor = root;
	while (true) {
		const packageName = packageByTool[tool];
		const packageJson = join(
			cursor,
			"node_modules",
			packageName,
			"package.json",
		);
		try {
			const parsed = JSON.parse(await readFile(packageJson, "utf8")) as {
				bin?: string | Record<string, string>;
			};
			const bin =
				typeof parsed.bin === "string" ? parsed.bin : parsed.bin?.[tool];
			if (bin)
				return {
					command: process.execPath,
					prefix: [resolve(dirname(packageJson), bin)],
				};
		} catch {
			/* continue toward root */
		}
		const parent = dirname(cursor);
		if (parent === cursor) return null;
		cursor = parent;
	}
}

async function resolveTool(spec: ProcessSpec): Promise<Resolved | null> {
	if (spec.tool === "convex" || spec.tool === "wrangler" || spec.tool === "eas")
		return resolvePackageBin(spec.cwd, spec.tool);
	return resolveExternal(spec.tool);
}

export const runProcess: ProcessRunner = async (
	spec,
): Promise<ProcessResult> => {
	const executable = await resolveTool(spec);
	if (!executable) return { status: "missing" };
	const childEnv = { ...process.env };
	for (const name of spec.removeEnv ?? []) delete childEnv[name];
	return new Promise((done) => {
		const maximumOutput = 8 * 1024 * 1024;
		let stdout = "";
		let settled = false;
		let timer: NodeJS.Timeout | undefined;
		const finish = (result: ProcessResult) => {
			if (settled) return;
			settled = true;
			if (timer) clearTimeout(timer);
			done(result);
		};
		const child = spawn(
			executable.command,
			[...executable.prefix, ...spec.args],
			{
				cwd: spec.cwd,
				env: childEnv,
				shell: false,
				stdio: ["pipe", "pipe", "pipe"],
				windowsHide: true,
			},
		);
		timer = setTimeout(() => {
			child.kill();
			finish({ status: "failed" });
		}, 120_000);
		timer.unref();
		child.stdout.setEncoding("utf8");
		child.stdout.on("data", (chunk: string) => {
			if (settled) return;
			stdout += chunk;
			if (stdout.length > maximumOutput) {
				child.kill();
				finish({ status: "failed" });
			}
		});
		child.stderr.resume();
		child.stdin.on("error", () => {
			// EPIPE is expected when a provider exits before consuming all input.
		});
		child.on("error", (error: NodeJS.ErrnoException) =>
			finish({
				status:
					error.code === "ENOENT"
						? "missing"
						: error.code === "EACCES"
							? "denied"
							: "failed",
			}),
		);
		child.on("close", (code) =>
			finish(code === 0 ? { status: "ok", stdout } : { status: "failed" }),
		);
		child.stdin.end(spec.input);
	});
};
