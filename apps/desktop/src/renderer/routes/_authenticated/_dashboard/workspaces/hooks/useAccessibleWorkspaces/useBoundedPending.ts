import { useEffect, useState } from "react";

export const CLOUD_READY_CAP_MS = 1_500;

export function useBoundedPending(
	pending: boolean,
	capMs: number = CLOUD_READY_CAP_MS,
): boolean {
	const [expired, setExpired] = useState(false);
	useEffect(() => {
		if (!pending) {
			setExpired(false);
			return;
		}
		const timer = setTimeout(() => setExpired(true), capMs);
		return () => clearTimeout(timer);
	}, [pending, capMs]);
	return expired;
}
