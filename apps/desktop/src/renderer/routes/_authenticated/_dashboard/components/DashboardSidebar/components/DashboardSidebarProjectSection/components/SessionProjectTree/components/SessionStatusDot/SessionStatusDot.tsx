import { WaveSpinner } from "@superset/ui/atoms/WaveSpinner";
import type { ProjectSession } from "renderer/routes/_authenticated/_dashboard/hooks/useSessionProjects";
import { StatusIndicator } from "renderer/screens/main/components/StatusIndicator";

export type SessionLeadKind = "working" | "permission" | "failed" | "idle";

export function sessionLeadKind(
	session: Pick<
		ProjectSession,
		"status" | "live" | "closedByUser" | "closedAt"
	>,
): SessionLeadKind {
	if (session.closedByUser) return "idle";
	if (session.live !== false) {
		if (session.status === "awaiting_input") return "permission";
		if (session.status === "running" || session.status === "starting") {
			return "working";
		}
	}
	if (session.status === "dead" && !session.closedByUser) return "failed";
	return "idle";
}

export function SessionStatusDot({ session }: { session: ProjectSession }) {
	const kind = sessionLeadKind(session);
	if (kind === "working") {
		return <WaveSpinner className="text-foreground/80" />;
	}
	if (kind === "permission") {
		return <StatusIndicator status="permission" />;
	}
	if (kind === "failed") {
		return <StatusIndicator status="failed" />;
	}
	return <span className="size-1.5 rounded-full bg-muted-foreground/50" />;
}
