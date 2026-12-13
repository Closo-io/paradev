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
	const summary = badge
		? [
				badge.running > 0 ? t({ message: `${badge.running} running` }) : null,
				badge.needsInput > 0
					? t({ message: `${badge.needsInput} needs input` })
					: null,
			]
				.filter(Boolean)
				.join(" · ")
		: "";
	const isPersonal = slug === "personal";

	return (
		<button
			type="button"
			title={summary ? `${name} — ${summary}` : name}
			aria-label={summary ? `${name}: ${summary}` : name}
			aria-current={isActive ? "true" : undefined}
			onClick={onClick}
			className={cn(
				"relative flex size-7 shrink-0 items-center justify-center rounded-md border text-[11px] font-semibold transition-all",
				isActive
					? "border-primary bg-primary/10 text-foreground ring-1 ring-primary/40"
					: "border-transparent bg-muted/60 text-muted-foreground hover:border-border hover:bg-muted",
			)}
		>
			{logo ? (
				<img src={logo} alt="" className="size-5 rounded-sm object-cover" />
			) : (
				<span
					className={cn(
						"flex size-5 items-center justify-center rounded-sm",
						isPersonal
							? "bg-zinc-500/20 text-zinc-500 dark:text-zinc-300"
							: "bg-primary/15 text-primary",
					)}
				>
					{name.charAt(0).toUpperCase()}
				</span>
			)}
			{badge && badge.running > 0 && (
				<span className="absolute -bottom-1.5 -left-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 text-[10px] font-bold text-white tabular-nums shadow-sm ring-2 ring-background">
					{badge.running > 99 ? "99+" : badge.running}
				</span>
			)}
			{badge && badge.needsInput > 0 && (
				<span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[10px] font-bold text-white tabular-nums shadow-sm ring-2 ring-background">
					{badge.needsInput > 99 ? "99+" : badge.needsInput}
				</span>
			)}
			{badge?.attention && badge.needsInput === 0 && (
				<span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full border border-background bg-amber-500" />
			)}
		</button>
	);
}
