import { auth } from "@superset/auth/server";
import { isStaffEmail } from "@superset/shared/constants";
import { withDomainMove } from "@superset/shared/domain-move";
import { getSessionCookie } from "better-auth/cookies";
import { headers } from "next/headers";
import { type NextRequest, NextResponse } from "next/server";

import { artifactPageRewritePath } from "./lib/artifact-host";
import {
	adminReturnUrl,
	agentsRewriteUrl,
	isAgentsRoute,
	isAuthPageRoute,
	isInternalRoute,
	isPublicRoute,
	readAgentsUrl,
	safeRedirectUrl,
} from "./proxy-routes";

export default async function proxy(req: NextRequest) {
	const host = req.headers.get("host");
	const pathname = req.nextUrl.pathname;
	if (
		host &&
		(pathname.startsWith("/page/") || artifactPageRewritePath(pathname))
	) {
		const { findArtifactOrganizationId } = await import("./lib/artifact-host");
		const artifactOrgId = await findArtifactOrganizationId(host);
		if (artifactOrgId) {
			const target = artifactPageRewritePath(pathname);
			const url = target
				? new URL(target + req.nextUrl.search, req.url)
				: req.nextUrl;
			const headers = new Headers(req.headers);
			headers.set("x-artifact-host", host.toLowerCase());
			return NextResponse.rewrite(url, { request: { headers } });
		}
	}

	const session = await auth.api.getSession({
		headers: await headers(),
	});

	return withDomainMove({
		request: req,
		enabled:
			session?.user.deletionRequestedAt || isInternalRoute(req.nextUrl.pathname)
				? undefined
				: process.env.DOMAIN_MOVE_ENABLED,
		surface: "web",
		lookup: async (...args) => {
			const { posthogServer } = await import("./lib/posthog-server");
			return posthogServer.getFeatureFlag(...args);
		},
		fallback: () => legacyProxy(req, session),
	});
}

async function legacyProxy(
	req: NextRequest,
	session: Awaited<ReturnType<typeof auth.api.getSession>>,
) {
	const pathname = req.nextUrl.pathname;

	// API routes must never redirect to /sign-in: clients (CLI, host-service,
	// remote relay) parse the response body as JSON, so a 307 with a text/plain
	// "Redirecting..." body surfaces as an opaque "Failed to parse JSON" in
	// production for a stale or missing session (#7072). Answer with a JSON 401
	// instead so the caller can diagnose and re-auth.
	//
	// Match the exact route or a slash-delimited child only — `/api-keys`,
	// `/apiary`, `/trpcfoo` are page routes, not API routes, and must keep the
	// page redirect.
	const isApiRoute =
		pathname === "/api" ||
		pathname.startsWith("/api/") ||
		pathname === "/trpc" ||
		pathname.startsWith("/trpc/");

	if (session && isAuthPageRoute(pathname)) {
		const redirect = req.nextUrl.searchParams.get("redirect");
		const target =
			safeRedirectUrl(redirect, req.nextUrl.origin) ??
			adminReturnUrl(redirect, process.env.NEXT_PUBLIC_ADMIN_URL);
		return NextResponse.redirect(target ?? new URL("/", req.url));
	}

	// Public API routes (e.g. `/api/auth/desktop`, the desktop OAuth start)
	// must stay reachable unauthenticated — exclude them so they don't fall
	// into the JSON-401 gate.
	if (!session && isApiRoute && !isPublicRoute(pathname)) {
		return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
	}

	if (!session && !isPublicRoute(pathname)) {
		const signInUrl = new URL("/sign-in", req.url);
		signInUrl.searchParams.set("redirect", pathname + req.nextUrl.search);
		if (getSessionCookie(req))
			signInUrl.searchParams.set("reason", "session_expired");
		return NextResponse.redirect(signInUrl);
	}

	// Pending-deletion accounts only get the recovery page; API routes stay
	// reachable so the reactivate mutation itself can go through.
	if (
		session?.user.deletionRequestedAt &&
		!isApiRoute &&
		!isPublicRoute(pathname)
	) {
		if (pathname !== "/account-pending-deletion") {
			return NextResponse.redirect(
				new URL("/account-pending-deletion", req.url),
			);
		}
	} else if (session && pathname === "/account-pending-deletion") {
		return NextResponse.redirect(new URL("/", req.url));
	}

	if (
		session &&
		isInternalRoute(pathname) &&
		!isStaffEmail(session.user.email)
	) {
		return NextResponse.redirect(new URL("/", req.url));
	}

	// next.config's rewrite proxies /agents without the headers() CSP; a rewrite from here keeps it.
	// When AGENTS_URL is unset at runtime, serve the local empty state instead of
	// falling through to a build-time rewrite pointing at a dead host.
	if (isAgentsRoute(pathname)) {
		const agentsUrl = readAgentsUrl(process.env.AGENTS_URL);
		if (agentsUrl) {
			return NextResponse.rewrite(agentsRewriteUrl(req.nextUrl, agentsUrl));
		}
		return NextResponse.rewrite(new URL("/agents", req.url));
	}

	return NextResponse.next();
}

export const config = {
	matcher: [
		"/((?!_next|ingest|monitoring|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
		"/(api|trpc)(.*)",
	],
};
