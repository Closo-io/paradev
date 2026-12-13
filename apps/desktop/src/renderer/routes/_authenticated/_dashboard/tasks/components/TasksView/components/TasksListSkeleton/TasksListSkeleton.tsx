import { useLingui } from "@lingui/react/macro";
import { Skeleton } from "@superset/ui/skeleton";

export function TasksListSkeleton() {
	const { t } = useLingui();
	return (
		<output
			aria-label={t({ message: "Loading tasks…" })}
			className="flex min-h-0 flex-1 flex-col gap-3 p-4"
		>
			{[0, 1, 2, 3, 4, 5].map((row) => (
				<div
					key={row}
					className="flex min-h-10 items-center gap-3 rounded-md border border-border/50 px-3 py-2"
				>
					<Skeleton className="h-3.5 w-16 shrink-0 rounded" />
					<Skeleton className="h-5 w-16 shrink-0 rounded-full" />
					<div className="flex min-w-0 flex-1 flex-col gap-1.5">
						<Skeleton className="h-3.5 w-2/3 rounded" />
						<Skeleton className="h-3 w-1/4 rounded" />
					</div>
				</div>
			))}
		</output>
	);
}
