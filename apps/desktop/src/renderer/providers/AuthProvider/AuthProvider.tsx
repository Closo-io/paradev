import { Trans } from "@lingui/react/macro";
import { type ReactNode, useEffect, useState } from "react";
import { useDelayElapsed } from "renderer/hooks/useDelayElapsed";
import {
	authClient,
	ensureFreshJwt,
	getAuthToken,
	setAuthToken,
	setJwt,
} from "renderer/lib/auth-client";
import { electronTrpc } from "../../lib/electron-trpc";

const HYDRATION_TIMEOUT_MS = 15_000;

export function AuthProvider({ children }: { children: ReactNode }) {
	const [isHydrated, setIsHydrated] = useState(false);
	const { refetch: refetchSession } = authClient.useSession();

	const showRecovery = useDelayElapsed(!isHydrated, HYDRATION_TIMEOUT_MS);
	const {
		data: storedToken,
		isSuccess,
		isError,
	} = electronTrpc.auth.getStoredToken.useQuery(undefined, {
		refetchOnWindowFocus: false,
		refetchOnReconnect: false,
	});

	useEffect(() => {
		if (!isSuccess || isHydrated) return;

		let cancelled = false;

		async function restoreSession() {
			try {
				await refetchSession();
			} catch (err) {
				console.warn(
					"[AuthProvider] session refetch failed during hydration",
					err,
				);
			}
		}

		async function hydrate() {
			if (storedToken?.token && storedToken?.expiresAt) {
				const isExpired = new Date(storedToken.expiresAt) < new Date();
				if (!isExpired) {
					setAuthToken(storedToken.token);
					// A hung session fetch must not hold boot on the splash forever —
					// proceed after a bound; the routes show session-pending UI (#5729).
					await Promise.race([
						restoreSession(),
						new Promise((resolve) =>
							window.setTimeout(resolve, HYDRATION_TIMEOUT_MS),
						),
					]);
				}
			}
			if (!cancelled) {
				setIsHydrated(true);
			}
		}

		hydrate();
		return () => {
			cancelled = true;
		};
	}, [storedToken, isSuccess, isHydrated, refetchSession]);

	electronTrpc.auth.onTokenChanged.useSubscription(undefined, {
		onData: async (data) => {
			if (data?.token && data?.expiresAt) {
				// Swap atomically: a null-token + awaited sign-out gap let a
				// concurrent get-session read "no session" and unmount the whole
				// authenticated tree. The stale JWT re-mints on the next 401.
				setAuthToken(data.token);
				setJwt(null);
				try {
					await refetchSession();
				} catch (err) {
					console.warn(
						"[AuthProvider] session refetch failed after token change",
						err,
					);
				}
				setIsHydrated(true);
			} else if (data === null) {
				setAuthToken(null);
				setJwt(null);
				try {
					await refetchSession();
				} catch (err) {
					console.warn(
						"[AuthProvider] session refetch failed after token cleared",
						err,
					);
				}
			}
		},
	});

	useEffect(() => {
		if (!isHydrated) return;

		const refreshJwt = () =>
			authClient
				.token()
				.then((res) => {
					if (res.data?.token) {
						setJwt(res.data.token);
					}
				})
				.catch((err: unknown) => {
					console.warn("[AuthProvider] JWT refresh failed", err);
				});

		// Reuse the session response JWT, or mint it once in the background.
		if (getAuthToken()) void ensureFreshJwt();
		const interval = setInterval(refreshJwt, 50 * 60 * 1000);
		return () => clearInterval(interval);
	}, [isHydrated]);

	if (!isHydrated) {
		return (
			<div className="paradev-start">
				<output>
					Paradev · <Trans>Loading…</Trans>
				</output>
				{(isError || showRecovery) && (
					<button type="button" onClick={() => window.location.reload()}>
						<Trans>Reload</Trans>
					</button>
				)}
			</div>
		);
	}

	return <>{children}</>;
}
