import { Trans } from "@lingui/react/macro";
import {
	Bot,
	CheckCircle2,
	GitBranch,
	ShieldCheck,
	Sparkles,
} from "lucide-react";
import Image from "next/image";
import { env } from "@/env";

const FEATURES = [
	{
		key: "sessions",
		icon: GitBranch,
		title: <Trans>Parallel sessions &amp; sub-sessions</Trans>,
		description: (
			<Trans>Worktrees and branch chats without losing context.</Trans>
		),
	},
	{
		key: "models",
		icon: Bot,
		title: <Trans>Kimi Code &amp; ChatGPT Codex</Trans>,
		description: <Trans>Switch models mid-session per task.</Trans>,
	},
	{
		key: "integrations",
		icon: CheckCircle2,
		title: <Trans>OpenProject tasks &amp; shared artifacts</Trans>,
		description: <Trans>Link PRs to tasks and publish team pages.</Trans>,
	},
] as const;

export function AuthBrandPanel() {
	return (
		<aside className="relative hidden overflow-y-auto border-r border-border bg-sidebar lg:flex lg:flex-col lg:justify-between lg:p-8 xl:p-12">
			<div aria-hidden="true" className="pointer-events-none absolute inset-0">
				<svg className="size-full text-foreground/[0.045]" aria-hidden="true">
					<defs>
						<pattern
							id="auth-brand-grid"
							width="32"
							height="32"
							patternUnits="userSpaceOnUse"
						>
							<path
								d="M 32 0 L 0 0 0 32"
								fill="none"
								stroke="currentColor"
								strokeWidth="1"
							/>
						</pattern>
					</defs>
					<rect width="100%" height="100%" fill="url(#auth-brand-grid)" />
				</svg>
				<div className="absolute -top-24 right-[-12%] size-[28rem] rounded-full bg-primary/15 blur-[110px]" />
				<div className="absolute bottom-[-15%] left-[-10%] size-[24rem] rounded-full bg-primary/10 blur-[120px]" />
			</div>

			<a
				href={env.NEXT_PUBLIC_MARKETING_URL}
				aria-label="Paradev"
				className="relative z-10 inline-flex w-fit items-center"
			>
				<Image
					src="/title.svg"
					alt="Paradev"
					width={140}
					height={24}
					priority
					className="h-6 w-auto invert dark:invert-0"
				/>
			</a>

			<div className="relative z-10 max-w-md space-y-6 py-6 xl:space-y-8 xl:py-10">
				<div className="space-y-4">
					<span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/60 px-3 py-1 text-xs font-medium text-muted-foreground backdrop-blur">
						<Sparkles className="size-3.5 text-primary" aria-hidden />
						<Trans>Agent-first development workspace</Trans>
					</span>
					<h2 className="text-2xl font-semibold leading-tight tracking-tight text-foreground xl:text-4xl">
						<Trans>Parallel AI agents for your team</Trans>
					</h2>
					<p className="text-base leading-relaxed text-muted-foreground">
						<Trans>
							Kimi Code, Codex, and team agents — from task to pull request.
						</Trans>
					</p>
				</div>

				<ul className="space-y-4 xl:space-y-5">
					{FEATURES.map((feature) => (
						<li key={feature.key} className="flex items-start gap-3.5">
							<span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-border bg-background/70 text-primary shadow-sm">
								<feature.icon
									className="size-4.5"
									strokeWidth={1.75}
									aria-hidden
								/>
							</span>
							<div className="space-y-1 pt-0.5">
								<div className="text-sm font-medium text-foreground">
									{feature.title}
								</div>
								<p className="text-sm leading-relaxed text-muted-foreground">
									{feature.description}
								</p>
							</div>
						</li>
					))}
				</ul>
			</div>

			<div className="relative z-10 flex items-center gap-2 text-xs text-muted-foreground">
				<ShieldCheck className="size-4 shrink-0" aria-hidden />
				<Trans>
					Self-hosted with Company SSO · Your code stays on your machines
				</Trans>
			</div>
		</aside>
	);
}
