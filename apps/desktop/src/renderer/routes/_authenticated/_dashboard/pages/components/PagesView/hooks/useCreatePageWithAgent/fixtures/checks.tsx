import { beforeEach, describe, expect, mock, test } from "bun:test";
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { AgentSelectAgent } from "renderer/components/AgentSelect";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const router = await import("@tanstack/react-router");

const claude = {
	id: "uuid-claude",
	label: "Claude Code",
	presetId: "claude",
	iconId: "claude",
};
const kimi = {
	id: "uuid-kimi",
	label: "Kimi Code",
	presetId: "kimi",
	iconId: "kimi",
};
const codex = {
	id: "uuid-codex",
	label: "Codex",
	presetId: "codex",
	iconId: "codex",
};
const custom = { id: "uuid-custom", label: "Custom", presetId: "custom" };

let agents: AgentSelectAgent[] = [claude, kimi, codex];
let storedAgent: string | null = null;
let chatEnabled = true;
const storedWrites: string[] = [];
const submit = mock((_args: unknown) => ({
	workspaceId: "ws-1",
	completed: Promise.resolve({ ok: true }),
}));
const navigate = mock(() => Promise.resolve());
const showError = mock(() => {});

mock.module("renderer/hooks/useAcpChatEnabled", () => ({
	useResolveAcpChatEnabled: () => async () => chatEnabled,
}));
mock.module("renderer/hooks/useAgentChoices", () => ({
	useAgentChoices: () => ({ agents, isFetched: true }),
}));
mock.module(
	"renderer/routes/_authenticated/providers/LocalHostServiceProvider",
	() => ({
		useLocalHostService: () => ({
			machineId: "host-1",
			activeHostUrl: "http://localhost:1234",
			hostServiceStatus: "running",
		}),
	}),
);
mock.module("renderer/stores/workspace-creates", () => ({
	useWorkspaceCreates: () => ({ submit }),
}));
mock.module("@tanstack/react-router", () => ({
	...router,
	useNavigate: () => navigate,
}));
mock.module("@superset/ui/sonner", () => ({ toast: { error: showError } }));

const { useCreatePageWithAgent } = await import("../useCreatePageWithAgent");

let hook!: ReturnType<typeof useCreatePageWithAgent>;
let options: Parameters<typeof useCreatePageWithAgent>[0] = {};

function Probe() {
	hook = useCreatePageWithAgent(options);
	return null;
}

let container: HTMLDivElement | null = null;
async function renderProbe() {
	if (!container) {
		container = document.createElement("div");
		document.body.appendChild(container);
	}
	const root = createRoot(container);
	await act(async () => {
		root.render(<Probe />);
	});
}

beforeEach(async () => {
	agents = [claude, kimi, codex];
	storedAgent = null;
	chatEnabled = true;
	storedWrites.length = 0;
	options = { projectId: "proj-1", projectName: "Closo Core" };
	Object.defineProperty(window, "localStorage", {
		configurable: true,
		value: {
			getItem: () => storedAgent,
			setItem: (_key: string, value: string) => {
				storedWrites.push(value);
				storedAgent = value;
			},
		},
	});
	submit.mockClear();
	navigate.mockClear();
	showError.mockClear();
	await renderProbe();
});

describe("useCreatePageWithAgent", () => {
	test("defaults to Kimi instead of Claude and opens in chat with project context", async () => {
		expect(hook.selectedAgentId).toBe("uuid-kimi");
		expect(hook.selectedAgentSupportsChat).toBe(true);

		await act(async () => {
			await hook.handleCreateWithAgent();
		});

		const args = submit.mock.calls[0]?.[0] as {
			hostId: string;
			snapshot: {
				projectId: string | null;
				agents: Array<{ agent: string; prompt: string; surface?: string }>;
			};
		};
		expect(args.hostId).toBe("host-1");
		expect(args.snapshot.projectId).toBe("proj-1");
		expect(args.snapshot.agents[0]?.agent).toBe("uuid-kimi");
		expect(args.snapshot.agents[0]?.surface).toBe("chat");
		expect(args.snapshot.agents[0]?.prompt).toContain('project "Closo Core"');
		expect(storedWrites).toContain("uuid-kimi");
	});

	test("lets the user switch agents and persists the choice", async () => {
		await act(async () => {
			hook.setSelectedAgentId("uuid-codex");
		});
		expect(storedAgent).toBe("uuid-codex");
		expect(hook.selectedAgentId).toBe("uuid-codex");

		await act(async () => {
			await hook.handleCreateWithAgent();
		});
		const args = submit.mock.calls[0]?.[0] as {
			snapshot: {
				agents: Array<{ agent: string; prompt: string; surface?: string }>;
			};
		};
		expect(args.snapshot.agents[0]).toEqual({
			agent: "uuid-codex",
			prompt: expect.any(String),
			surface: "chat",
		});
	});

	test("respects a stored Claude choice but allows switching away", async () => {
		storedAgent = "uuid-claude";
		await renderProbe();
		expect(hook.selectedAgentId).toBe("uuid-claude");

		await act(async () => {
			await hook.handleCreateWithAgent("uuid-kimi");
		});
		const args = submit.mock.calls[0]?.[0] as {
			snapshot: { agents: Array<{ agent: string }> };
		};
		expect(args.snapshot.agents[0]?.agent).toBe("uuid-kimi");
	});

	test("omits the chat surface for terminal-only agents", async () => {
		agents = [claude, custom];
		storedAgent = "uuid-custom";
		await renderProbe();
		expect(hook.selectedAgentSupportsChat).toBe(false);

		await act(async () => {
			await hook.handleCreateWithAgent();
		});
		const args = submit.mock.calls[0]?.[0] as {
			snapshot: { agents: Array<Record<string, unknown>> };
		};
		expect(args.snapshot.agents[0]?.agent).toBe("uuid-custom");
		expect(args.snapshot.agents[0]).not.toHaveProperty("surface");
	});
});
