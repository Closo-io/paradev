import { Trans, useLingui } from "@lingui/react/macro";
import type { computeOrgActivityBadge } from "@superset/shared/company-workspaces";
import { Button } from "@superset/ui/button";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { toast } from "@superset/ui/sonner";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef } from "react";
import {
	LuBuilding2,
	LuCheck,
	LuChevronDown,
	LuCircleHelp,
	LuPlay,
	LuPlus,
} from "react-icons/lu";
import { useZoomFactor } from "renderer/hooks/useZoomFactor";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { useHostWorkspaces } from "renderer/routes/_authenticated/providers/HostWorkspacesProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { CompanyIcon } from "./components/CompanyIcon";
import { mergeOrgActivity } from "./utils/mergeOrgActivity";

export function CompanySwitcher() {
	const { t } = useLingui();
	const navigate = useNavigate();
	const { activeOrganizationId, switchOrganization } = useCollections();
	const { activeOrganizationId: hostOrgId, activeHostUrl } =
		useLocalHostService();
	const { workspaces } = useHostWorkspaces();
	const utils = cloudTrpc.useUtils();
	const activeOrgId = activeOrganizationId ?? hostOrgId;
	const organizations = cloudTrpc.organization.list.useQuery(undefined, {
		placeholderData: (previousData) => previousData,
	});
	const activity = cloudTrpc.organization.activitySummary.useQuery(undefined, {
		refetchInterval: 10_000,
		placeholderData: (previousData) => previousData,
	});
	const localActivity = useQuery({
		queryKey: ["host-activity-summary", activeHostUrl],
		queryFn: () => {
			if (!activeHostUrl) throw new Error("No active host");
			return getHostServiceClientByUrl(
				activeHostUrl,
			).sessions.activitySummary.query();
		},
		enabled: Boolean(activeHostUrl && activeOrgId),
		refetchInterval: 5_000,
		placeholderData: (previousData) => previousData,
	});
	const seedDefaults = cloudTrpc.organization.seedDefaults.useMutation({
		onSuccess: async () => {
			await Promise.all([
				utils.organization.list.invalidate(),
				utils.organization.activitySummary.invalidate(),
			]);
			toast.success(t({ message: "Default companies are ready" }));
		},
		onError: (error) => toast.error(error.message),
	});
	const { mutateAsync: runSeedDefaults, isPending: isSeeding } = seedDefaults;
	const zoomFactor = useZoomFactor();
	const seededRef = useRef(false);

	useEffect(() => {
		if (
			seededRef.current ||
			!organizations.data ||
			organizations.data.length > 0 ||
			isSeeding
		) {
			return;
		}
		seededRef.current = true;
		void runSeedDefaults();
	}, [organizations.data, isSeeding, runSeedDefaults]);

	const badges = useMemo(() => {
		const result: Record<
			string,
			ReturnType<typeof computeOrgActivityBadge>
		> = {};
		for (const org of organizations.data ?? []) {
			const summary = activity.data?.summaries?.[org.id];
			const live =
				org.id === activeOrgId
					? workspaces.map((workspace) => ({
							id: workspace.id,
						}))
					: [];
			result[org.id] = mergeOrgActivity(
				summary,
				live,
				org.id === activeOrgId ? localActivity.data : undefined,
			);
		}
		return result;
	}, [
		activity.data,
		organizations.data,
		workspaces,
		activeOrgId,
		localActivity.data,
	]);

	const orgs = organizations.data ?? [];
	const activeOrg = orgs.find((org) => org.id === activeOrganizationId);
	if (orgs.length === 0) {
		return (
			<div
				aria-hidden="true"
				className="flex shrink-0 animate-pulse items-center gap-1 pr-1 motion-reduce:animate-none"
				style={{ zoom: 1 / zoomFactor }}
			>
				<div className="hidden items-center gap-1 md:flex">
					{[0, 1, 2].map((slot) => (
						<div key={slot} className="size-7 rounded-md bg-muted" />
					))}
				</div>
				<div className="h-8 w-24 rounded-md bg-muted" />
			</div>
		);
	}

	const openWithSwitch = async (
		orgId: string,
		attentionSessionId: string | null,
	) => {
		if (orgId !== activeOrganizationId) {
			void switchOrganization(orgId);
		}
		if (attentionSessionId) {
			navigate({
				to: "/chats/$chatId",
				params: { chatId: attentionSessionId },
			}).catch(() => navigate({ to: "/chats" }));
		} else if (orgId !== activeOrganizationId) {
			navigate({ to: "/workspaces" });
		}
	};

	return (
		<div
			className="flex shrink-0 items-center gap-1 pr-1"
			style={{ zoom: 1 / zoomFactor }}
		>
			<div className="hidden items-center gap-1.5 px-1 md:flex">
				{orgs.slice(0, 6).map((org) => {
					const badge = badges[org.id];
					return (
						<CompanyIcon
							key={org.id}
							name={org.name}
							slug={org.slug}
							logo={org.logo}
							isActive={org.id === activeOrganizationId}
							badge={badge}
							onClick={() =>
								void openWithSwitch(
									org.id,
									badge?.firstAttentionSessionId ?? null,
								)
							}
						/>
					);
				})}
			</div>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="sm"
						className="h-8 gap-1.5 px-2 text-xs font-medium text-foreground"
						aria-label={t({ message: "Switch company" })}
					>
						<LuBuilding2 className="size-3.5 text-muted-foreground" />
						<span className="max-w-32 truncate">
							{activeOrg?.name ?? t({ message: "Company" })}
						</span>
						<LuChevronDown className="size-3 text-muted-foreground" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-64">
					<DropdownMenuLabel>
						<Trans>Companies</Trans>
					</DropdownMenuLabel>
					{orgs.map((org) => {
						const badge = badges[org.id];
						return (
							<DropdownMenuItem
								key={org.id}
								className="flex items-center gap-2"
								onSelect={() =>
									void openWithSwitch(
										org.id,
										badge?.firstAttentionSessionId ?? null,
									)
								}
							>
								<span className="flex size-5 items-center justify-center rounded bg-muted text-[10px] font-semibold">
									{org.name.charAt(0).toUpperCase()}
								</span>
								<span className="min-w-0 flex-1 truncate">{org.name}</span>
								{badge && badge.running > 0 && (
									<span
										className="flex items-center gap-0.5 rounded-full bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-medium text-sky-600 tabular-nums dark:text-sky-400"
										title={t({ message: `${badge.running} running` })}
									>
										<LuPlay className="size-2.5 fill-current" />
										{badge.running}
									</span>
								)}
								{badge && badge.needsInput > 0 && (
									<span
										className="flex items-center gap-0.5 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-600 tabular-nums dark:text-amber-400"
										title={t({ message: `${badge.needsInput} needs input` })}
									>
										<LuCircleHelp className="size-2.5" />
										{badge.needsInput}
									</span>
								)}
								{org.id === activeOrganizationId && (
									<LuCheck className="size-3.5 text-primary" />
								)}
							</DropdownMenuItem>
						);
					})}
					<DropdownMenuSeparator />
					<DropdownMenuItem
						disabled={seedDefaults.isPending}
						onSelect={() => void seedDefaults.mutateAsync()}
					>
						<LuPlus className="size-3.5" />
						<Trans>Add default companies</Trans>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}
