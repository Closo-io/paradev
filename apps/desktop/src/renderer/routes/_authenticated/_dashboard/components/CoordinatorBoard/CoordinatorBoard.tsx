import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	formatDate,
	formatDateTime,
	formatRelativeTime,
} from "@superset/i18n/format";
import { cn } from "@superset/ui/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	ArrowUpRight,
	ChevronDown,
	ChevronRight,
	CircleCheck,
	Clock3,
	Inbox,
	Plus,
	RefreshCw,
	Target,
	X,
} from "lucide-react";
import { useState } from "react";
import {
	getHostServiceClientByUrl,
	type HostServiceClient,
} from "renderer/lib/host-service-client";
import { useOpenChatSession } from "../../hooks/useSessionProjects";
import {
	type CompanyDirectorOverview,
	useCompanyDirectorOverview,
} from "../DashboardSidebar/hooks/useCompanyDirector";
import "./CoordinatorBoard.css";

type Router = HostServiceClient["companyDirector"];
type Board = Awaited<ReturnType<Router["board"]["query"]>>;
type Goal = Board["goals"][number];
type Change = Parameters<Router["changeGoal"]["mutate"]>[0];
type Section = "goals" | "requests" | "running" | "waiting" | "unread";
type Overview = CompanyDirectorOverview;
type Open = (args: { scopeId: string; sessionId: string }) => Promise<void>;

export function CoordinatorBoard({
	sessionId,
	workspaceId,
	hostUrl,
	active,
}: {
	sessionId: string;
	workspaceId: string;
	hostUrl: string;
	active: boolean;
}) {
	const { overview } = useCompanyDirectorOverview();
	if (
		!overview ||
		overview.director.sessionId !== sessionId ||
		overview.director.workspaceId !== workspaceId
	)
		return null;
	return (
		<ConnectedBoard hostUrl={hostUrl} active={active} overview={overview} />
	);
}

function ConnectedBoard({
	hostUrl,
	active,
	overview,
}: {
	hostUrl: string;
	active: boolean;
	overview: Overview;
}) {
	const cache = useQueryClient();
	const open = useOpenChatSession();
	const api = getHostServiceClientByUrl(hostUrl).companyDirector;
	const queryKey = ["coordinator-board", hostUrl];
	const board = useQuery({
		queryKey,
		queryFn: () => api.board.query(),
		enabled: active,
		refetchInterval: active ? 15000 : false,
		staleTime: 5000,
		retry: false,
	});
	const refresh = () => {
		void cache.invalidateQueries({
			queryKey: ["company-director-overview", hostUrl],
		});
		void cache.invalidateQueries({ queryKey });
	};
	const change = useMutation({
		mutationFn: (input: Change) => api.changeGoal.mutate(input),
		retry: false,
		onSuccess: (_, input) => {
			refresh();
			if ("id" in input)
				void cache.invalidateQueries({
					queryKey: ["goal-history", hostUrl, input.id],
				});
		},
	});
	const [historyId, setHistoryId] = useState<string | null>(null);
	const history = useQuery({
		queryKey: ["goal-history", hostUrl, historyId],
		queryFn: () => api.goalHistory.query({ id: historyId ?? "" }),
		enabled: active && !!historyId,
		retry: false,
	});
	return (
		<BoardView
			data={board.data}
			overview={overview}
			pending={change.isPending}
			open={open}
			refresh={refresh}
			error={change.error ?? board.error ?? (historyId ? history.error : null)}
			change={async (input) => {
				try {
					await change.mutateAsync(input);
					return true;
				} catch {
					return false;
				}
			}}
			history={history.data?.history}
			historyId={historyId}
			toggleHistory={(id) => setHistoryId(id === historyId ? null : id)}
		/>
	);
}

type Props = {
	data?: Board;
	overview: Overview;
	open: Open;
	pending: boolean;
	refresh: () => void;
	error: unknown;
	change: (input: Change) => Promise<boolean>;
	history?: Awaited<ReturnType<Router["goalHistory"]["query"]>>["history"];
	historyId: string | null;
	toggleHistory: (id: string) => void;
};

export function BoardView({
	data,
	overview,
	open,
	pending,
	refresh,
	error,
	change,
	history,
	historyId,
	toggleHistory,
}: Props) {
	const { t } = useLingui();
	const [section, select] = useState<Section | null>(null);
	const [expanded, expand] = useState<string | null>(null);
	const [form, setForm] = useState<Goal | "new" | null>(null);
	const [filter, setFilter] = useState("");
	const [completed, showCompleted] = useState(false);
	const goals = data?.goals ?? [];
	const active = goals.filter((g) => g.status === "active");
	const overdue = (g: Goal) =>
		g.status === "active" && g.dueAt !== null && g.dueAt < Date.now();
	const requests = data?.requests ?? [];
	const labels = {
		goals: t({ message: "Goals" }),
		requests: t({ message: "Requests" }),
		waiting: t({ message: "Needs input" }),
		running: t({ message: "In progress" }),
		unread: t({ message: "Unread" }),
	};
	const frequency = {
		daily: t({ message: "Daily" }),
		weekly: t({ message: "Weekly" }),
		monthly: t({ message: "Monthly" }),
	};
	const next = t({ message: "Next check" });
	const due = t({ message: "Due date" });
	const plus = t({ message: "New goal" });
	const matches = (text: string) =>
		text.toLocaleLowerCase().includes(filter.trim().toLocaleLowerCase());
	const choose = (key: Section | null) => {
		select(key);
		setFilter("");
		setForm(null);
		expand(null);
		if (historyId) toggleHistory(historyId);
	};
	const counts = {
		goals: data ? active.length : undefined,
		requests: data ? requests.length : overview.director.pendingRequests,
		...overview.stats,
	};
	const rows = overview.attention.map((s) => ({
		...s,
		scopeId: s.workspaceId,
	}));
	for (const p of overview.projects) {
		if (!p.leadSessionId || !p.leadWorkspaceId) continue;
		const status =
			p.leadStatus === "working"
				? "running"
				: p.leadStatus === "waiting"
					? "waiting"
					: p.leadStatus === "report_ready"
						? "unread"
						: null;
		if (status)
			rows.push({
				sessionId: p.leadSessionId,
				scopeId: p.leadWorkspaceId,
				workspaceId: p.leadWorkspaceId,
				projectName: p.name,
				projectId: p.id,
				code: null,
				status,
				updatedAt: 0,
				title: t({ message: "Project lead" }),
			});
	}
	const shown = rows.filter(
		(s) => s.status === section && matches(`${s.title} ${s.projectName ?? ""}`),
	);
	const visible = goals
		.filter((g) => completed === (g.status === "done") && matches(g.title))
		.sort(
			(a, b) =>
				Number(overdue(b)) - Number(overdue(a)) ||
				(a.nextCheckAt ?? Infinity) - (b.nextCheckAt ?? Infinity),
		);
	const inbox = requests.filter((r) => matches(`${r.title} ${r.outcome}`));
	const canEdit = section === "goals" || section === "requests";
	const empty =
		section === "goals"
			? !visible.length
			: section === "requests"
				? !inbox.length
				: !shown.length;
	const nowLoading = canEdit && !data && !error;
	return (
		<section
			className="coordinator-board"
			aria-label={t({ message: "Coordinator" })}
		>
			<div className="mx-auto w-full max-w-[770px]">
				<div className="flex items-center gap-1">
					<div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
						{(
							["goals", "requests", "waiting", "running", "unread"] as const
						).map((key) => {
							const warn =
								(key === "requests" && !!counts.requests) ||
								(key === "waiting" && !!counts.waiting) ||
								(key === "goals" &&
									active.some(
										(g) => overdue(g) || g.latest?.reason === "scheduled",
									));
							return (
								<button
									type="button"
									key={key}
									className="watch-tab"
									aria-expanded={section === key}
									onClick={() => choose(section === key ? null : key)}
								>
									{key === "goals" ? (
										<Target size={14} />
									) : key === "requests" ? (
										<Inbox size={14} />
									) : null}
									{labels[key]}
									<span
										className={cn(
											"tabular-nums",
											warn
												? "font-medium text-amber-700 dark:text-amber-300"
												: "text-muted-foreground",
										)}
									>
										{counts[key] ?? "–"}
									</span>
								</button>
							);
						})}
					</div>
					<button
						type="button"
						title={plus}
						aria-label={plus}
						onClick={() => {
							choose("goals");
							showCompleted(false);
							setForm("new");
						}}
					>
						<Plus size={15} />
					</button>
					{section && (
						<button
							type="button"
							aria-label={t({ message: "Close" })}
							onClick={() => choose(null)}
						>
							<X size={14} />
						</button>
					)}
				</div>
				{section && (
					<div className="watch-body" key={section}>
						{!form && (
							<div className="mb-1 flex items-center gap-2">
								<input
									type="search"
									aria-label={t({ message: "Search" })}
									placeholder={t({ message: "Search" })}
									value={filter}
									onChange={(e) => setFilter(e.target.value)}
									className="min-w-0 flex-1"
								/>
								{section === "goals" && (
									<>
										<button
											type="button"
											onClick={() => showCompleted(!completed)}
											aria-pressed={completed}
										>
											<CircleCheck size={14} />
											{t({ message: "Completed" })}
										</button>
										<button
											type="button"
											className="watch-action"
											onClick={() => setForm("new")}
										>
											{plus}
										</button>
									</>
								)}
								<button
									type="button"
									aria-label={t({ message: "Refresh" })}
									onClick={refresh}
								>
									<RefreshCw size={13} />
								</button>
							</div>
						)}
						{error != null && (
							<div role="alert" className="break-words text-destructive">
								{errorMessage(error)}{" "}
								<button type="button" onClick={refresh}>
									{t({ message: "Retry" })}
								</button>
							</div>
						)}
						{nowLoading ? (
							<p>{t({ message: "Loading…" })}</p>
						) : form ? (
							<GoalForm
								key={form === "new" ? "new" : form.id}
								value={form}
								projects={overview.projects}
								pending={pending}
								close={() => setForm(null)}
								change={async (input) => {
									if (await change(input)) {
										setForm(null);
										setFilter("");
										showCompleted(false);
										return true;
									}
									return false;
								}}
							/>
						) : empty ? (
							<p className="px-2 py-3 text-muted-foreground">
								{!filter && section === "goals" && !completed
									? t({
											message:
												"Set a goal and choose how often to check progress.",
										})
									: t({ message: "No results" })}
							</p>
						) : section === "requests" ? (
							inbox.map((r) => (
								<article key={r.id}>
									<strong>{r.title}</strong>
									<p className="whitespace-pre-wrap">{r.outcome}</p>
									<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
										<time>{formatRelativeTime(r.createdAt)}</time>
										{r.workspaceId && (
											<button
												type="button"
												onClick={() =>
													void open({
														scopeId: r.workspaceId ?? "",
														sessionId: r.sourceSessionId,
													})
												}
											>
												<ArrowUpRight size={13} />
												{r.sourceTitle || t({ message: "Open chat" })}
											</button>
										)}
									</div>
									<form
										className="mt-1 flex flex-wrap gap-2"
										onSubmit={(e) => {
											e.preventDefault();
											const fields = new FormData(e.currentTarget);
											const reply = String(fields.get("reply") ?? "").trim();
											if (reply)
												void change({ action: "return", id: r.id, reply });
										}}
									>
										<input
											className="min-w-0 flex-1"
											name="reply"
											required
											pattern={".*\\S.*"}
											maxLength={1200}
											aria-label={t({ message: "Reply" })}
											placeholder={t({ message: "Reply" })}
										/>
										<button disabled={pending} type="submit">
											{t({ message: "Return for clarification" })}
										</button>
										<button
											disabled={pending}
											type="button"
											className="watch-action"
											onClick={async (e) => {
												if (!e.currentTarget.form) return;
												const reply = String(
													new FormData(e.currentTarget.form).get("reply") ?? "",
												).trim();
												if (
													await change({
														action: "accept",
														id: r.id,
														cadence: "weekly",
														...(reply ? { reply } : {}),
													})
												) {
													choose("goals");
													showCompleted(false);
												}
											}}
										>
											{t({ message: "Accept" })} · {frequency.weekly}
										</button>
									</form>
								</article>
							))
						) : section === "goals" ? (
							visible.map((g) => (
								<article key={g.id}>
									<button
										type="button"
										className="w-full text-left"
										onClick={() => expand(expanded === g.id ? null : g.id)}
										aria-expanded={expanded === g.id}
									>
										{expanded === g.id ? (
											<ChevronDown size={14} />
										) : (
											<ChevronRight size={14} />
										)}
										<span className="flex-1 font-medium">{g.title}</span>
										{g.latest?.reason === "scheduled" && (
											<span className="text-xs text-amber-700 dark:text-amber-300">
												{t({ message: "Ready for review" })}
											</span>
										)}
										{g.status !== "active" && (
											<span>
												{g.status === "done"
													? t({ message: "Completed" })
													: t({ message: "Paused" })}
											</span>
										)}
										{g.dueAt && (
											<span
												className={
													overdue(g)
														? "text-amber-700 dark:text-amber-300"
														: "text-muted-foreground"
												}
											>
												{overdue(g) ? t({ message: "Overdue" }) : due} ·{" "}
												{formatDate(g.dueAt)}
											</span>
										)}
									</button>
									<div className="ml-7 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
										<span>
											{g.projectId
												? (overview.projects.find((p) => p.id === g.projectId)
														?.name ?? t({ message: "Archived" }))
												: t({ message: "All projects" })}
										</span>
										<span>{frequency[g.cadence]}</span>
										{g.nextCheckAt && (
											<span>
												{next} · {formatDateTime(g.nextCheckAt)}
											</span>
										)}
										{!!g.latest?.waiting && (
											<span className="text-amber-700 dark:text-amber-300">
												{labels.waiting} · {g.latest.waiting}
											</span>
										)}
									</div>
									{expanded === g.id && (
										<div className="ml-7 mt-2 space-y-2">
											{g.source?.workspaceId && (
												<button
													type="button"
													onClick={() => {
														if (g.source?.workspaceId)
															void open({
																scopeId: g.source.workspaceId,
																sessionId: g.source.sourceSessionId,
															});
													}}
												>
													<ArrowUpRight size={13} />
													{g.source.title || t({ message: "Open chat" })}
												</button>
											)}
											{g.source && <p>{g.source.outcome}</p>}
											{g.source?.reply && (
												<p>
													{t({ message: "Reply" })} · {g.source.reply}
												</p>
											)}
											{g.latest && (
												<Findings sample={g.latest} rows={rows} open={open} />
											)}
											{g.note && g.note !== g.source?.outcome && (
												<p>{g.note}</p>
											)}
											{g.latest && (
												<p className="text-xs text-muted-foreground">
													{t({ message: "Last check" })} ·{" "}
													{formatDateTime(g.latest.at)} · {labels.running}{" "}
													{g.latest.running} · {labels.waiting}{" "}
													{g.latest.waiting} · {labels.unread} {g.latest.unread}
												</p>
											)}
											<div className="flex flex-wrap gap-1">
												<button
													type="button"
													onClick={() => toggleHistory(g.id)}
													aria-expanded={historyId === g.id}
												>
													<Clock3 size={13} />
													{t({ message: "History" })} · {g.checks}
												</button>
												<button type="button" onClick={() => setForm(g)}>
													{t({ message: "Edit" })}
												</button>
												<button
													type="button"
													disabled={pending}
													onClick={() =>
														void change({
															action:
																g.status === "active" ? "pause" : "resume",
															id: g.id,
														})
													}
												>
													{g.status === "active"
														? t({ message: "Pause" })
														: t({ message: "Resume" })}
												</button>
											</div>
											{g.status !== "done" && (
												<form
													className="flex flex-wrap gap-1"
													onSubmit={async (e) => {
														e.preventDefault();
														const form = e.currentTarget;
														const fields = new FormData(form);
														const note = String(
															fields.get("note") ?? "",
														).trim();
														const reply = String(
															fields.get("reply") ?? "",
														).trim();
														const action =
															(
																e.nativeEvent as SubmitEvent
															).submitter?.getAttribute("value") === "complete"
																? "complete"
																: "review";
														if (
															await change({
																action,
																id: g.id,
																...(note ? { note } : {}),
																...(reply ? { reply } : {}),
															})
														)
															form.reset();
													}}
												>
													<input
														name="note"
														className="min-w-32 flex-1"
														aria-label={t({ message: "Notes" })}
														placeholder={t({ message: "Notes" })}
														maxLength={1200}
													/>
													{g.source && (
														<input
															name="reply"
															className="min-w-32 flex-1"
															aria-label={t({ message: "Reply" })}
															placeholder={t({ message: "Reply" })}
															maxLength={1200}
														/>
													)}
													<button
														type="submit"
														value="review"
														disabled={pending}
													>
														{t({ message: "Check now" })}
													</button>
													<button
														type="submit"
														value="complete"
														disabled={pending}
														className="watch-action"
													>
														{t({ message: "Done" })}
													</button>
												</form>
											)}
											{historyId === g.id && (
												<ol className="space-y-1 text-xs text-muted-foreground">
													{history?.map((h, i) => (
														<li key={`${h.at}-${history.length - i}`}>
															{formatDateTime(h.at)} · {labels.running}{" "}
															{h.running} · {labels.waiting} {h.waiting} ·{" "}
															{labels.unread} {h.unread}
															<Findings sample={h} rows={rows} open={open} />
															{h.note && (
																<p className="text-foreground">{h.note}</p>
															)}
														</li>
													)) ?? t({ message: "Loading…" })}
												</ol>
											)}
										</div>
									)}
								</article>
							))
						) : (
							shown.map((s) => (
								<button
									type="button"
									className="w-full text-left"
									key={s.sessionId}
									onClick={() =>
										void open({ scopeId: s.scopeId, sessionId: s.sessionId })
									}
								>
									<span className="min-w-0 flex-1 truncate">{s.title}</span>
									<span className="truncate text-xs text-muted-foreground">
										{s.projectName}
									</span>
									<ArrowUpRight size={13} />
								</button>
							))
						)}
					</div>
				)}
			</div>
		</section>
	);
}

function Findings({
	sample,
	rows,
	open,
}: {
	sample: NonNullable<Goal["latest"]>;
	rows: { scopeId: string; sessionId: string; title: string }[];
	open: Open;
}) {
	const { t } = useLingui();
	const groups = [
		{ label: t({ message: "Still waiting" }), ids: sample.repeatedIds },
		{ label: t({ message: "No update for an hour" }), ids: sample.quietIds },
	];
	return (
		<>
			{groups.map(({ label, ids }) =>
				ids?.length ? (
					<div
						key={label}
						className="text-xs text-amber-700 dark:text-amber-300"
					>
						{label} · {ids.length}{" "}
						{ids.map((id) => {
							const row = rows.find((r) => r.sessionId === id);
							return row ? (
								<button
									type="button"
									key={id}
									className="text-foreground"
									onClick={() => void open(row)}
								>
									<ArrowUpRight size={12} />
									{row.title}
								</button>
							) : null;
						})}
					</div>
				) : null,
			)}
		</>
	);
}

function GoalForm({
	value,
	projects,
	pending,
	change,
	close,
}: {
	value: Goal | "new";
	projects: Overview["projects"];
	pending: boolean;
	change: Props["change"];
	close: () => void;
}) {
	const { t } = useLingui();
	const goal = value === "new" ? null : value;
	const date = goal?.dueAt ? new Date(goal.dueAt) : null;
	return (
		<form
			className="space-y-2 py-2"
			onSubmit={(e) => {
				e.preventDefault();
				const fields = new FormData(e.currentTarget);
				const title = String(fields.get("title") ?? "").trim();
				if (!title) return;
				const projectId = String(fields.get("projectId") || "") || null;
				const cadence = fields.get("cadence") as Goal["cadence"];
				const due = fields.get("due");
				const dueAt = due
					? new Date(`${String(due)}T23:59:59.999`).getTime()
					: null;
				const settings = { title, cadence, projectId, dueAt };
				void change(
					goal
						? { action: "edit", id: goal.id, ...settings }
						: { action: "create", ...settings },
				);
			}}
		>
			<input
				className="w-full"
				aria-label={t({ message: "Title" })}
				name="title"
				required
				maxLength={200}
				defaultValue={goal?.title ?? ""}
				placeholder={t({ message: "Expected outcome" })}
			/>
			<div className="flex flex-wrap items-center gap-2">
				<select
					className="min-w-0 max-w-full flex-1"
					name="projectId"
					aria-label={t({ message: "All projects" })}
					defaultValue={goal?.projectId ?? ""}
				>
					<option value="">{t({ message: "All projects" })}</option>
					{projects.map((p) => (
						<option key={p.id} value={p.id}>
							{p.name}
						</option>
					))}
				</select>
				<select
					name="cadence"
					aria-label={t({ message: "Schedule" })}
					defaultValue={goal?.cadence ?? "weekly"}
				>
					<option value="daily">{t({ message: "Daily" })}</option>
					<option value="weekly">{t({ message: "Weekly" })}</option>
					<option value="monthly">{t({ message: "Monthly" })}</option>
				</select>
				<input
					type="date"
					name="due"
					aria-label={t({ message: "Due date" })}
					defaultValue={
						date
							? new Date(date.getTime() - date.getTimezoneOffset() * 60000)
									.toISOString()
									.slice(0, 10)
							: ""
					}
				/>
				<button type="button" onClick={close}>
					{t({ message: "Cancel" })}
				</button>
				<button className="watch-action" type="submit" disabled={pending}>
					{t({ message: "Save" })}
				</button>
			</div>
		</form>
	);
}
