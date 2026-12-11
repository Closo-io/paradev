import { parseCliArgs, runCli } from "./cli";

try {
	await runCli(parseCliArgs(process.argv.slice(2)));
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
