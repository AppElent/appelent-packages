export type { DoctorDependencies } from "./checks/doctor";
export { runDoctor } from "./checks/doctor";
export type { Candidate, ScanReport } from "./checks/scan";
export { scanProject } from "./checks/scan";
export type { ToolProbe, ToolProbeResult } from "./checks/tools";
export type { DoctorCheck, DoctorReport } from "./checks/types";
export type { CliEnvelope, CliIo, RunOptions } from "./commands/runtime";
export {
	EXIT,
	OUTPUT_SCHEMA_VERSION,
	runCli,
	VERSION,
} from "./commands/runtime";
export type {
	AppelentManifest,
	FeatureDeclaration,
	ManifestDocument,
	MigrationOperation,
	TargetDeclaration,
	TargetKind,
} from "./project/manifest";
export {
	CURRENT_SCHEMA_VERSION,
	isSafeProjectPath,
	loadManifest,
	MANIFEST_FILE,
	ManifestValidationError,
	planManifestMigration,
	resolveProjectPath,
	validateManifest,
} from "./project/manifest";
