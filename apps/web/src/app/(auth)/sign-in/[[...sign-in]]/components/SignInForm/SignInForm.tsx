"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import {
	DEV_EMAIL,
	DEV_NAME,
	DEV_PASSWORD,
} from "@superset/shared/dev-credentials";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { Building2Icon, Loader2Icon } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { FaGithub } from "react-icons/fa";
import { FcGoogle } from "react-icons/fc";
import { DownloadClientButtons } from "@/components/DownloadClientButtons";
import { env } from "@/env";
import { resolveCallbackUrl } from "../../../../utils/resolveCallbackUrl";
import {
	type AuthMethod,
	parseCallbackErrorCode,
	readLastUsedMethod,
	rememberLastUsedMethod,
} from "./auth-methods";

export function SignInForm({
	redirect,
	callbackErrorParam,
	connectorName,
	sessionExpired,
	ssoIssuer,
	hasGithub,
	hasGoogle,
}: {
	redirect: string | null;
	callbackErrorParam: string | null;
	connectorName: string | null;
	sessionExpired: boolean;
	ssoIssuer: string | null;
	hasGithub: boolean;
	hasGoogle: boolean;
}) {
	const { t } = useLingui();
	const callbackURL = resolveCallbackUrl({
		redirect,
		webUrl: env.NEXT_PUBLIC_WEB_URL,
		trustedOrigins: [env.NEXT_PUBLIC_API_URL],
		adminUrl: env.NEXT_PUBLIC_ADMIN_URL,
	});

	const callbackError = parseCallbackErrorCode(callbackErrorParam);

	const [isLoadingGoogle, setIsLoadingGoogle] = useState(false);
	const [isLoadingGithub, setIsLoadingGithub] = useState(false);
	const [isLoadingSso, setIsLoadingSso] = useState(false);
	const [isLoadingDev, setIsLoadingDev] = useState(false);
	const [error, setError] = useState<string | null>(() => {
		if (!callbackError) return null;
		if (callbackError === "account_not_linked") {
			return t({
				message:
					"This email is already registered with another sign-in method, and the provider did not confirm it as verified. Sign in with the method you used before.",
			});
		}
		return t({
			message: `Sign-in failed (${callbackError}). Please try again.`,
		});
	});
	const [lastUsedMethod, setLastUsedMethod] = useState<AuthMethod | null>(null);

	useEffect(() => {
		setLastUsedMethod(readLastUsedMethod());
	}, []);

	const signInWithGoogle = async () => {
		setIsLoadingGoogle(true);
		setError(null);
		rememberLastUsedMethod("google");

		try {
			const { error } = await authClient.signIn.social({
				provider: "google",
				callbackURL,
			});
			if (error) throw error;
		} catch (err) {
			console.error("Sign in failed:", err);
			setError(t({ message: "Failed to sign in. Please try again." }));
			setIsLoadingGoogle(false);
		}
	};

	const signInWithGithub = async () => {
		setIsLoadingGithub(true);
		setError(null);
		rememberLastUsedMethod("github");

		try {
			const { error } = await authClient.signIn.social({
				provider: "github",
				callbackURL,
			});
			if (error) throw error;
		} catch (err) {
			console.error("Sign in failed:", err);
			setError(t({ message: "Failed to sign in. Please try again." }));
			setIsLoadingGithub(false);
		}
	};

	const signInWithCompanySso = async () => {
		setIsLoadingSso(true);
		setError(null);
		rememberLastUsedMethod("company-sso");

		try {
			const { error } = await authClient.signIn.oauth2({
				providerId: "company-sso",
				callbackURL,
			});
			if (error) throw error;
		} catch (err) {
			console.error("Company SSO sign in failed:", err);
			setError(t({ message: "Failed to sign in. Please try again." }));
			setIsLoadingSso(false);
		}
	};

	const signInAsDev = async () => {
		setIsLoadingDev(true);
		setError(null);
		rememberLastUsedMethod("dev");

		try {
			let res = await authClient.signIn.email({
				email: DEV_EMAIL,
				password: DEV_PASSWORD,
			});
			if (res.error) {
				const signUpRes = await authClient.signUp.email({
					email: DEV_EMAIL,
					password: DEV_PASSWORD,
					name: DEV_NAME,
				});
				if (signUpRes.error) throw new Error(signUpRes.error.message);
				res = await authClient.signIn.email({
					email: DEV_EMAIL,
					password: DEV_PASSWORD,
				});
			}
			if (res.error) throw new Error(res.error.message);
			window.location.href = callbackURL;
		} catch (err) {
			console.error("Dev sign in failed:", err);
			setError(
				err instanceof Error
					? err.message
					: t({ message: "Dev sign-in failed" }),
			);
			setIsLoadingDev(false);
		}
	};

	const isLoading =
		isLoadingGoogle || isLoadingGithub || isLoadingDev || isLoadingSso;
	const ssoIsPrimary = Boolean(ssoIssuer && !hasGithub && !hasGoogle);

	const renderLastUsedBadge = (primary: boolean) => (
		<span
			className={cn(
				"ml-auto shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium",
				primary
					? "bg-primary-foreground/15 text-primary-foreground"
					: "bg-muted text-muted-foreground",
			)}
		>
			<Trans>Last used</Trans>
		</span>
	);

	return (
		<div className="mx-auto flex w-full max-w-sm flex-col justify-center space-y-6">
			<div className="space-y-2 text-left">
				<h1 className="text-2xl font-semibold tracking-tight">
					{connectorName ? (
						<Trans>Sign in to connect {connectorName}</Trans>
					) : (
						<Trans>Welcome back</Trans>
					)}
				</h1>
				<div className="grid min-h-10 text-sm">
					<p
						className={cn(
							"leading-relaxed text-muted-foreground [grid-area:1/1]",
							error && "invisible",
						)}
					>
						{connectorName && sessionExpired ? (
							<Trans>
								Your Paradev session in this browser has expired. Sign in again
								to continue to {connectorName}.
							</Trans>
						) : connectorName ? (
							<Trans>
								This browser is not signed in to Paradev. Sign in to continue to{" "}
								{connectorName}.
							</Trans>
						) : sessionExpired ? (
							<Trans>
								Your Paradev session in this browser has expired. Sign in again
								to continue.
							</Trans>
						) : (
							<Trans>Sign in to continue to Paradev</Trans>
						)}
					</p>
					<p
						role="alert"
						className="leading-relaxed text-destructive [grid-area:1/1]"
					>
						{error}
					</p>
				</div>
			</div>

			<div className="grid gap-2.5">
				{process.env.NODE_ENV === "development" && (
					<Button
						variant="outline"
						disabled={isLoading}
						onClick={signInAsDev}
						className="w-full justify-start gap-2.5 px-3"
					>
						<span className="truncate">
							{isLoadingDev ? (
								<Trans>Signing in...</Trans>
							) : (
								<Trans>Sign in as Local Admin (dev)</Trans>
							)}
						</span>
						{lastUsedMethod === "dev" && renderLastUsedBadge(false)}
					</Button>
				)}
				{ssoIssuer && (
					<Button
						variant={ssoIsPrimary ? "default" : "outline"}
						disabled={isLoading}
						onClick={signInWithCompanySso}
						aria-busy={isLoadingSso}
						className="w-full justify-start gap-2.5 px-3"
					>
						{isLoadingSso ? (
							<SpinningIcon
								icon={Loader2Icon}
								aria-hidden
								className="size-4 shrink-0 animate-spin"
							/>
						) : (
							<Building2Icon className="size-4 shrink-0" aria-hidden />
						)}
						<span className="truncate">
							{isLoadingSso ? (
								<Trans>Opening Company SSO…</Trans>
							) : (
								<Trans>Continue with Company SSO</Trans>
							)}
						</span>
						{lastUsedMethod === "company-sso" &&
							renderLastUsedBadge(ssoIsPrimary)}
					</Button>
				)}
				{hasGithub && (
					<Button
						variant="outline"
						disabled={isLoading}
						onClick={signInWithGithub}
						aria-busy={isLoadingGithub}
						className="w-full justify-start gap-2.5 px-3"
					>
						{isLoadingGithub ? (
							<SpinningIcon
								icon={Loader2Icon}
								aria-hidden
								className="size-4 shrink-0 animate-spin"
							/>
						) : (
							<FaGithub className="size-4 shrink-0" aria-hidden />
						)}
						<span className="truncate">
							{isLoadingGithub ? (
								<Trans>Opening GitHub…</Trans>
							) : (
								<Trans>Sign in with GitHub</Trans>
							)}
						</span>
						{lastUsedMethod === "github" && renderLastUsedBadge(false)}
					</Button>
				)}
				{hasGoogle && (
					<Button
						variant="outline"
						disabled={isLoading}
						onClick={signInWithGoogle}
						aria-busy={isLoadingGoogle}
						className="w-full justify-start gap-2.5 px-3"
					>
						{isLoadingGoogle ? (
							<SpinningIcon
								icon={Loader2Icon}
								aria-hidden
								className="size-4 shrink-0 animate-spin"
							/>
						) : (
							<FcGoogle className="size-4 shrink-0" aria-hidden />
						)}
						<span className="truncate">
							{isLoadingGoogle ? (
								<Trans>Opening Google…</Trans>
							) : (
								<Trans>Sign in with Google</Trans>
							)}
						</span>
						{lastUsedMethod === "google" && renderLastUsedBadge(false)}
					</Button>
				)}
			</div>

			<div className="space-y-3 pt-1">
				<div className="relative">
					<div
						className="absolute inset-0 flex items-center"
						aria-hidden="true"
					>
						<span className="w-full border-t border-border" />
					</div>
					<div className="relative flex justify-center text-xs">
						<span className="bg-background px-2 text-muted-foreground">
							<Trans>Download desktop client</Trans>
						</span>
					</div>
				</div>
				<DownloadClientButtons variant="auth" />
			</div>

			<div className="space-y-3 text-center text-xs text-muted-foreground">
				<p className="leading-relaxed">
					<Trans>
						By clicking continue, you agree to our{" "}
						<a
							href={`${env.NEXT_PUBLIC_MARKETING_URL}/terms`}
							target="_blank"
							rel="noopener noreferrer"
							className="underline underline-offset-4 hover:text-primary"
						>
							Terms of Service
						</a>{" "}
						and{" "}
						<a
							href={`${env.NEXT_PUBLIC_MARKETING_URL}/privacy`}
							target="_blank"
							rel="noopener noreferrer"
							className="underline underline-offset-4 hover:text-primary"
						>
							Privacy Policy
						</a>
						.
					</Trans>
				</p>
				{(hasGithub || hasGoogle || !ssoIssuer) && (
					<p>
						<Trans>
							Don&apos;t have an account?{" "}
							<Link
								href="/sign-up"
								className="underline underline-offset-4 hover:text-primary"
							>
								Sign up
							</Link>
						</Trans>
					</p>
				)}
			</div>
		</div>
	);
}
