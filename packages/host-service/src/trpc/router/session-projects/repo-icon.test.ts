import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { findRepoIconDataUrl } from "./repo-icon";

let dir: string;

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "repo-icon-test-"));
});

afterEach(() => {
	rmSync(dir, { recursive: true, force: true });
});

describe("findRepoIconDataUrl", () => {
	test("picks favicon.svg or logo.png from the repo as a data URI and ignores files outside it", () => {
		mkdirSync(join(dir, "public"), { recursive: true });
		writeFileSync(join(dir, "public/favicon.svg"), "<svg/>");
		writeFileSync(join(dir, "secret.svg"), "<svg/>");
		const url = findRepoIconDataUrl([dir]);
		expect(url).toBe(
			`data:image/svg+xml;base64,${Buffer.from("<svg/>").toString("base64")}`,
		);
		expect(findRepoIconDataUrl(["../outside"])).toBeNull();
	});
});
