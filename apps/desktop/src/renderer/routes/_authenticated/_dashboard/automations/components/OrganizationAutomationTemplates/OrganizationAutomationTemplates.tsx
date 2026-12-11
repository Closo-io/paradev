import { Trans } from "@lingui/react/macro";
import type { OrganizationAutomationTemplate } from "@superset/shared/organization-profile";
import { Button } from "@superset/ui/button";
import { LuCalendarClock, LuCheck, LuPlay } from "react-icons/lu";
import { useRecentProjects } from "renderer/hooks/host-projects/useRecentProjects";
import { useCreateAutomation } from "renderer/routes/_authenticated/_dashboard/hooks/useCreateAutomation";

interface OrganizationAutomationTemplatesProps {
	templates: readonly OrganizationAutomationTemplate[];
}

export function OrganizationAutomationTemplates({
	templates,
}: OrganizationAutomationTemplatesProps) {
	const recentProjects = useRecentProjects();
	const recentProjectId = recentProjects.find((p) => p != null)?.id ?? null;
	const { create, isPending } = useCreateAutomation();

	if (templates.length === 0) return null;

	return (
		<section className="mt-6 flex flex-col gap-2">
			<h2 className="text-sm font-semibold text-foreground">
				<Trans>Organization templates</Trans>
			</h2>
			<div className="grid grid-cols-1 gap-2 md:grid-cols-2">
				{templates.map((template) => (
					<div
						key={template.id}
						className="flex flex-col justify-between gap-3 rounded-lg border border-border p-3"
					>
						<div className="min-w-0">
							<div className="text-sm font-medium text-foreground">
								{template.name}
							</div>
							{template.description && (
								<p className="mt-0.5 text-xs text-muted-foreground">
									{template.description}
								</p>
							)}
							{template.schedule && (
								<div className="mt-1.5 flex items-center gap-1 text-[11px] text-muted-foreground">
									<LuCalendarClock className="size-3" />
									<code className="font-mono">{template.schedule}</code>
								</div>
							)}
						</div>
						<div className="flex justify-end">
							<Button
								size="sm"
								variant="outline"
								disabled={isPending}
								onClick={() =>
									void create({
										name: template.name,
										prompt: template.prompt,
										agent: template.target?.agent,
										projectId: template.target?.projectId ?? recentProjectId,
										rrule: template.schedule,
									})
								}
							>
								{isPending ? (
									<LuCheck className="size-3.5" />
								) : (
									<LuPlay className="size-3.5" />
								)}
								<Trans>Enable</Trans>
							</Button>
						</div>
					</div>
				))}
			</div>
		</section>
	);
}
