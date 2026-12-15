import { useLingui } from "@lingui/react/macro";
import type { OrgActivityBadge } from "@superset/shared/company-workspaces";
import { cn } from "@superset/ui/utils";

interface CompanyIconProps {
	name: string;
	slug: string;
	logo?: string | null;
	isActive: boolean;
	badge?: OrgActivityBadge;
	onClick: () => void;
}

export function CompanyIcon({
	name,
	slug,
	logo,
	isActive,
	badge,
	onClick,
}: CompanyIconProps) {
	const { t } = useLingui();
	const completed = badge?.completed ?? 0;
	const summary = badge
		? [
				badge.running > 0 ? t({ message: `${badge.running} running` }) : null,
				badge.needsInput > 0
					? t({ message: `${badge.needsInput} needs input` })
					: null,
				completed > 0 ? t({ message: `${completed} completed` }) : null,
			]
				.filter(Boolean)
				.join(" · ")
		: "";
	const isPersonal = slug === "personal";
	const showLogo = Boolean(logo) && !isPersonal;

	return (
		<button
			type="button"
			title={summary ? `${name} — ${summary}` : name}
			aria-label={summary ? `${name}: ${summary}` : name}
			aria-current={isActive ? "true" : undefined}
			onClick={onClick}
			className={cn(
				"relative flex h-11 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-medium transition-colors duration-150 hover:bg-fill-hover focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none",
				isActive && "bg-card/75 text-foreground",
			)}
		>
			<span
				aria-hidden
				className={cn(
					"absolute -left-2 h-5 w-0.5 rounded-r-full bg-primary transition-opacity duration-200 motion-reduce:transition-none",
					!isActive && "opacity-0",
				)}
			/>
			{showLogo ? (
				<img
					src={logo ?? undefined}
					alt=""
					className="size-7 rounded-lg object-cover"
				/>
			) : (
				<span className="grid size-7 place-items-center rounded-lg bg-foreground/10 text-foreground/80">
					{name.charAt(0).toUpperCase()}
				</span>
			)}
			{badge && (
				<span
					aria-hidden
					className="pointer-events-none absolute inset-x-0 -bottom-0.5 flex justify-center gap-0.5 text-xs font-medium leading-4 tabular-nums"
				>
					{badge.running > 0 && (
						<span className="min-w-4 rounded-md bg-card px-1 text-center text-primary shadow-xs">
							{badge.running}
						</span>
					)}
					{badge.needsInput > 0 && (
						<span className="min-w-4 rounded-md bg-amber-100 px-1 text-center text-amber-900 dark:bg-amber-950 dark:text-amber-200">
							{badge.needsInput}
						</span>
					)}
				</span>
			)}
		</button>
	);
}
