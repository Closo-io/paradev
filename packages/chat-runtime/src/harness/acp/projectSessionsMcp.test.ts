import { describe, expect, test } from "bun:test";
import {
	isParadevSessionsPermission,
	resolveSessionMcpServers,
	withLeadSessionInstructions,
	withProjectLeadInstructions,
} from "./projectSessionsMcp";

const httpServer = {
	type: "http" as const,
	name: "paradev-sessions",
	url: "http://127.0.0.1:48018/mcp/project-sessions",
	headers: [{ name: "Authorization", value: "Bearer token" }],
};

describe("resolveSessionMcpServers", () => {
	test("passes HTTP MCP servers unless the agent explicitly lacks HTTP support", () => {
		expect(resolveSessionMcpServers([httpServer], {})).toEqual([httpServer]);
		expect(
			resolveSessionMcpServers([httpServer], {
				mcpCapabilities: { http: true },
			}),
		).toEqual([httpServer]);
		expect(
			resolveSessionMcpServers([httpServer], {
				mcpCapabilities: { http: false },
			}),
		).toEqual([]);
	});
});

describe("isParadevSessionsPermission", () => {
	test("matches MCP permission titles and tool names", () => {
		expect(
			isParadevSessionsPermission({
				title: "mcp__paradev-sessions__list_project_sessions",
			}),
		).toBe(true);
		expect(
			isParadevSessionsPermission({
				toolCall: { title: "paradev-sessions: organize_project_sessions" },
			}),
		).toBe(true);
		expect(
			isParadevSessionsPermission({
				subject: { toolCall: { name: "delegate_task" } },
			}),
		).toBe(true);
		expect(isParadevSessionsPermission({ title: "Bash: ls -la" })).toBe(false);
		expect(isParadevSessionsPermission({ title: "Write file" })).toBe(false);
	});

	test("auto-allows company director MCP tools only for known director tools", () => {
		expect(
			isParadevSessionsPermission({
				title: "mcp__paradev-director__list_company_overview",
			}),
		).toBe(true);
		expect(
			isParadevSessionsPermission({ serverName: "paradev-director" }),
		).toBe(true);
		expect(
			isParadevSessionsPermission({
				toolCall: { title: "paradev-director: propose_reorganization" },
			}),
		).toBe(true);
		expect(
			isParadevSessionsPermission({
				title: "mcp__paradev-director__delete_everything",
			}),
		).toBe(false);
	});
});

describe("withProjectLeadInstructions", () => {
	test("prepends native tool guidance only for project leads", () => {
		expect(withProjectLeadInstructions("dialog", "handoff")).toBe("handoff");
		expect(withProjectLeadInstructions("project_lead", undefined)).toContain(
			"paradev-sessions",
		);
		expect(withProjectLeadInstructions("project_lead", "handoff")).toStartWith(
			"handoff",
		);
	});

	test("adds director guidance only for company_lead", () => {
		expect(withLeadSessionInstructions("dialog", "handoff")).toBe("handoff");
		expect(withLeadSessionInstructions("company_lead", undefined)).toContain(
			"paradev-director",
		);
		expect(withLeadSessionInstructions("project_lead", undefined)).toContain(
			"paradev-sessions",
		);
	});
});
