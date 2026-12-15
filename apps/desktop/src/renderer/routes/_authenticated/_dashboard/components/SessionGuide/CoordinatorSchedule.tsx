import { useLingui } from "@lingui/react/macro";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@superset/ui/dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlarmClock, CalendarClock } from "lucide-react";
import { useState } from "react";
import {
	getHostServiceClientByUrl,
	type HostServiceClient,
} from "renderer/lib/host-service-client";

type Router = HostServiceClient["companyDirector"];
type Snapshot = Awaited<ReturnType<Router["schedule"]["query"]>>;
type Input = Parameters<Router["setSchedule"]["mutate"]>[0];

function useText() {
	const { i18n } = useLingui();
	return (ru: string, en: string) => (i18n.locale.startsWith("ru") ? ru : en);
}

export function CoordinatorSchedule({
	host,
	sessionId,
	active,
}: {
	host: string;
	sessionId: string;
	active: boolean;
}) {
	const l = useText();
	const [open, setOpen] = useState(false);
	const key = ["coordinator-schedule", host, sessionId];
	const cache = useQueryClient();
	const api = getHostServiceClientByUrl(host).companyDirector;
	const data = useQuery({
		queryKey: key,
		queryFn: () => api.schedule.query(),
		enabled: active || open,
		staleTime: 15000,
		refetchInterval: open ? 15000 : false,
		retry: false,
	});
	const save = useMutation({
		mutationFn: (s: Input) => api.setSchedule.mutate(s),
		retry: false,
		onSuccess: () => {
			void cache.invalidateQueries({ queryKey: key });
			setOpen(false);
		},
	});
	const title = l("Автопроверки", "Scheduled reviews");
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<button
				type="button"
				className="pd-guide-icon"
				title={title}
				aria-label={title}
				onClick={() => {
					save.reset();
					setOpen(true);
					void data.refetch();
				}}
			>
				<AlarmClock size={15} />
				{data.data?.schedule?.enabled && <span />}
			</button>
			<DialogContent
				className="pd-guide pd-schedule"
				onOpenAutoFocus={(e) => e.preventDefault()}
			>
				<DialogTitle>{title}</DialogTitle>
				<DialogDescription>
					{l(
						"Пока хост запущен, координатор сверяет доску и статусы с вашими правилами. Каждая проверка расходует токены модели. Действуют обычные разрешения этого чата.",
						"While the host is running, the coordinator reviews the board and session status against your rules. Each check uses model tokens and the chat’s usual permissions.",
					)}
				</DialogDescription>
				{data.data ? (
					<ScheduleForm
						sessionId={sessionId}
						snapshot={data.data}
						onSave={save.mutate}
						saving={save.isPending}
						failed={save.isError}
						onClose={() => setOpen(false)}
					/>
				) : data.isError ? (
					<button
						type="button"
						className="pd-secondary"
						onClick={() => void data.refetch()}
					>
						{l("Не удалось загрузить. Повторить", "Could not load. Retry")}
					</button>
				) : (
					<p>{l("Загрузка…", "Loading…")}</p>
				)}
			</DialogContent>
		</Dialog>
	);
}

function ScheduleForm({
	snapshot,
	sessionId,
	onSave,
	saving,
	failed,
	onClose,
}: {
	snapshot: Snapshot;
	sessionId: string;
	onSave: (s: Input) => void;
	saving: boolean;
	failed: boolean;
	onClose: () => void;
}) {
	const l = useText();
	const { schedule: s, timeZone, draft } = snapshot;
	const [enabled, toggle] = useState(
		s?.enabled === true && s.sessionId === sessionId,
	);
	const [rules, setRules] = useState(s?.rules ?? "");
	const [startHour, start] = useState(s?.startHour ?? 9);
	const [endHour, end] = useState(s?.endHour ?? 18);
	const result: Record<string, string> = {
		off: l("Выключено", "Off"),
		scheduled: l("Запланировано", "Scheduled"),
		busy: l("Чат занят, проверка отложена", "Chat busy, review deferred"),
		changed: l(
			"Сессия сменилась. Запуски остановлены",
			"Session changed. Paused",
		),
		claimed: l("Запуск проверки", "Starting review"),
		sent: l("Запрос передан в чат", "Sent to chat"),
		failed: l(
			"Запуски остановлены. Проверьте провайдера в чате",
			"Paused. Check your provider in chat",
		),
	};
	const clock = (at: number) =>
		new Date(at).toLocaleString(l("ru-RU", "en-GB"), {
			timeZone,
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
		});
	const hours = (first: number) =>
		Array.from({ length: 24 }, (_, i) => (
			<option key={i + first} value={i + first}>
				{String(i + first).padStart(2, "0")}:00
			</option>
		));
	const invalid = enabled && (!rules.trim() || startHour === endHour);
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				if (invalid || saving) return;
				const f = new FormData(e.currentTarget);
				onSave({
					enabled,
					rules,
					sessionId,
					intervalMinutes: Number(f.get("interval")),
					dailyLimit: Number(f.get("limit")),
					startHour,
					endHour,
				});
			}}
		>
			<div className="pd-runstate">
				<CalendarClock size={18} />
				<div>
					<strong>{result[s?.result ?? "off"]}</strong>
					<div>
						{l("Сегодня", "Today")} {s?.used ?? 0} / {s?.dailyLimit ?? 3}
						{s?.lastAt
							? " · " + l("Последний запуск ", "Last run ") + clock(s.lastAt)
							: ""}
						{s?.nextAt
							? " · " + l("Следующий ", "Next ") + clock(s.nextAt)
							: ""}
					</div>
				</div>
			</div>
			<label className="pd-switch">
				<input
					type="checkbox"
					checked={enabled}
					onChange={(e) => toggle(e.target.checked)}
				/>
				{l("Запускать координатора по расписанию", "Run scheduled reviews")}
			</label>
			{draft?.sessionId === sessionId && draft.rules !== rules && (
				<details className="pd-draft">
					<summary>
						{l("Координатор предложил правила", "Review suggested rules")}
					</summary>
					<p>{draft.rules}</p>
					<button
						type="button"
						className="pd-secondary"
						onClick={() => setRules(draft.rules)}
					>
						{l("Подставить в форму", "Use in form")}
					</button>
				</details>
			)}
			<fieldset className="pd-hours" disabled={saving}>
				<label>
					{l("Интервал, мин", "Interval, min")}
					<input
						required
						type="number"
						name="interval"
						min={15}
						max={10080}
						defaultValue={s?.intervalMinutes ?? 120}
					/>
				</label>
				<label>
					{l("Лимит в день", "Daily limit")}
					<input
						required
						type="number"
						name="limit"
						min={1}
						max={24}
						defaultValue={s?.dailyLimit ?? 3}
					/>
				</label>
				<label>
					{l("С", "From")}
					<select
						value={startHour}
						onChange={(e) => start(Number(e.target.value))}
					>
						{hours(0)}
					</select>
				</label>
				<label>
					{l("До", "Until")}
					<select value={endHour} onChange={(e) => end(Number(e.target.value))}>
						{hours(1)}
					</select>
				</label>
			</fieldset>
			<small>
				{timeZone} ·{" "}
				{l(
					"Каждый день. Интервал от 15 минут до 7 дней. После простоя — одна проверка.",
					"Daily. Intervals from 15 minutes to 7 days. One catch-up after downtime.",
				)}
			</small>
			<label>
				{l("Что требует внимания", "What needs attention")}
				<textarea
					rows={3}
					value={rules}
					onChange={(e) => setRules(e.target.value)}
					maxLength={1200}
					placeholder={l(
						"Например, отметь запросы без решения больше суток и цели без прогресса за неделю.",
						"Flag requests waiting more than a day and goals with no progress for a week.",
					)}
				/>
			</label>
			<small>
				{l(
					"Можно попросить координатора предложить правила в чате и проверить предложение здесь перед сохранением. Выключение отменяет будущие запуски.",
					"Ask the coordinator to propose rules in chat and review the draft here before saving. Turning this off cancels future runs.",
				)}
			</small>
			{(failed || invalid) && (
				<p role="alert">
					{failed
						? l(
								"Не удалось сохранить. Проверьте подключение и текущую сессию.",
								"Could not save. Check connection and session.",
							)
						: startHour === endHour
							? l(
									"Выберите разные часы начала и конца.",
									"Choose different start and end hours.",
								)
							: l("Добавьте хотя бы одно правило.", "Add at least one rule.")}
				</p>
			)}
			<footer>
				<button type="button" className="pd-secondary" onClick={onClose}>
					{l("Отмена", "Cancel")}
				</button>
				<button
					type="submit"
					className="pd-primary"
					disabled={invalid || saving}
				>
					{saving ? l("Сохраняю…", "Saving…") : l("Сохранить", "Save")}
				</button>
			</footer>
		</form>
	);
}
