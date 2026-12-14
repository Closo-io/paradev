import { Trans } from "@lingui/react/macro";
import { auth } from "@superset/auth/server";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import { redirect } from "next/navigation";

import { env } from "@/env";
import { AuthBrandPanel } from "./components/AuthBrandPanel";

export const metadata: Metadata = {
	robots: { index: false, follow: true },
};

export default async function AuthLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	const session = await auth.api.getSession({
		headers: await headers(),
	});

	if (session) {
		redirect("/");
	}

	return (
		<div className="grid min-h-dvh bg-background lg:grid-cols-[1.05fr_1fr]">
			<AuthBrandPanel />
			<div className="relative flex min-h-dvh flex-col">
				<header className="flex items-center px-6 pt-6 lg:hidden">
					<a
						href={env.NEXT_PUBLIC_MARKETING_URL}
						aria-label="Paradev"
						className="inline-flex items-center"
					>
						<Image
							src="/title.svg"
							alt="Paradev"
							width={124}
							height={20}
							priority
							className="h-5 w-auto invert dark:invert-0"
						/>
					</a>
				</header>
				<main className="flex flex-1 items-center justify-center px-6 py-8 lg:p-10">
					{children}
				</main>
				<footer className="px-6 pb-6 text-center text-xs text-muted-foreground lg:px-10 lg:text-left">
					<Trans>Paradev · Agent-first workspace</Trans>
				</footer>
			</div>
		</div>
	);
}
