import { readFile } from "node:fs/promises";
import ts from "typescript";
import type { DoctorCheck } from "./types";

type StaticValue =
	| string
	| number
	| boolean
	| null
	| StaticValue[]
	| StaticObject;
type StaticObject = { [key: string]: StaticValue };

function propertyName(node: ts.PropertyName): string | null {
	if (ts.isIdentifier(node) || ts.isStringLiteral(node)) return node.text;
	return null;
}

function unwrap(node: ts.Expression): ts.Expression {
	if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) {
		return unwrap(node.expression);
	}
	if (ts.isParenthesizedExpression(node)) return unwrap(node.expression);
	return node;
}

function staticValue(node: ts.Expression): StaticValue | undefined {
	const value = unwrap(node);
	if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
		return value.text;
	}
	if (ts.isNumericLiteral(value)) return Number(value.text);
	if (value.kind === ts.SyntaxKind.TrueKeyword) return true;
	if (value.kind === ts.SyntaxKind.FalseKeyword) return false;
	if (value.kind === ts.SyntaxKind.NullKeyword) return null;
	if (ts.isPrefixUnaryExpression(value) && ts.isNumericLiteral(value.operand)) {
		return value.operator === ts.SyntaxKind.MinusToken
			? -Number(value.operand.text)
			: Number(value.operand.text);
	}
	if (ts.isArrayLiteralExpression(value)) {
		const items: StaticValue[] = [];
		for (const element of value.elements) {
			if (ts.isSpreadElement(element)) return undefined;
			const parsed = staticValue(element);
			if (parsed === undefined) return undefined;
			items.push(parsed);
		}
		return items;
	}
	if (ts.isObjectLiteralExpression(value)) {
		const object: StaticObject = {};
		for (const property of value.properties) {
			if (!ts.isPropertyAssignment(property)) return undefined;
			const name = propertyName(property.name);
			const parsed = staticValue(property.initializer);
			if (name === null || parsed === undefined) return undefined;
			object[name] = parsed;
		}
		return object;
	}
	return undefined;
}

function isObject(value: StaticValue | undefined): value is StaticObject {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArray(value: StaticValue | undefined): string[] | null {
	if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
		return null;
	}
	return value as string[];
}

export async function checkEnvironmentManifest(
	path: string,
): Promise<DoctorCheck[]> {
	let source: string;
	try {
		source = await readFile(path, "utf8");
	} catch {
		return [
			{
				id: "environment.manifest",
				status: "fail",
				summary: "The declared environment manifest cannot be read",
			},
		];
	}

	const sourceFile = ts.createSourceFile(
		"env.manifest.ts",
		source,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.TS,
	);
	const parseDiagnostics = (
		sourceFile as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }
	).parseDiagnostics;
	if (parseDiagnostics.length > 0) {
		return [
			{
				id: "environment.syntax",
				status: "fail",
				summary: "The environment manifest contains TypeScript syntax errors",
				details: parseDiagnostics.map((diagnostic) => {
					const point = sourceFile.getLineAndCharacterOfPosition(
						diagnostic.start ?? 0,
					);
					return `TS${diagnostic.code} at ${point.line + 1}:${point.character + 1}`;
				}),
			},
		];
	}

	const exports = new Map<string, StaticValue | undefined>();
	for (const statement of sourceFile.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		const exported = statement.modifiers?.some(
			(modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
		);
		if (!exported) continue;
		for (const declaration of statement.declarationList.declarations) {
			if (ts.isIdentifier(declaration.name) && declaration.initializer) {
				exports.set(
					declaration.name.text,
					staticValue(declaration.initializer),
				);
			}
		}
	}

	const checks: DoctorCheck[] = [];
	const environments = stringArray(exports.get("ENVIRONMENTS"));
	const consumers = stringArray(exports.get("CONSUMERS"));
	const entries = exports.get("ENTRIES");
	for (const [name, value] of [
		["ENVIRONMENTS", environments],
		["CONSUMERS", consumers],
		["ENTRIES", Array.isArray(entries) ? entries : null],
	] as const) {
		if (value === null || value === undefined) {
			checks.push({
				id: `environment.export.${name.toLowerCase()}`,
				status: "fail",
				summary: `${name} must be a statically declared exported array`,
			});
		}
	}
	if (!environments || !consumers || !Array.isArray(entries)) return checks;

	const seenKeys = new Set<string>();
	const placements = new Set<string>();
	let validEntries = 0;
	for (let index = 0; index < entries.length; index++) {
		const entry = entries[index];
		if (!isObject(entry)) {
			checks.push({
				id: `environment.entry.${index}`,
				status: "fail",
				summary: `Environment entry ${index + 1} is not statically inspectable`,
			});
			continue;
		}
		const key = entry.key;
		const secret = entry.secret;
		const lands = entry.lands;
		if (
			typeof key !== "string" ||
			typeof secret !== "boolean" ||
			!isObject(lands)
		) {
			checks.push({
				id: `environment.entry.${index}`,
				status: "fail",
				summary: `Environment entry ${index + 1} is missing key, secret, or lands metadata`,
			});
			continue;
		}
		validEntries++;
		if (seenKeys.has(key)) {
			checks.push({
				id: `environment.entry.${index}.duplicate-key`,
				status: "fail",
				summary: "Environment entries contain a duplicate logical key",
			});
		}
		seenKeys.add(key);
		for (const [consumer, landing] of Object.entries(lands)) {
			if (!consumers.includes(consumer) || !isObject(landing)) {
				checks.push({
					id: `environment.entry.${index}.consumer`,
					status: "fail",
					summary:
						"An environment entry uses an undeclared or malformed consumer",
				});
				continue;
			}
			const name = landing.name;
			const landingEnvironments = stringArray(landing.environments);
			if (typeof name !== "string" || landingEnvironments === null) {
				checks.push({
					id: `environment.entry.${index}.${consumer}`,
					status: "fail",
					summary: "An environment landing is missing its name or environments",
				});
				continue;
			}
			if (landingEnvironments.some((item) => !environments.includes(item))) {
				checks.push({
					id: `environment.entry.${index}.${consumer}.environment`,
					status: "fail",
					summary: "An environment landing names an undeclared environment",
				});
			}
			if (
				secret &&
				["vite-build", "expo-build", "expo-local"].includes(consumer)
			) {
				checks.push({
					id: `environment.entry.${index}.${consumer}.visibility`,
					status: "fail",
					summary: "A secret is routed to a public client consumer",
				});
			}
			if (consumer === "vite-build" && !name.startsWith("VITE_")) {
				checks.push({
					id: `environment.entry.${index}.${consumer}.prefix`,
					status: "fail",
					summary: "A Vite client variable does not use the VITE_ prefix",
				});
			}
			if (
				["expo-build", "expo-local"].includes(consumer) &&
				!name.startsWith("EXPO_PUBLIC_")
			) {
				checks.push({
					id: `environment.entry.${index}.${consumer}.prefix`,
					status: "fail",
					summary:
						"An Expo client variable does not use the EXPO_PUBLIC_ prefix",
				});
			}
			for (const environment of landingEnvironments) {
				const placement = `${consumer}\0${environment}\0${name}`;
				if (placements.has(placement)) {
					checks.push({
						id: `environment.entry.${index}.${consumer}.collision`,
						status: "fail",
						summary: "Two environment entries collide at one consumer",
					});
				}
				placements.add(placement);
			}
		}
	}

	checks.unshift({
		id: "environment.manifest",
		status: "pass",
		summary: `Environment manifest has ${validEntries} statically inspectable entries`,
	});
	checks.push({
		id: "environment.static-limitations",
		status: "warn",
		summary:
			"Static inspection cannot prove destinations returned by functions or provider state",
	});
	return checks;
}
