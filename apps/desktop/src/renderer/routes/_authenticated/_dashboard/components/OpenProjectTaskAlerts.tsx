import { useLingui } from "@lingui/react/macro";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function OpenProjectTaskAlerts() {
	const org = useActiveOrganizationId();
	const config = cloudTrpc.openProject.getConfig.useQuery(undefined, {
		enabled: Boolean(org),
		staleTime: 60000,
		retry: false,
		queryKeyHashFn: (key) => JSON.stringify([...key, org]),
	});
	return org && config.data?.config?.hasToken ? (
		<Alerts key={org + config.data.config.baseUrl} organizationId={org} />
	) : null;
}

function Alerts({ organizationId }: { organizationId: string }) {
	const { i18n } = useLingui();
	const ru = i18n.locale.startsWith("ru");
	const navigate = useNavigate();
	const utils = cloudTrpc.useUtils();
	const last = useRef<number | null>(null);
	const notice = useRef<string | number | undefined>(undefined);
	const recent = cloudTrpc.openProject.recentTasks.useQuery(
		{ organizationId },
		{ retry: false, refetchInterval: 60000, refetchIntervalInBackground: true },
	);
	useEffect(
		() => () => {
			if (notice.current !== undefined) toast.dismiss(notice.current);
		},
		[],
	);
	useEffect(() => {
		const batch = recent.data;
		if (!batch || batch.organizationId !== organizationId) return;
		const before = last.current;
		last.current = Math.max(before ?? 0, ...batch.items.map((t) => t.id));
		if (before === null) return;
		const added = batch.items.filter((t) => t.id > before);
		const task = added[0];
		if (!task) return;
		void utils.openProject.listTasks.invalidate();
		const label =
			added.length === 1
				? (ru ? "Новая задача " : "New task ") + task.key
				: (ru ? "Новые задачи OpenProject · " : "New OpenProject tasks · ") +
					added.length +
					(added.length === 20 ? "+" : "");
		notice.current = toast(label, {
			id: `openproject-new-${organizationId}`,
			description: task.subject.slice(0, 110),
			action: {
				label: ru ? "Открыть" : "Open",
				onClick: () => {
					if (added.length === 1)
						void navigate({
							to: "/tasks/openproject/$taskId",
							params: { taskId: String(task.id) },
						});
					else void navigate({ to: "/tasks" });
				},
			},
		});
	}, [organizationId, recent.data, utils, navigate, ru]);
	return null;
}
