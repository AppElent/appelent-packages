import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { assertSafeProjectPath, atomicWrite } from "./files";
import { destinationLabel } from "./manifest";
import type {
	EnvironmentManifest,
	EnvironmentOperation,
	EnvironmentPlacement,
} from "./types";

export const OWNERSHIP_PATH = ".appelent/env-state.json";
export type OwnershipRecord = {
	app: string;
	environment: string;
	destination: string;
	names: string[];
};
export type OwnershipState = { schemaVersion: 1; records: OwnershipRecord[] };

export async function readOwnership(root: string): Promise<OwnershipState> {
	await assertSafeProjectPath(root, OWNERSHIP_PATH);
	let text: string;
	try {
		text = await readFile(join(root, OWNERSHIP_PATH), "utf8");
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT")
			return { schemaVersion: 1, records: [] };
		throw new Error("Environment ownership state could not be read");
	}
	const state = JSON.parse(text) as OwnershipState;
	if (
		state?.schemaVersion !== 1 ||
		!Array.isArray(state.records) ||
		state.records.some(
			(record) =>
				!record ||
				typeof record.app !== "string" ||
				typeof record.environment !== "string" ||
				typeof record.destination !== "string" ||
				!Array.isArray(record.names) ||
				record.names.some(
					(name) =>
						typeof name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name),
				),
		)
	)
		throw new Error("Environment ownership state is invalid");
	return state;
}

export async function writeOwnership(
	root: string,
	state: OwnershipState,
): Promise<void> {
	await atomicWrite(
		root,
		OWNERSHIP_PATH,
		`${JSON.stringify(state, null, 2)}\n`,
	);
}

export function recordWritten(
	state: OwnershipState,
	app: string,
	environment: string,
	destination: string,
	names: string[],
): void {
	let record = state.records.find(
		(item) =>
			item.app === app &&
			item.environment === environment &&
			item.destination === destination,
	);
	if (!record) {
		record = { app, environment, destination, names: [] };
		state.records.push(record);
	}
	record.names = [...new Set([...record.names, ...names])].sort();
}

export function recordRemoved(
	state: OwnershipState,
	app: string,
	environment: string,
	destination: string,
	name: string,
): void {
	for (const record of state.records)
		if (
			record.app === app &&
			record.environment === environment &&
			record.destination === destination
		)
			record.names = record.names.filter((value) => value !== name);
}

/** Only prior successful writes prove ownership. Active routes and other owners win. */
export function planOwnedRemovals(
	manifest: EnvironmentManifest,
	environment: string,
	placements: EnvironmentPlacement[],
	state: OwnershipState,
	prNumber?: string,
): (EnvironmentOperation & { name: string })[] {
	const destinations = new Set(
		placements
			.filter((item) =>
				["file", "convex", "worker"].includes(item.destination.kind),
			)
			.map((item) => destinationLabel(item.destination)),
	);
	const active = new Set<string>();
	for (const target of manifest.ENVIRONMENTS)
		for (const placement of manifest.placementsFor(target, { prNumber }))
			active.add(
				`${destinationLabel(placement.destination)}\0${placement.name}`,
			);
	const operations: (EnvironmentOperation & { name: string })[] = [];
	for (const record of state.records) {
		if (
			record.app !== manifest.ENV_CONFIG.appName ||
			record.environment !== environment ||
			!destinations.has(record.destination)
		)
			continue;
		for (const name of record.names) {
			if (active.has(`${record.destination}\0${name}`)) continue;
			if (
				state.records.some(
					(other) =>
						other !== record &&
						other.destination === record.destination &&
						other.names.includes(name),
				)
			)
				continue;
			operations.push({
				action: "remove",
				destination: record.destination,
				name,
			});
		}
	}
	return operations;
}
