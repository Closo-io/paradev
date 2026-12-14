import { Trans, useLingui } from "@lingui/react/macro";
import { ATLAS_ORIGIN, atlasArticle } from "@superset/shared/open-project";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import {
	ArrowLeft,
	ArrowRight,
	ExternalLink,
	History,
	Link2,
	Map as MapIcon,
	RefreshCw,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { authClient } from "renderer/lib/auth-client";
import { PageHeader } from "renderer/routes/_authenticated/_dashboard/components/PageHeader";

const home = ATLAS_ORIGIN + "/";
const pages = "https://github.com/Closo-io/closo-atlas/tree/main/pages";
type State = "loading" | "ready" | "blocked" | "failed";

export function AtlasView({
	organizationId,
	articleUrl,
}: {
	organizationId: string;
	articleUrl?: string;
}) {
	const initial = articleUrl ?? home;
	const { t } = useLingui();
	const { data: session } = authClient.useSession();
	const userId = session?.user?.id;
	const container = useRef<HTMLDivElement>(null);
	const guest = useRef<Electron.WebviewTag | null>(null);
	const [state, setState] = useState<State>("loading");
	const [location, setLocation] = useState(initial);
	const [history, setHistory] = useState({ back: false, forward: false });
	const [request, setRequest] = useState({ url: initial });
	const go = (url: string) => {
		setState("loading");
		setRequest({ url });
	};
	useEffect(() => {
		const host = container.current;
		if (!host || !userId) return;
		// A top-level Electron guest supports the corporate SSO redirect without
		// exposing the application's cookies, bridge, or preload to the website.
		const view = document.createElement("webview") as Electron.WebviewTag;
		view.setAttribute(
			"partition",
			"persist:atlas-" +
				encodeURIComponent(organizationId) +
				"-" +
				encodeURIComponent(userId),
		);
		view.className = "flex h-full w-full";
		let active = true;
		const refresh = () => {
			if (!active) return;
			setHistory({ back: view.canGoBack(), forward: view.canGoForward() });
			const url = view.getURL();
			if (url.startsWith(home)) setLocation(url);
		};
		view.addEventListener("did-start-loading", () => {
			if (active) setState("loading");
		});
		view.addEventListener("did-navigate", (event) => {
			if (!active) return;
			// Electron forwards the HTTP status at runtime but omits it from
			// the webview event type. Some navigations provide no HTTP status.
			const status =
				"httpResponseCode" in event &&
				typeof event.httpResponseCode === "number"
					? event.httpResponseCode
					: 0;
			if (status === 401 || status === 403) setState("blocked");
			else if (status >= 400) setState("failed");
			else setState("ready");
			refresh();
		});
		view.addEventListener("did-navigate-in-page", refresh);
		view.addEventListener("did-stop-loading", () => {
			if (active) setState((s) => (s === "loading" ? "ready" : s));
		});
		view.addEventListener("did-fail-load", (event) => {
			if (active && event.isMainFrame && event.errorCode !== -3)
				setState("failed");
		});
		view.addEventListener("render-process-gone", () => {
			if (active) setState("failed");
		});
		const timeout = window.setTimeout(() => {
			if (active) setState((s) => (s === "loading" ? "failed" : s));
		}, 15000);
		guest.current = view;
		view.src = request.url;
		host.append(view);
		return () => {
			active = false;
			window.clearTimeout(timeout);
			guest.current = null;
			view.remove();
		};
	}, [userId, organizationId, request]);
	const blocked = state === "blocked";
	const error = blocked || state === "failed";
	const info = blocked
		? t({ message: "Sign in with Closo SSO and check your Atlas access." })
		: t({ message: "Could not load Atlas." });
	const article = atlasArticle(location);
	const signIn =
		"https://auth.closo.io/?rd=" + encodeURIComponent(article ?? home);
	const id = article ? new URL(article).hash.slice(1) : "";
	const source = id.startsWith("p-")
		? pages.replace("/tree/", "/blob/") + "/" + id + ".html"
		: pages;
	return (
		<div className="flex h-full w-full min-w-0 flex-col overflow-hidden">
			<PageHeader
				className="border-b"
				start={
					<>
						<button
							type="button"
							className="flex items-center gap-2 text-sm font-semibold"
							onClick={() => go(home)}
						>
							<MapIcon className="size-4 text-primary" />
							{"Atlas"}
						</button>
						<Button
							size="icon-sm"
							variant="ghost"
							disabled={!history.back || state === "loading"}
							title={t({ message: "Back" })}
							onClick={() => guest.current?.goBack()}
						>
							<ArrowLeft />
						</Button>
						<Button
							size="icon-sm"
							variant="ghost"
							disabled={!history.forward || state === "loading"}
							title={t({ message: "Forward" })}
							onClick={() => guest.current?.goForward()}
						>
							<ArrowRight />
						</Button>
						<Button
							size="icon-sm"
							variant="ghost"
							title={t({ message: "Reload" })}
							onClick={() => go(location)}
						>
							<SpinningIcon
								icon={RefreshCw}
								className={
									state === "loading" ? "motion-safe:animate-spin" : ""
								}
							/>
						</Button>
					</>
				}
				end={
					<>
						<Button
							size="sm"
							variant="ghost"
							onClick={() => go(home + "history.html")}
						>
							<History />
							<Trans>History</Trans>
						</Button>
						<Button size="sm" variant="ghost" asChild>
							<a href={source} target="_blank" rel="noopener noreferrer">
								<Trans>Open on GitHub</Trans>
							</a>
						</Button>
						{article && !error && (
							<Button
								size="sm"
								variant="ghost"
								onClick={() =>
									void navigator.clipboard.writeText(article).then(
										() => toast.success(t({ message: "Link copied" })),
										() => toast.error(t({ message: "Failed to copy link" })),
									)
								}
							>
								<Link2 />
								<Trans>Copy link</Trans>
							</Button>
						)}
						<Button size="sm" variant="outline" asChild>
							<a href={location} target="_blank" rel="noopener noreferrer">
								<ExternalLink />
								<Trans>Open in browser</Trans>
							</a>
						</Button>
					</>
				}
			/>
			<div className="relative min-h-0 flex-1">
				<div
					ref={container}
					className={error ? "invisible h-full" : "h-full"}
				/>
				{state === "loading" && (
					<output className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-primary/40 motion-safe:animate-pulse">
						<span className="sr-only">
							<Trans>Loading…</Trans>
						</span>
					</output>
				)}
				{error && (
					<div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
						<MapIcon className="size-7 text-primary" />
						<h1 className="text-lg font-semibold">{"Atlas"}</h1>
						<p role="alert" className="max-w-sm text-sm text-muted-foreground">
							{info}
						</p>
						<div className="flex gap-2">
							<Button variant="outline" size="sm" onClick={() => go(location)}>
								<Trans>Retry</Trans>
							</Button>
							<Button size="sm" onClick={() => go(signIn)}>
								<Trans>Sign in</Trans>
							</Button>
						</div>
					</div>
				)}
			</div>
		</div>
	);
}
