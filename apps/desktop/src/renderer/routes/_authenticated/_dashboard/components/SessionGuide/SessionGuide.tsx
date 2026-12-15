import { useLingui } from "@lingui/react/macro";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "@superset/ui/dialog";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, CircleHelp, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { CoordinatorSchedule } from "./CoordinatorSchedule";
import { chapters, guideRole, type Role } from "./chapters";
import { Illustration } from "./Illustration";
import "./SessionGuide.css";

export function SessionGuideHeader({
	sessionId,
	workspaceId,
	active,
}: {
	sessionId?: string | null;
	workspaceId: string;
	active: boolean;
}) {
	const { activeHostUrl: host } = useLocalHostService();
	const query = useQuery({
		queryKey: ["chat-session-title", host, workspaceId, sessionId],
		queryFn: () => {
			if (!host || !sessionId) throw new Error("No chat session");
			return getHostServiceClientByUrl(host).sessions.get.query({
				workspaceId,
				sessionId,
			});
		},
		enabled: Boolean(active && host && sessionId),
		staleTime: 10000,
	});
	const role = guideRole(query.data?.session?.sessionKind);
	const ready = !sessionId || !!query.data?.session;
	return (
		<>
			{role === "coordinator" && host && sessionId && (
				<CoordinatorSchedule
					key={host + sessionId}
					host={host}
					sessionId={sessionId}
					active={active}
				/>
			)}
			<GuideButton key={role} role={role} active={active && ready} />
		</>
	);
}

function GuideButton({ role, active }: { role: Role; active: boolean }) {
	const { i18n } = useLingui();
	const ru = i18n.locale.startsWith("ru");
	const [open, setOpen] = useState(false);
	const button = useRef<HTMLButtonElement>(null);
	const key = "paradev:guide:1:" + role;
	const title = ru
		? "Как работать с " +
			{ session: "сессией", coordinator: "координатором", lead: "лид-агентом" }[
				role
			]
		: {
				session: "Session guide",
				coordinator: "Coordinator guide",
				lead: "Project lead guide",
			}[role];
	useEffect(() => {
		if (!active || open) return;
		try {
			if (localStorage.getItem(key)) return;
		} catch {
			return;
		}
		let timer: number;
		const attempt = () => {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				const node = button.current;
				if (
					!node ||
					!document.hasFocus() ||
					!node.getClientRects().length ||
					node.closest('[inert],[aria-hidden="true"]') ||
					document.querySelector('[role="dialog"],[role="menu"]')
				)
					return;
				try {
					if (!localStorage.getItem(key)) setOpen(true);
				} catch {
					/* Help remains accessible in private profiles. */
				}
			}, 550);
		};
		const cancel = () => window.clearTimeout(timer);
		attempt();
		window.addEventListener("focus", attempt);
		document.addEventListener("keydown", cancel);
		return () => {
			cancel();
			window.removeEventListener("focus", attempt);
			document.removeEventListener("keydown", cancel);
		};
	}, [active, open, key]);
	useEffect(() => {
		if (open) {
			try {
				localStorage.setItem(key, "seen");
			} catch {
				/* storage unavailable */
			}
		}
	}, [key, open]);
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<button
				type="button"
				ref={button}
				className="pd-guide-icon"
				onClick={() => setOpen(true)}
				aria-label={title}
				title={title}
			>
				<CircleHelp size={15} />
			</button>
			{open && (
				<Presentation role={role} ru={ru} close={() => setOpen(false)} />
			)}
		</Dialog>
	);
}

function Presentation({
	role,
	ru,
	close,
}: {
	role: Role;
	ru: boolean;
	close: () => void;
}) {
	const pages = chapters(role, ru);
	const [index, go] = useState(0);
	const page = pages[index] ?? pages[0];
	if (!page) return null;
	const label = ru
		? { session: "Сессия", coordinator: "Координатор", lead: "Лид-агент" }[role]
		: { session: "Session", coordinator: "Coordinator", lead: "Project lead" }[
				role
			];
	const last = index === pages.length - 1;
	return (
		<DialogContent
			onOpenAutoFocus={(e) => {
				e.preventDefault();
				(e.currentTarget as HTMLElement)?.focus();
			}}
			className="pd-guide"
			onKeyDown={(e) => {
				if (e.metaKey || e.ctrlKey || e.altKey) return;
				if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
					e.preventDefault();
					e.stopPropagation();
					go(
						Math.max(
							0,
							Math.min(
								pages.length - 1,
								index + (e.key === "ArrowRight" ? 1 : -1),
							),
						),
					);
				}
			}}
		>
			<div className="pd-brow">
				<b>{label}</b>
				<span>
					{index + 1} / {pages.length}
				</span>
			</div>
			<div className="pd-page" key={page.title} aria-live="polite">
				<Illustration page={page} />
				<DialogTitle>{page.title}</DialogTitle>
				<DialogDescription>{page.body}</DialogDescription>
				<Prompt text={page.prompt} ru={ru} />
			</div>
			<footer>
				<button
					type="button"
					className="pd-secondary"
					disabled={!index}
					onClick={() => go(index - 1)}
				>
					<ArrowLeft size={14} />
					{ru ? "Назад" : "Back"}
				</button>
				<div className="pd-pages">
					{pages.map((p, i) => (
						<button
							type="button"
							key={p.title}
							title={p.title}
							aria-label={p.title}
							aria-current={index === i ? "step" : undefined}
							onClick={() => go(i)}
						/>
					))}
				</div>
				<button
					type="button"
					className="pd-primary"
					onClick={() => (last ? close() : go(index + 1))}
				>
					{last ? (ru ? "Готово" : "Done") : ru ? "Далее" : "Next"}
					{last ? <Check size={14} /> : <ArrowRight size={14} />}
				</button>
			</footer>
		</DialogContent>
	);
}

function Prompt({ text, ru }: { text: string; ru: boolean }) {
	const [status, set] = useState("idle");
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			set("copied");
		} catch {
			set("manual");
		}
	};
	return (
		<div className="pd-example">
			<div>
				{ru ? "Пример запроса" : "Example prompt"}
				<button type="button" onClick={copy}>
					{status === "copied" ? <Check size={13} /> : <Copy size={13} />}
					{status === "copied"
						? ru
							? "Скопировано"
							: "Copied"
						: status === "manual"
							? ru
								? "Выделите текст вручную"
								: "Select text manually"
							: ru
								? "Скопировать"
								: "Copy"}
				</button>
			</div>
			<p>{text}</p>
		</div>
	);
}
