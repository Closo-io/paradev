import { useLingui } from "@lingui/react/macro";
import type { OrgActivityBadge } from "@superset/shared/company-workspaces";
import { cn } from "@superset/ui/utils";
import { LuCheck } from "react-icons/lu";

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
				"relative flex size-7 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold ring-1 transition-colors",
				isActive
					? "border-primary/60 bg-primary/10 text-foreground ring-primary/30"
					: "border-transparent bg-muted/60 text-muted-foreground ring-transparent hover:border-border hover:bg-muted",
			)}
		>
			{showLogo ? (
				<img
					src={logo ?? undefined}
					alt=""
					className="size-5 rounded-sm object-cover"
				/>
			) : (
				<span
					className={cn(
						"flex size-5 items-center justify-center rounded-sm",
						isPersonal
							? "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300"
							: "bg-primary/15 text-primary",
					)}
				>
					{name.charAt(0).toUpperCase()}
				</span>
			)}
			{badge && badge.running > 0 && (
				<span className="absolute -top-1 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-0.5 text-[9px] font-bold text-white tabular-nums ring-2 ring-background">
					{badge.running > 99 ? "99+" : badge.running}
				</span>
			)}
			{badge && badge.needsInput > 0 && (
				<span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-0.5 text-[9px] font-bold text-white tabular-nums ring-2 ring-background">
					{badge.needsInput > 99 ? "99+" : badge.needsInput}
				</span>
			)}
			{completed > 0 && (
				<span className="absolute -right-1 -bottom-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-0.5 text-[9px] font-bold text-white tabular-nums ring-2 ring-background">
					{completed === 1 ? (
						<LuCheck className="size-2.5" strokeWidth={3.5} />
					) : completed > 99 ? (
						"99+"
					) : (
						completed
					)}
				</span>
			)}
		</button>
	);
}
