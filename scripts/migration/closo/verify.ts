import { runVerify } from "./cli";

try {
	const output = process.argv[2];
	if (!output) throw new Error("Pass the manifest path");
	await runVerify(output);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
	process.exit(1);
}
