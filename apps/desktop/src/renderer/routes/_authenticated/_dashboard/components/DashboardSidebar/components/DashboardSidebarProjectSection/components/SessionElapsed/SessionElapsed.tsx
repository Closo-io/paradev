import { useLingui } from "@lingui/react/macro";
import { useSyncExternalStore } from "react";
import { formatSessionElapsed } from "./elapsed";

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
function subscribe(listener: () => void) {
	listeners.add(listener);
	timer ??= setInterval(() => {
		for (const update of listeners) update();
	}, 1000);
	return () => {
		listeners.delete(listener);
		if (!listeners.size) {
			clearInterval(timer);
			timer = undefined;
		}
	};
}
export function SessionElapsed({ start }: { start: number }) {
	const { t } = useLingui();
	const elapsed = useSyncExternalStore(subscribe, () =>
		formatSessionElapsed(start, Date.now()),
	);
	const label = t({ message: "Working" });
	return (
		<time
			title={label}
			className="inline-flex items-center gap-1.5 tabular-nums text-xs font-medium text-primary"
		>
			<span className="sr-only">{label} </span>
			<span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
			{elapsed}
		</time>
	);
}
