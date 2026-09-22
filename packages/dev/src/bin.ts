import { runCli } from "./commands/runtime";

const result = await runCli(process.argv.slice(2));
process.exitCode = result.exitCode;
