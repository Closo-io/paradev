import { Trans, useLingui } from "@lingui/react/macro";
import { workspaceTrpc } from "@superset/workspace-client";
import { Bot, GitFork, MessageSquare, Workflow } from "lucide-react";
import { type ReactNode, useMemo } from "react";
import { MenuGroup } from "../MenuGroup";
import { buildSessionTree, type SessionTreeNode } from "./sessionTree";

type SessionRecord = {
	sessionId: string;
	parentSessionId: string | null;
	relationType:
		| "root"
		| "fork"
		| "subagent"
		| "workflow"
		| "continuation"
		| "archive";
	source: string;
	title: string | null;
	launchTerminalId: string | null;
	updatedAt: number;
};

type SessionNode = SessionTreeNode<SessionRecord>;

export function SessionHistoryMenu({
	workspaceId,
	onOpen,
}: {
	workspaceId: string;
	onOpen: (session: SessionRecord) => void;
}) {
	const { t } = useLingui();
	const query = workspaceTrpc.sessions.list.useQuery({
		workspaceId,
		limit: 200,
	});
	const roots = useMemo(
		() => buildSessionTree((query.data ?? []) as SessionRecord[]),
		[query.data],
	);

	if (roots.length === 0) return null;

	const relationLabel = (relationType: SessionRecord["relationType"]) => {
		switch (relationType) {
			case "fork":
				return t({ message: "Fork" });
			case "subagent":
				return t({ message: "Subagent" });
			case "workflow":
				return t({ message: "Workflow" });
			case "continuation":
				return t({ message: "Continuation" });
			case "archive":
				return t({ message: "Archive" });
			default:
				return null;
		}
	};

	const renderNode = (node: SessionNode, depth = 0): ReactNode => (
		<div key={node.sessionId}>
			<button
				type="button"
				onClick={() => onOpen(node)}
				aria-label={node.title ?? node.sessionId}
				className="flex min-h-7 w-full items-center gap-2 rounded-sm py-0.5 pr-2 text-left text-xs outline-none transition-colors hover:bg-accent focus-visible:bg-accent"
				style={{ paddingLeft: `${8 + Math.min(depth, 4) * 14}px` }}
			>
				{node.relationType === "workflow" ? (
					<Workflow className="size-3.5 shrink-0 text-muted-foreground" />
				) : node.relationType === "fork" ? (
					<GitFork className="size-3.5 shrink-0 text-muted-foreground" />
				) : node.relationType === "subagent" ? (
					<Bot className="size-3.5 shrink-0 text-muted-foreground" />
				) : (
					<MessageSquare className="size-3.5 shrink-0 text-muted-foreground" />
				)}
				<span className="flex min-w-0 flex-1 flex-col">
					<span className="min-w-0 truncate text-foreground/80">
						{node.title ?? t({ message: "Untitled session" })}
					</span>
					<span className="min-w-0 truncate text-[11px] text-muted-foreground/70">
						{[relationLabel(node.relationType), node.source]
							.filter(Boolean)
							.join(" · ")}
					</span>
				</span>
			</button>
			{node.children.map((child) => renderNode(child, depth + 1))}
		</div>
	);

	return (
		<MenuGroup title={<Trans>Session history</Trans>} count={roots.length}>
			<div>{roots.map((root) => renderNode(root))}</div>
		</MenuGroup>
	);
}
