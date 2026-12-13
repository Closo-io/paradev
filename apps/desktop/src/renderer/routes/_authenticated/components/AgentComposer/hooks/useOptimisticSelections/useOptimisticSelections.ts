import { useCallback, useState } from "react";

type Pending = { value: string; base: string | undefined };

export type OptimisticSelections = {
	/** The settled value, or the picked one while the agent has not echoed it. */
	shown: (key: string) => string | undefined;
	/** Show `value` for `key` now; `commit` sends it to the agent. */
	select: (key: string, value: string, commit: () => void) => void;
};

/**
 * Session config and mode changes round-trip through the agent before the
 * snapshot reflects them. A pick stays shown while the same session/harness
 * (`resetKey`) is active until the agent echoes it or changes the value away
 * from the one picked against — never rolled back by a short timer while the
 * agent is still resuming.
 */
export function useOptimisticSelections(
	settled: Record<string, string | undefined>,
	resetKey?: string,
): OptimisticSelections {
	const [state, setState] = useState<{
		resetKey?: string;
		pending: ReadonlyMap<string, Pending>;
	}>(() => ({ resetKey, pending: new Map() }));

	if (state.resetKey !== resetKey) {
		setState({ resetKey, pending: new Map() });
	}
	const pending = state.resetKey === resetKey ? state.pending : new Map();

	const select = useCallback(
		(key: string, value: string, commit: () => void) => {
			const entry: Pending = { value, base: settled[key] };
			setState((current) => {
				const next = new Map(
					current.resetKey === resetKey ? current.pending : undefined,
				);
				return { resetKey, pending: next.set(key, entry) };
			});
			commit();
		},
		[resetKey, settled],
	);

	const shown = useCallback(
		(key: string) => {
			const entry = pending.get(key);
			if (!entry) return settled[key];
			if (settled[key] === undefined || settled[key] === entry.base) {
				return entry.value;
			}
			return settled[key];
		},
		[pending, settled],
	);

	return { shown, select };
}
