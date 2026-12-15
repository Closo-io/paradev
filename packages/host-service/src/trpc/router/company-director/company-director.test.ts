import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ChatRuntime } from "@superset/chat-runtime";
import {
	chatSessionsLocal,
	companyDirectorPlans,
	FakeHarness,
} from "@superset/chat-runtime";
import { createTestRuntime, waitFor } from "@superset/chat-runtime/testing";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import type { HostDb } from "../../../db";
import * as schema from "../../../db/schema";
import { TerminalAgentStore } from "../../../terminal-agents";
import type { HostServiceContext } from "../../../types";
import { sessionProjectsRouter } from "../session-projects/session-projects";
import { createChatSessionInWorkspace } from "../sessions/session-service";
import { sessionsRouter } from "../sessions/sessions";
import { companyDirectorRouter } from "./company-director";
import { proposeDirectorPlan } from "./company-director-service";

import {
	checkDueGoals,
	inspectWorkflow,
	myRequests,
	nextReview,
	submitRequest,
} from "./watch";

const WORKSPACE = "11111111-1111-4111-8111-111111111111";

// Feed real runtime events without starting an external agent.
class ActivityHarness extends FakeHarness {
	begin(at: number) {
		this.emit({ kind: "session", session: { status: "running" } });
		this.emit({
			kind: "turn",
			turn: { id: "current", status: "running", startedAtMs: at },
		});
	}
}
let latestHarness: ActivityHarness;
let home: string;
let runtime: ChatRuntime;
let ctx: HostServiceContext;
let caller: ReturnType<typeof companyDirectorRouter.createCaller>;

beforeEach(() => {
	home = mkdtempSync(join(tmpdir(), "company-director-test-"));
	process.env.SUPERSET_HOME_DIR = home;
	const sqlite = new Database(":memory:");
	const db = drizzle(sqlite, { schema }) as unknown as HostDb;
	migrate(db as never, {
		migrationsFolder: resolve(import.meta.dir, "../../../../drizzle"),
	});
	db.insert(schema.workspaces)
		.values({
			id: WORKSPACE,
			projectId: null,
			worktreePath: "/repo",
			branch: "main",
			name: "fixture",
			type: "session",
		})
		.run();
	db.insert(schema.hostAgentConfigs)
		.values([
			{
				id: "claude-config",
				presetId: "claude",
				command: "claude",
				promptTransport: "argv",
				label: "Claude",
				displayOrder: 0,
			},
			{
				id: "kimi-config",
				presetId: "kimi",
				command: "kimi",
				promptTransport: "argv",
				label: "Kimi",
				displayOrder: 1,
			},
		])
		.run();
	runtime = createTestRuntime({
		harnesses: new Map([
			[
				"kimi-acp",
				() =>
					(latestHarness = new ActivityHarness({
						start: [
							{
								kind: "session",
								session: {
									status: "idle",
									harnessSessionId: crypto.randomUUID(),
								},
							},
						],
						turns: Array.from({ length: 10 }, () => []),
					})),
			],
		]),
	});
	ctx = {
		db,
		organizationId: "00000000-0000-4000-8000-000000000000",
		runtime: { chat: () => runtime },
		terminalAgentStore: new TerminalAgentStore(),
		eventBus: { broadcastWorkspaceChanged() {} },
		isAuthenticated: true,
	} as unknown as HostServiceContext;
	caller = companyDirectorRouter.createCaller(ctx);
});

afterEach(async () => {
	await runtime.dispose();
	rmSync(home, { recursive: true, force: true });
});

async function newDialog(title?: string, projectId?: string) {
	const created = await createChatSessionInWorkspace(ctx, {
		workspaceId: WORKSPACE,
		agent: "kimi-config",
		...(title ? { title } : {}),
		...(projectId ? { projectId } : {}),
	});
	await waitFor(
		() => runtime.live.get(created.sessionId)?.state.status === "idle",
	);
	return created.sessionId;
}

import { nextWake, scheduleInput, setSchedule, wakeIfDue } from "./schedule";

describe("companyDirector", () => {
	test("scheduled reviews are opt-in, scoped and cannot spend twice or catch up a queue", async () => {
		const { sessionId } = await caller.getOrCreate();
		await waitFor(() => runtime.live.get(sessionId)?.state.status === "idle");
		const at = new Date(2026, 11, 5, 9, 0).getTime();
		const input = {
			sessionId,
			enabled: true,
			intervalMinutes: 30,
			dailyLimit: 1,
			startHour: 9,
			endHour: 17,
			rules: "Check for overdue goals",
		};
		expect((await caller.schedule()).schedule).toBeNull();
		expect(
			scheduleInput.safeParse({ ...input, intervalMinutes: 0 }).success,
		).toBe(false);
		expect(scheduleInput.safeParse({ ...input, rules: " " }).success).toBe(
			false,
		);
		expect(() =>
			setSchedule(ctx, { ...input, sessionId: "foreign" }, at),
		).toThrow();
		setSchedule(ctx, input, at);
		await wakeIfDue(ctx, at + 60000);
		expect((await caller.schedule()).schedule?.result).toBe("scheduled");
		const wake = at + 1800000;
		await Promise.all([wakeIfDue(ctx, wake), wakeIfDue(ctx, wake)]);
		const record = (await caller.schedule()).schedule;
		expect(record?.result).toBe("sent");
		expect(record?.lastAt).toBe(wake);
		expect(record?.nextAt).toBe(new Date(2026, 11, 6, 9).getTime());
		setSchedule(ctx, { ...input, enabled: false }, wake);
		await wakeIfDue(ctx, wake + 86400000);
		expect((await caller.schedule()).schedule?.result).toBe("off");
		expect(nextWake({ ...input, startHour: 22, endHour: 6 }, at, 0)).toBe(
			new Date(2026, 11, 5, 22).getTime(),
		);
	});
	test("a busy coordinator skips a scheduled review without queuing or consuming a launch", async () => {
		const { sessionId } = await caller.getOrCreate();
		await waitFor(() => runtime.live.get(sessionId)?.state.status === "idle");
		const at = Date.now();
		setSchedule(
			ctx,
			{
				sessionId,
				enabled: true,
				intervalMinutes: 15,
				dailyLimit: 2,
				startHour: 0,
				endHour: 24,
				rules: "Review",
			},
			at,
		);
		latestHarness.begin(at);
		await waitFor(
			() => runtime.live.get(sessionId)?.state.status === "running",
		);
		await wakeIfDue(ctx, at + 900000);
		expect((await caller.schedule()).schedule).toMatchObject({
			result: "busy",
			used: 0,
			lastAt: null,
		});
	});
	test("deduplicates proposals, isolates companies and shares only the explicit reply with the sender", async () => {
		const sender = await newDialog("Roadmap");
		const other = await newDialog("Unrelated");
		const submit = () =>
			submitRequest(ctx, sender, {
				title: "Reorganize",
				outcome: "Propose a tree",
			});
		const proposal = submit();
		expect(submit()).toEqual(proposal);
		expect((await caller.overview()).director.pendingRequests).toBe(1);
		const foreign = companyDirectorRouter.createCaller({
			...ctx,
			organizationId: "other",
		});
		expect((await foreign.board()).requests).toHaveLength(0);
		await expect(
			foreign.changeGoal({ action: "accept", id: proposal.id }),
		).rejects.toThrow();
		const accepted = await caller.changeGoal({
			action: "accept",
			id: proposal.id,
		});
		expect(
			(await caller.changeGoal({ action: "accept", id: proposal.id })).id,
		).toBe(accepted.id);
		expect((await caller.board()).goals).toHaveLength(1);
		expect(myRequests(ctx, other, {}).requests).toHaveLength(0);
		await caller.changeGoal({
			id: accepted.id,
			action: "complete",
			note: "private",
			reply: "Ready for review",
		});
		expect(myRequests(ctx, sender, {}).requests).toMatchObject([
			{ status: "completed", reply: "Ready for review" },
		]);
		expect(JSON.stringify(myRequests(ctx, sender, {}))).not.toContain(
			"private",
		);
		expect((await foreign.board()).goals).toHaveLength(0);
		await expect(foreign.goalHistory({ id: accepted.id })).rejects.toThrow();
	});
	test("coalesces missed reviews, respects deadlines and pauses without running any chat", async () => {
		const dueAt = Date.now() + 60000;
		const { id } = await caller.changeGoal({
			action: "create",
			title: "Launch",
			cadence: "monthly",
			dueAt,
			projectId: null,
		});
		expect(checkDueGoals(ctx, dueAt - 1)).toBe(0);
		expect(checkDueGoals(ctx, dueAt + 90 * 86400000)).toBe(1);
		expect(checkDueGoals(ctx, dueAt + 90 * 86400000)).toBe(0);
		expect((await caller.goalHistory({ id })).history).toHaveLength(2);
		await caller.changeGoal({ id, action: "pause" });
		expect(checkDueGoals(ctx, dueAt + 400 * 86400000)).toBe(0);
		await caller.changeGoal({ id, action: "resume" });
		expect((await caller.board()).goals[0]?.status).toBe("active");
		expect(runtime.commands.listSessions({})).toHaveLength(0);
	});
	test("quiet work is flagged from real activity and a scheduled check enters the review queue", async () => {
		const sessionId = await newDialog("Infrastructure review");
		latestHarness.begin(Date.now() - 2000);
		await waitFor(
			() => runtime.live.get(sessionId)?.turn?.status === "running",
		);
		runtime.db
			.update(chatSessionsLocal)
			.set({ updatedAt: Date.now() - 7200000 })
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.run();
		const audit = inspectWorkflow(ctx, {
			state: "quiet",
			query: "Infrastructure",
		});
		expect(audit.sessions.map((s) => s.sessionId)).toEqual([sessionId]);
		expect(
			inspectWorkflow(ctx, { state: "quiet", offset: 1 }).sessions,
		).toHaveLength(0);
		const { id } = await caller.changeGoal({
			action: "create",
			title: "Reliability",
			projectId: null,
			dueAt: null,
			cadence: "weekly",
		});
		expect((await caller.overview()).director.goalsForReview).toBe(0);
		expect(checkDueGoals(ctx, Date.now() + 8 * 86400000)).toBe(1);
		expect((await caller.overview()).director.goalsForReview).toBe(1);
		expect((await caller.goalHistory({ id })).history[0]?.quietIds).toEqual([
			sessionId,
		]);
	});
	test("returned work keeps the explicit clarification without committing an objective", async () => {
		const sid = await newDialog("Portfolio");
		const request = submitRequest(ctx, sid, {
			title: "Plan",
			outcome: "Align the teams",
		});
		await caller.changeGoal({
			action: "return",
			id: request.id,
			reply: "Which projects?",
		});
		expect(myRequests(ctx, sid, { id: request.id }).requests[0]).toMatchObject({
			status: "returned",
			reply: "Which projects?",
		});
		expect((await caller.board()).goals).toHaveLength(0);
	});
	test("calendar months clamp on leap day and recover the anchor", () => {
		const jan = Date.UTC(2028, 0, 31);
		const feb = nextReview(jan, "monthly", null);
		expect(feb).toBe(Date.UTC(2028, 1, 29));
		expect(nextReview(feb, "monthly", null, jan)).toBe(Date.UTC(2028, 2, 31));
	});
	test("skips terminal-only agents and validates explicit choices before allocating a workspace", async () => {
		ctx.db
			.insert(schema.hostAgentConfigs)
			.values({
				id: "shell",
				presetId: "custom",
				command: "/bin/sh",
				promptTransport: "argv",
				label: "Shell",
				displayOrder: -1,
			})
			.run();
		const before = ctx.db.select().from(schema.workspaces).all();
		await expect(caller.getOrCreate({ agent: "shell" })).rejects.toThrow(
			"unavailable for ACP",
		);
		expect(ctx.db.select().from(schema.workspaces).all()).toHaveLength(
			before.length,
		);
		const first = await caller.getOrCreate();
		expect(
			runtime.commands.getSession({ sessionId: first.sessionId }).session
				?.agentConfigId,
		).toBe("kimi-config");
	});

	test("get does not create a session; getOrCreate is idempotent under concurrency and picks a non-Claude agent", async () => {
		expect(await caller.get()).toEqual({ director: null });
		expect(runtime.db.select().from(chatSessionsLocal).all()).toHaveLength(0);

		const [first, second] = await Promise.all([
			caller.getOrCreate(),
			caller.getOrCreate(),
		]);
		expect(first.created).toBe(true);
		expect(second).toEqual({ ...first, created: false });
		await waitFor(
			() => runtime.live.get(first.sessionId)?.state.status === "idle",
		);

		const row = runtime.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionId, first.sessionId))
			.get();
		expect(row).toMatchObject({
			sessionKind: "company_lead",
			projectId: null,
			parentSessionId: null,
			relationType: "root",
			agentConfigId: "kimi-config",
			title: "Coordinator",
		});
		expect((await caller.get()).director?.sessionId).toBe(first.sessionId);
	});

	test("overview counts runs only as backgroundTasks, skips archived/closed, extracts ticket codes and lead report_ready", async () => {
		const director = await caller.getOrCreate();
		const projects = sessionProjectsRouter.createCaller(ctx);
		const closo = await projects.create({
			name: "Closo",
			path: join(home, "closo"),
		});
		const other = await projects.create({
			name: "Other",
			path: join(home, "other"),
		});
		const lead = await projects.createLead({
			projectId: closo.id,
			agent: "kimi-config",
		});
		await waitFor(
			() => runtime.live.get(lead.sessionId)?.state.status === "idle",
		);

		const runningSession = await newDialog(
			"OP-3599: проверка тикетов",
			closo.id,
		);
		const start = Date.now() - 2000;
		latestHarness.begin(start);
		await waitFor(
			() => runtime.live.get(runningSession)?.turn?.status === "running",
		);
		const sessions = sessionsRouter.createCaller(ctx);
		const list = () => sessions.listByProject({ projectId: closo.id });
		expect(
			(await list()).find((s) => s.sessionId === runningSession),
		).toMatchObject({ runningSince: start, status: "running", live: true });

		const run = runtime.commands.createSession({
			commandId: crypto.randomUUID(),
			scopeId: WORKSPACE,
			cwd: "/repo",
			harness: "kimi-acp",
			projectId: closo.id,
			sessionKind: "agent_run",
		});
		await waitFor(
			() => runtime.live.get(run.sessionId)?.state.status === "idle",
		);
		latestHarness.begin(start);
		await waitFor(
			() => runtime.live.get(run.sessionId)?.turn?.status === "running",
		);

		const archived = await newDialog("Архивная", closo.id);
		runtime.db
			.update(chatSessionsLocal)
			.set({ relationType: "archive" })
			.where(eq(chatSessionsLocal.sessionId, archived))
			.run();

		const closed = await newDialog("Закрытая", other.id);
		runtime.db
			.update(chatSessionsLocal)
			.set({ closedByUser: true })
			.where(eq(chatSessionsLocal.sessionId, closed))
			.run();

		runtime.journal.append(lead.sessionId, {
			type: "item",
			turnId: crypto.randomUUID(),
			item: {
				id: crypto.randomUUID(),
				kind: "agent_message",
				startedAtMs: 1,
				text: "Отчёт руководителя готов",
			},
		});

		const overview = await caller.overview();
		const closoSummary = overview.projects.find((p) => p.id === closo.id);
		expect(closoSummary).toMatchObject({
			leadSessionId: lead.sessionId,
			leadStatus: "report_ready",
			sessionCount: 2,
			runningCount: 1,
		});
		expect(closoSummary).not.toHaveProperty("backgroundTasks");
		expect(overview.stats).toEqual({
			running: 1,
			waiting: 0,
			unread: 1,
			backgroundTasks: 1,
		});
		expect(overview.attention).toHaveLength(1);
		expect(overview.attention[0]).toMatchObject({
			sessionId: runningSession,
			status: "running",
			code: "OP-3599",
		});
		expect(overview.director).toMatchObject({
			sessionId: director.sessionId,
			status: "calm",
		});
		await runtime.live.dispose(runningSession);
		runtime.db
			.update(chatSessionsLocal)
			.set({ status: "running" })
			.where(eq(chatSessionsLocal.sessionId, runningSession))
			.run();
		expect(
			(await list()).find((s) => s.sessionId === runningSession),
		).toMatchObject({ runningSince: null, status: "idle", live: false });
		expect((await caller.overview()).stats.running).toBe(0);
	});

	test("applies and undoes a reorganization plan reversibly, including project moves", async () => {
		const director = await caller.getOrCreate();
		const projects = sessionProjectsRouter.createCaller(ctx);
		const source = await projects.create({
			name: "Source",
			path: join(home, "source"),
		});
		const sessionId = await newDialog("Переезжающая сессия", source.id);
		const staleId = await newDialog("Старый стаб", source.id);

		const proposed = proposeDirectorPlan(ctx, {
			title: "Реорганизация",
			summary: "Перенести сессию в новый проект и архивировать стаб.",
			operations: [
				{
					kind: "create_project",
					label: "Создать проект Target",
					name: "Target",
				},
				{
					kind: "assign_lead",
					label: "Назначить руководителя Target",
					projectId: "placeholder",
				},
			],
		});
		const planId = proposed.planId;
		runtime.db
			.update(companyDirectorPlans)
			.set({
				operationsJson: JSON.stringify([
					{
						kind: "create_project",
						label: "Создать проект Target",
						name: "Target",
					},
					{
						kind: "assign_lead",
						label: "Назначить руководителя Target",
						projectId: source.id,
					},
					{
						kind: "move_sessions",
						label: "Перенести сессию в Source под руководителя",
						sessionIds: [sessionId],
						targetProjectId: source.id,
						parentSessionId: staleId,
					},
				]),
			})
			.where(eq(companyDirectorPlans.id, planId))
			.run();

		expect(director.sessionId).toBeTruthy();
		const applied = await caller.applyPlan({ planId });
		expect(applied.applied).toBe(3);
		const lead = runtime.db
			.select()
			.from(chatSessionsLocal)
			.where(eq(chatSessionsLocal.sessionKind, "project_lead"))
			.get();
		expect(lead?.projectId).toBe(source.id);
		expect(
			runtime.db
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, sessionId))
				.get(),
		).toMatchObject({
			projectId: source.id,
			parentSessionId: staleId,
			relationType: "subagent",
		});

		const repeat = await caller.applyPlan({ planId });
		expect(repeat).toEqual({ changeSetId: applied.changeSetId, applied: 0 });

		const undone = await caller.undoPlan({ planId });
		expect(undone).toEqual({ ok: true, conflicts: [] });
		expect(
			runtime.db
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, sessionId))
				.get(),
		).toMatchObject({
			projectId: source.id,
			parentSessionId: null,
			relationType: "root",
		});
		expect((await caller.getPlan({ planId }))?.status).toBe("undone");
	});

	test("restores the previous project on undo and reports conflicts on newer edits", async () => {
		await caller.getOrCreate();
		const projects = sessionProjectsRouter.createCaller(ctx);
		const a = await projects.create({ name: "A", path: join(home, "a") });
		const b = await projects.create({ name: "B", path: join(home, "b") });
		const sessionId = await newDialog("Сессия A", a.id);

		const { planId } = proposeDirectorPlan(ctx, {
			title: "Перенос в B",
			summary: "Перенести сессию в B",
			operations: [
				{
					kind: "move_sessions",
					label: "Перенести в B",
					sessionIds: [sessionId],
					targetProjectId: b.id,
				},
			],
		});
		const applied = await caller.applyPlan({ planId });
		expect(
			runtime.db
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, sessionId))
				.get()?.projectId,
		).toBe(b.id);

		runtime.db
			.update(chatSessionsLocal)
			.set({ parentSessionId: sessionId })
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.run();
		const conflicted = await caller.undoPlan({ planId });
		expect(conflicted.ok).toBe(false);
		expect(conflicted.conflicts.length).toBeGreaterThan(0);
		expect(
			runtime.db
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, sessionId))
				.get()?.parentSessionId,
		).toBe(sessionId);

		runtime.db
			.update(chatSessionsLocal)
			.set({ parentSessionId: null })
			.where(eq(chatSessionsLocal.sessionId, sessionId))
			.run();
		const cleanPlan = proposeDirectorPlan(ctx, {
			title: "Перенос обратно",
			summary: "Перенести в A",
			operations: [
				{
					kind: "move_sessions",
					label: "Перенести в A",
					sessionIds: [sessionId],
					targetProjectId: a.id,
				},
			],
		});
		await caller.applyPlan({ planId: cleanPlan.planId });
		expect((await caller.undoPlan({ planId: cleanPlan.planId })).ok).toBe(true);
		expect(
			runtime.db
				.select()
				.from(chatSessionsLocal)
				.where(eq(chatSessionsLocal.sessionId, sessionId))
				.get()?.projectId,
		).toBe(b.id);

		const dismissed = proposeDirectorPlan(ctx, {
			title: "Отклонить",
			summary: "Не применять",
			operations: [{ kind: "create_project", label: "Создать C", name: "C" }],
		});
		expect(await caller.dismissPlan({ planId: dismissed.planId })).toEqual({
			ok: true,
		});
		await expect(
			caller.applyPlan({ planId: dismissed.planId }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(applied.changeSetId).toBeTruthy();
	});
});
