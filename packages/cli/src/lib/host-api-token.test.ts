import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { withLocalHostService } from "./host/test-helpers";
import { readHostApiCredentials, readHostApiToken } from "./host-api-token";

const ORG = "org-host-token";
let hostResult: { token: string; apiUrl?: string } = { token: "host-jwt" };

withLocalHostService(ORG, {
	"host.apiToken": () => hostResult,
});

const originalEnv = {
	SUPERSET_ORGANIZATION_ID: process.env.SUPERSET_ORGANIZATION_ID,
	SUPERSET_WORKSPACE_ID: process.env.SUPERSET_WORKSPACE_ID,
	SUPERSET_SANDBOX_WORKSPACE_ID: process.env.SUPERSET_SANDBOX_WORKSPACE_ID,
};

beforeEach(() => {
	process.env.SUPERSET_ORGANIZATION_ID = ORG;
	process.env.SUPERSET_WORKSPACE_ID = "ws-1";
	delete process.env.SUPERSET_SANDBOX_WORKSPACE_ID;
	hostResult = {
		token: "host-jwt",
		apiUrl: "https://paradev-api.example.com/",
	};
});

afterEach(() => {
	for (const [key, value] of Object.entries(originalEnv)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

describe("readHostApiCredentials", () => {
	test("returns the host token and API URL without a trailing slash", async () => {
		expect(await readHostApiCredentials()).toEqual({
			token: "host-jwt",
			apiUrl: "https://paradev-api.example.com",
		});
	});

	test("returns apiUrl: null for an older host that only returns a token", async () => {
		hostResult = { token: "host-jwt" };
		expect(await readHostApiCredentials()).toEqual({
			token: "host-jwt",
			apiUrl: null,
		});
	});

	test("returns null outside a workspace", async () => {
		delete process.env.SUPERSET_WORKSPACE_ID;
		expect(await readHostApiCredentials()).toBeNull();
	});
});

describe("readHostApiToken", () => {
	test("still returns only the token", async () => {
		expect(await readHostApiToken()).toBe("host-jwt");
	});
});
