import { useLingui } from "@lingui/react/macro";
import { Skeleton } from "@superset/ui/skeleton";

export function SessionProjectDashboardSkeleton() {
	const { t } = useLingui();
	return (
		<output
			aria-label={t({ message: "Loading project…" })}
			className="flex h-full flex-col gap-5 overflow-hidden p-6"
		>
			<div className="flex items-center gap-3">
				<Skeleton className="size-10 rounded-lg" />
				<div className="flex flex-col gap-2">
					<Skeleton className="h-5 w-44 rounded" />
					<Skeleton className="h-3.5 w-64 rounded" />
				</div>
			</div>
			<div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
				{[0, 1, 2, 3].map((card) => (
					<div
						key={card}
						className="flex items-center gap-3 rounded-lg border bg-card p-3.5"
					>
						<Skeleton className="size-4.5 shrink-0 rounded" />
						<div className="flex flex-col gap-1.5">
							<Skeleton className="h-5 w-10 rounded" />
							<Skeleton className="h-3 w-20 rounded" />
						</div>
					</div>
				))}
			</div>
			<div className="grid items-start gap-4 xl:grid-cols-2">
				{[0, 1].map((column) => (
					<div key={column} className="flex flex-col gap-4">
						{[0, 1].map((card) => (
							<div
								key={card}
								className="flex flex-col gap-3 rounded-lg border bg-card p-4"
							>
								<Skeleton className="h-4 w-36 rounded" />
								<Skeleton className="h-16 w-full rounded-md" />
								<Skeleton className="h-8 w-full rounded-md" />
							</div>
						))}
					</div>
				))}
			</div>
		</output>
	);
}
