export type CheckStatus = "pass" | "warn" | "fail" | "info";

export type DoctorCheck = {
	id: string;
	status: CheckStatus;
	summary: string;
	details?: string[];
};

export type DoctorReport = {
	projectRoot: string | null;
	summary: {
		pass: number;
		warn: number;
		fail: number;
		info: number;
	};
	checks: DoctorCheck[];
	migration: Array<{ id: string; description: string }>;
};

export function summarizeChecks(
	checks: DoctorCheck[],
): DoctorReport["summary"] {
	const summary = { pass: 0, warn: 0, fail: 0, info: 0 };
	for (const check of checks) summary[check.status]++;
	return summary;
}
