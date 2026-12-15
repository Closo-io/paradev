import { sessionProjectRules, sessionProjects } from "@superset/chat-runtime";
import {
	applySessionFixes,
	runSessionAudit,
	SESSION_FIX_LIMIT,
} from "../trpc/router/session-hygiene/hygiene-service";
import { getSessionRules } from "../trpc/router/session-hygiene/rules-service";
import type { HostServiceContext } from "../types";

const DEFAULT_DEBOUNCE_MS = 30_000;
const DEFAULT_SWEEP_MS = 60_000;
const AUTO_APPLY_COOLDOWN_MS = 60_000;

export class SessionHygieneScheduler {
	private readonly timers = new Map<string, ReturnType<typeof setTimeout>>();
	private readonly lastAuditAt = new Map<string, number>();
	private readonly cooldownUntil = new Map<string, number>();
	private readonly sweep: ReturnType<typeof setInterval> | null = null;
	private disposed = false;

	constructor(
		private readonly options: {
			ctx: HostServiceContext;
			debounceMs?: number;
			sweepIntervalMs?: number | null;
			now?: () => number;
		},
	) {
		const sweepMs = options.sweepIntervalMs ?? DEFAULT_SWEEP_MS;
		if (sweepMs > 0) {
			this.sweep = setInterval(() => this.runDueAudits(), sweepMs);
			this.sweep.unref?.();
		}
	}

	scheduleProject(projectId: string): void {
		if (this.disposed) return;
		const rules = getSessionRules(this.options.ctx, projectId);
		if (rules.autoFixMode === "off" || rules.auditIntervalMinutes === 0) return;
		const existing = this.timers.get(projectId);
		if (existing) clearTimeout(existing);
		const timer = setTimeout(() => {
			this.timers.delete(projectId);
			this.scheduleAudit(projectId, "debounce");
		}, this.options.debounceMs ?? DEFAULT_DEBOUNCE_MS);
		timer.unref?.();
		this.timers.set(projectId, timer);
	}

	runDueAudits(now = this.now()): void {
		if (this.disposed) return;
		const chat = this.options.ctx.runtime.chat?.();
		if (!chat) return;
		const projects = chat.db
			.select({ id: sessionProjects.id })
			.from(sessionProjects)
			.all();
		const storedIntervals = new Map(
			chat.db
				.select({
					projectId: sessionProjectRules.projectId,
					minutes: sessionProjectRules.auditIntervalMinutes,
				})
				.from(sessionProjectRules)
				.all()
				.map((row) => [row.projectId, row.minutes]),
		);
		for (const project of projects) {
			const minutes = storedIntervals.get(project.id) ?? 60;
			if (minutes <= 0) continue;
			const last = this.lastAuditAt.get(project.id) ?? 0;
			if (now - last >= minutes * 60_000)
				this.scheduleAudit(project.id, "sweep");
		}
	}

	private scheduleAudit(
		projectId: string,
		trigger: "debounce" | "sweep",
	): void {
		void this.auditProject(projectId, trigger).catch((error: unknown) => {
			console.warn(
				"[session-hygiene] Background audit failed",
				projectId,
				error,
			);
		});
	}

	async auditProject(
		projectId: string,
		trigger: "debounce" | "sweep" | "manual",
	): Promise<void> {
		if (this.disposed) return;
		const now = this.now();
		if ((this.cooldownUntil.get(projectId) ?? 0) > now) return;
		this.lastAuditAt.set(projectId, now);
		const rules = getSessionRules(this.options.ctx, projectId);
		if (
			trigger !== "manual" &&
			(rules.autoFixMode === "off" || rules.auditIntervalMinutes === 0)
		)
			return;
		const proposals = runSessionAudit(this.options.ctx, projectId);
		const safe = proposals.filter((proposal) => proposal.risk === "safe");
		if (rules.autoFixMode === "auto_safe" && safe.length > 0) {
			// A proposal can move or archive a session. Do not silently split
			// one oversized automatic change into many independent undo sets.
			if (safe.length > SESSION_FIX_LIMIT) {
				console.warn(
					"[session-hygiene] Large audit left for review",
					projectId,
					safe.length,
				);
				return;
			}
			this.cooldownUntil.set(projectId, now + AUTO_APPLY_COOLDOWN_MS);
			await applySessionFixes(this.options.ctx, {
				projectId,
				proposals: safe,
				actor: "automation",
				summary: `Auto-fixed ${safe.length} session hygiene issue${safe.length === 1 ? "" : "s"}`,
			});
		}
	}

	dispose(): void {
		this.disposed = true;
		for (const timer of this.timers.values()) clearTimeout(timer);
		this.timers.clear();
		if (this.sweep) clearInterval(this.sweep);
	}

	private now(): number {
		return this.options.now?.() ?? Date.now();
	}
}
