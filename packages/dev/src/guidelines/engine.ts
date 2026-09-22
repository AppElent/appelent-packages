import { randomUUID } from "node:crypto";
import {
	lstat,
	mkdir,
	open,
	readFile,
	realpath,
	rename,
	unlink,
	writeFile,
} from "node:fs/promises";
import { dirname, join } from "node:path";
import {
	canonicalText,
	digest,
	FILE_NAME,
	type GuidelineBundle,
	HASH_PATTERN,
	MAX_BUNDLE_BYTES,
	parseBundle,
	record,
	SET_ID,
	VERSION_PATTERN,
} from "./bundle";

const STATE = ".appelent/guidelines.json";
const LOCK = ".appelent/guidelines.lock";
const SHARED = "docs/guidelines/shared/";
const INDEX = `${SHARED}README.md`;
const APP = "docs/guidelines/app.md";
const START = "<!-- appelent-guidelines:start -->";
const END = "<!-- appelent-guidelines:end -->";
const APP_TEMPLATE =
	"# App-specific guidelines\n\nRecord this app's design decisions, examples, and deliberate exceptions here.\nFor an exception, name the shared rule, the chosen behavior, and the reason.\n";

type Receipt = {
	schemaVersion: 1;
	version: string;
	bundleHash: string;
	sets: string[];
	files: Record<string, string>;
	agentsBlockHash: string;
};
type Change = {
	path: string;
	action: "create" | "update" | "remove" | "unchanged";
	before: string | null;
	after: string | null;
};
export type GuidelinePlan = {
	version: string;
	sets: string[];
	changes: Change[];
	conflicts: string[];
};

function absent(error: unknown): boolean {
	return (error as NodeJS.ErrnoException).code === "ENOENT";
}
// Reject every symlink/reparse point in a managed path, including links within the repo.
async function safePath(root: string, relative: string): Promise<string> {
	if (
		relative
			.split("/")
			.some(
				(part) =>
					!part ||
					part === "." ||
					part === ".." ||
					part.includes("\\") ||
					part.includes(":"),
			)
	)
		throw new Error("Unsafe guideline path");
	let path = await realpath(root);
	for (const component of relative.split("/")) {
		path = join(path, component);
		try {
			if ((await lstat(path)).isSymbolicLink())
				throw new Error(`Guideline path is a symlink: ${relative}`);
		} catch (error) {
			if (!absent(error)) throw error;
		}
	}
	return path;
}
async function textAt(root: string, path: string): Promise<string | null> {
	const safe = await safePath(root, path);
	try {
		return await readFile(safe, "utf8");
	} catch (error) {
		if (absent(error)) return null;
		throw error;
	}
}
const hashText = (text: string) => digest(canonicalText(text));
function managedFile(path: string): boolean {
	if (path === INDEX) return true;
	if (!path.startsWith(SHARED)) return false;
	const parts = path.slice(SHARED.length).split("/");
	return (
		parts.length === 2 &&
		SET_ID.test(parts[0] ?? "") &&
		FILE_NAME.test(parts[1] ?? "")
	);
}
function parseReceipt(source: string): Receipt {
	const value: unknown = JSON.parse(source);
	if (
		!record(value) ||
		value.schemaVersion !== 1 ||
		typeof value.version !== "string" ||
		!VERSION_PATTERN.test(value.version) ||
		typeof value.bundleHash !== "string" ||
		!HASH_PATTERN.test(value.bundleHash) ||
		typeof value.agentsBlockHash !== "string" ||
		!HASH_PATTERN.test(value.agentsBlockHash) ||
		!Array.isArray(value.sets) ||
		!value.sets.length ||
		value.sets.some((set) => typeof set !== "string" || !SET_ID.test(set)) ||
		new Set(value.sets).size !== value.sets.length ||
		!record(value.files) ||
		!Object.hasOwn(value.files, INDEX)
	)
		throw new Error(
			"Invalid guideline receipt; restore it from Git before updating",
		);
	for (const [path, hash] of Object.entries(value.files)) {
		if (
			!managedFile(path) ||
			typeof hash !== "string" ||
			!HASH_PATTERN.test(hash) ||
			(path !== INDEX &&
				!value.sets.includes(path.slice(SHARED.length).split("/")[0]))
		)
			throw new Error("Invalid owned path in guideline receipt");
	}
	return value as Receipt;
}
function getBlock(text: string): string | null {
	const a = text.indexOf(START);
	const b = text.indexOf(END);
	if (a === -1 && b === -1) return null;
	if (
		a === -1 ||
		b < a ||
		text.indexOf(START, a + 1) !== -1 ||
		text.indexOf(END, b + 1) !== -1
	)
		throw new Error("Malformed guideline markers in AGENTS.md");
	return text.slice(a, b + END.length);
}
function blockText(): string {
	return `${START}\nBefore implementing or reviewing code, read docs/guidelines/shared/README.md\nand load the guideline sets relevant to the task. Read docs/guidelines/app.md\nfor app-specific decisions and documented exceptions.\n${END}`;
}
function indexText(bundle: GuidelineBundle, sets: string[]): string {
	const lines = [
		"# Shared guidelines",
		"",
		`Source: AppElent/agent-plugins; guideline release ${bundle.version}.`,
		"Managed by appelent guidelines. Propose shared changes in the source repository;",
		"record app-specific decisions and reasoned exceptions in ../app.md.",
		"",
		"Load only the sets relevant to the work:",
		"",
	];
	for (const name of sets) {
		const set = bundle.sets[name];
		if (!set) throw new Error(`Unknown guideline set: ${name}`);
		lines.push(`## ${name}`, "", set.when, "");
		for (const file of Object.keys(set.files))
			lines.push(`- [${file}](${name}/${file})`);
		lines.push("");
	}
	return canonicalText(lines.join("\n"));
}
export async function loadBundle(path: string): Promise<GuidelineBundle> {
	const handle = await open(path, "r");
	try {
		if ((await handle.stat()).size > MAX_BUNDLE_BYTES)
			throw new Error("Guideline bundle exceeds 2 MB");
		return parseBundle(JSON.parse(await handle.readFile("utf8")));
	} finally {
		await handle.close();
	}
}

export async function planGuidelines(
	root: string,
	bundle: GuidelineBundle,
	selected?: string[],
): Promise<GuidelinePlan> {
	bundle = parseBundle(bundle);
	const stateText = await textAt(root, STATE);
	const previous = stateText === null ? null : parseReceipt(stateText);
	const sets = [...new Set(selected ?? previous?.sets ?? [])].sort();
	if (!sets.length)
		throw new Error(
			"First installation requires at least one --set (general, web, or mobile)",
		);
	for (const set of sets)
		if (!Object.hasOwn(bundle.sets, set))
			throw new Error(`Unknown guideline set: ${set}`);
	const bundleHash = digest(JSON.stringify(bundle));
	const conflicts: string[] = [];
	if (
		previous?.version === bundle.version &&
		previous.bundleHash !== bundleHash
	)
		conflicts.push(
			`Release ${bundle.version} has changed content; publish a new guideline version`,
		);
	const desired: Record<string, string> = { [INDEX]: indexText(bundle, sets) };
	for (const name of sets) {
		for (const [file, content] of Object.entries(
			bundle.sets[name]?.files ?? {},
		))
			desired[`${SHARED}${name}/${file}`] = content;
	}
	const changes: Change[] = [];
	for (const path of [
		...new Set([
			...Object.keys(desired),
			...Object.keys(previous?.files ?? {}),
		]),
	].sort()) {
		const before = await textAt(root, path);
		const after = desired[path] ?? null;
		const oldHash = previous?.files[path];
		const currentHash = before === null ? null : hashText(before);
		if (before !== null && after !== null && currentHash === hashText(after)) {
			changes.push({ path, action: "unchanged", before, after: before });
			continue;
		}
		if (before !== null && currentHash !== oldHash)
			conflicts.push(
				`${path}: locally edited or not managed; move app-specific decisions to ${APP} and restore the shared copy before updating`,
			);
		changes.push({
			path,
			action:
				before === null
					? after === null
						? "unchanged"
						: "create"
					: after === null
						? "remove"
						: "update",
			before,
			after,
		});
	}
	const agents = await textAt(root, "AGENTS.md");
	const block = getBlock(agents ?? "");
	const nextBlock = blockText();
	if (
		block !== null &&
		hashText(block) !== hashText(nextBlock) &&
		hashText(block) !== previous?.agentsBlockHash
	)
		conflicts.push(
			"AGENTS.md: guideline instruction block was edited; restore that block before updating",
		);
	if (previous && block === null)
		conflicts.push(
			"AGENTS.md: managed guideline instruction block is missing; restore it before updating",
		);
	const nextAgents =
		block === null
			? `${agents ?? ""}${agents ? (agents.endsWith("\n") ? "\n" : "\n\n") : ""}${nextBlock}\n`
			: (agents as string).replace(block, nextBlock);
	changes.push({
		path: "AGENTS.md",
		action:
			agents === nextAgents
				? "unchanged"
				: agents === null
					? "create"
					: "update",
		before: agents,
		after: nextAgents,
	});
	const app = await textAt(root, APP);
	changes.push({
		path: APP,
		action: app === null ? "create" : "unchanged",
		before: app,
		after: app ?? APP_TEMPLATE,
	});
	const receipt: Receipt = {
		schemaVersion: 1,
		version: bundle.version,
		bundleHash,
		sets,
		files: Object.fromEntries(
			Object.entries(desired).map(([path, content]) => [
				path,
				hashText(content),
			]),
		),
		agentsBlockHash: hashText(nextBlock),
	};
	const nextState = `${JSON.stringify(receipt, null, 2)}\n`;
	changes.push({
		path: STATE,
		action:
			stateText === nextState
				? "unchanged"
				: stateText === null
					? "create"
					: "update",
		before: stateText,
		after: nextState,
	});
	return { version: bundle.version, sets, changes, conflicts };
}

async function writeAtomic(
	root: string,
	path: string,
	content: string,
): Promise<void> {
	const target = await safePath(root, path);
	await mkdir(dirname(target), { recursive: true });
	const temporary = `${target}.${randomUUID()}.tmp`;
	try {
		await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
		await safePath(root, path);
		await rename(temporary, target);
	} finally {
		await unlink(temporary).catch((error: unknown) => {
			if (!absent(error)) throw error;
		});
	}
}

export async function applyGuidelines(
	root: string,
	bundle: GuidelineBundle,
	selected?: string[],
): Promise<GuidelinePlan> {
	const initial = await planGuidelines(root, bundle, selected);
	if (
		initial.conflicts.length ||
		initial.changes.every((change) => change.action === "unchanged")
	)
		return initial;
	const lockPath = await safePath(root, LOCK);
	await mkdir(dirname(lockPath), { recursive: true });
	let lock: Awaited<ReturnType<typeof open>>;
	try {
		lock = await open(lockPath, "wx");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "EEXIST")
			throw new Error(
				"Guidelines are locked; confirm no apply is running before removing .appelent/guidelines.lock",
			);
		throw error;
	}
	try {
		const plan = await planGuidelines(root, bundle, selected);
		if (plan.conflicts.length) return plan;
		// Check all preconditions before any content write. The receipt is written last.
		for (const change of plan.changes)
			if ((await textAt(root, change.path)) !== change.before)
				throw new Error(
					`File changed during guideline planning: ${change.path}`,
				);
		for (const change of plan.changes) {
			if (change.action === "unchanged") continue;
			if ((await textAt(root, change.path)) !== change.before)
				throw new Error(`File changed during guideline apply: ${change.path}`);
			if (change.after === null)
				await unlink(await safePath(root, change.path));
			else await writeAtomic(root, change.path, change.after);
		}
		return plan;
	} finally {
		await lock.close();
		await unlink(lockPath);
	}
}

export async function checkGuidelines(
	root: string,
): Promise<{ version: string | null; sets: string[]; findings: string[] }> {
	const source = await textAt(root, STATE);
	if (source === null)
		return {
			version: null,
			sets: [],
			findings: [
				"No guideline installation recorded; run guidelines plan with --source and --set",
			],
		};
	const receipt = parseReceipt(source);
	const findings: string[] = [];
	for (const [path, hash] of Object.entries(receipt.files)) {
		const text = await textAt(root, path);
		if (text === null) findings.push(`${path}: missing`);
		else if (hashText(text) !== hash) findings.push(`${path}: locally edited`);
	}
	const block = getBlock((await textAt(root, "AGENTS.md")) ?? "");
	if (block === null || hashText(block) !== receipt.agentsBlockHash)
		findings.push("AGENTS.md: guideline instruction block missing or edited");
	if ((await textAt(root, APP)) === null) findings.push(`${APP}: missing`);
	return { version: receipt.version, sets: receipt.sets, findings };
}

export function publicPlan(plan: GuidelinePlan) {
	return {
		version: plan.version,
		sets: plan.sets,
		changes: plan.changes.map(({ path, action }) => ({ path, action })),
		conflicts: plan.conflicts,
	};
}
