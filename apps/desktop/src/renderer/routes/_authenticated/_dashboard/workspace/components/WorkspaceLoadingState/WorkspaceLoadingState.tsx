import { useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Loader2 } from "lucide-react";

export function WorkspaceLoadingState() {
	const { t } = useLingui();
	return (
		<output
			aria-label={t({ message: "Loading workspace…" })}
			className="flex h-full w-full flex-col bg-background"
		>
			<div className="flex h-11 shrink-0 items-center gap-2.5 border-b border-border/60 px-4">
				<div className="size-5 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
				<div className="h-3 w-36 animate-pulse rounded bg-muted motion-reduce:animate-none" />
				<SpinningIcon
					icon={Loader2}
					className="ml-auto size-4 animate-spin text-muted-foreground motion-reduce:animate-none"
					strokeWidth={1.5}
					aria-hidden="true"
				/>
			</div>
			<div className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-6 py-8">
				<div className="flex flex-col gap-2 self-end">
					<div className="h-3.5 w-52 animate-pulse rounded bg-muted motion-reduce:animate-none" />
					<div className="h-3.5 w-36 animate-pulse rounded bg-muted/80 motion-reduce:animate-none" />
				</div>
				<div className="flex flex-col gap-2">
					<div className="h-3.5 w-3/4 animate-pulse rounded bg-muted motion-reduce:animate-none" />
					<div className="h-3.5 w-full animate-pulse rounded bg-muted/80 motion-reduce:animate-none" />
					<div className="h-3.5 w-5/6 animate-pulse rounded bg-muted/60 motion-reduce:animate-none" />
				</div>
				<div className="mt-auto flex items-center gap-3 rounded-lg border border-border/60 px-3 py-3">
					<div className="h-3.5 flex-1 animate-pulse rounded bg-muted/60 motion-reduce:animate-none" />
					<div className="size-6 animate-pulse rounded-md bg-muted motion-reduce:animate-none" />
				</div>
			</div>
		</output>
	);
}
