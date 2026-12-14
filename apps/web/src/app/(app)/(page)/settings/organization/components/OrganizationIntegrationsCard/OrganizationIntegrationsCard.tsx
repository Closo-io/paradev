"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@superset/ui/card";
import { Checkbox } from "@superset/ui/checkbox";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTRPC } from "@/trpc/react";

export function OrganizationIntegrationsCard({
	canEdit,
}: {
	canEdit: boolean;
}) {
	const { t } = useLingui();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const profileQuery = useQuery(trpc.organizationProfile.get.queryOptions());
	const openProjectQuery = useQuery(trpc.openProject.getConfig.queryOptions());

	const [artifactDomain, setArtifactDomain] = useState("");
	const [baseUrl, setBaseUrl] = useState("");
	const [apiToken, setApiToken] = useState("");
	const [prTitleTemplate, setPrTitleTemplate] = useState(
		"{task}: {description} ({env})",
	);
	const [requireTaskLink, setRequireTaskLink] = useState(false);

	useEffect(() => {
		if (profileQuery.data) {
			setArtifactDomain(profileQuery.data.profile?.artifactDomain ?? "");
		}
	}, [profileQuery.data]);

	useEffect(() => {
		const config = openProjectQuery.data?.config;
		if (config) {
			setBaseUrl(config.baseUrl);
			setPrTitleTemplate(
				config.prTitleTemplate ?? "{task}: {description} ({env})",
			);
			setRequireTaskLink(config.requireTaskLink);
		}
	}, [openProjectQuery.data]);

	const saveProfile = useMutation(
		trpc.organizationProfile.update.mutationOptions({
			onSuccess: async () => {
				toast.success(t({ message: "Artifact domain saved" }));
				await queryClient.invalidateQueries(
					trpc.organizationProfile.get.queryFilter(),
				);
			},
			onError: (error) =>
				toast.error(
					errorMessage(error, t({ message: "Failed to save artifact domain" })),
				),
		}),
	);

	const saveOpenProject = useMutation(
		trpc.openProject.updateConfig.mutationOptions({
			onSuccess: async () => {
				setApiToken("");
				toast.success(t({ message: "OpenProject settings saved" }));
				await queryClient.invalidateQueries(
					trpc.openProject.getConfig.queryFilter(),
				);
			},
			onError: (error) =>
				toast.error(
					errorMessage(
						error,
						t({ message: "Failed to save OpenProject settings" }),
					),
				),
		}),
	);

	const openProjectConfig = openProjectQuery.data?.config;
	const editable = canEdit && (openProjectQuery.data?.canEdit ?? true);

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<Trans>Integrations</Trans>
				</CardTitle>
				<CardDescription>
					<Trans>
						Artifact hosting and OpenProject task tracker for this organization.
					</Trans>
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-6">
				<div className="space-y-2">
					<Label htmlFor="artifact-domain">
						<Trans>Artifact domain</Trans>
					</Label>
					<div className="flex gap-2">
						<Input
							id="artifact-domain"
							value={artifactDomain}
							onChange={(event) => setArtifactDomain(event.target.value)}
							placeholder="artifacts.example.com"
							disabled={!canEdit || saveProfile.isPending}
						/>
						<Button
							type="button"
							variant="outline"
							disabled={!canEdit || saveProfile.isPending}
							onClick={() =>
								saveProfile.mutate({
									artifactDomain: artifactDomain.trim()
										? artifactDomain.trim()
										: null,
								})
							}
						>
							<Trans>Save</Trans>
						</Button>
					</div>
					<p className="text-xs text-muted-foreground">
						<Trans>
							Published organization pages are served from this domain.
						</Trans>
					</p>
				</div>

				<div className="space-y-3 border-t pt-4">
					<div className="flex items-center justify-between gap-2">
						<div className="text-sm font-medium">
							<Trans>OpenProject</Trans>
						</div>
						{openProjectConfig?.hasToken ? (
							<Badge variant="secondary">
								<Trans>Connected</Trans>
							</Badge>
						) : (
							<Badge variant="outline">
								<Trans>Not configured</Trans>
							</Badge>
						)}
					</div>
					<div className="space-y-2">
						<Label htmlFor="op-base-url">
							<Trans>Base URL</Trans>
						</Label>
						<Input
							id="op-base-url"
							value={baseUrl}
							onChange={(event) => setBaseUrl(event.target.value)}
							placeholder="https://op.example.com"
							disabled={!editable || saveOpenProject.isPending}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="op-token">
							<Trans>API token</Trans>
						</Label>
						<Input
							id="op-token"
							type="password"
							value={apiToken}
							onChange={(event) => setApiToken(event.target.value)}
							placeholder={
								openProjectConfig?.hasToken
									? t({ message: "Leave blank to keep the current token" })
									: t({ message: "Enter API token" })
							}
							disabled={!editable || saveOpenProject.isPending}
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="op-pr-template">
							<Trans>PR title template</Trans>
						</Label>
						<Input
							id="op-pr-template"
							value={prTitleTemplate}
							onChange={(event) => setPrTitleTemplate(event.target.value)}
							disabled={!editable || saveOpenProject.isPending}
						/>
					</div>
					<label
						htmlFor="op-require-task-link"
						className="flex items-center gap-2 text-sm"
					>
						<Checkbox
							id="op-require-task-link"
							checked={requireTaskLink}
							onCheckedChange={(checked) =>
								setRequireTaskLink(checked === true)
							}
							disabled={!editable || saveOpenProject.isPending}
						/>
						<Trans>Require an OpenProject task link in PR titles</Trans>
					</label>
					<div className="flex justify-end">
						<Button
							type="button"
							variant="outline"
							disabled={
								!editable || !baseUrl.trim() || saveOpenProject.isPending
							}
							onClick={() =>
								saveOpenProject.mutate({
									baseUrl: baseUrl.trim(),
									authType: "api_key",
									apiToken: apiToken.trim() ? apiToken.trim() : undefined,
									prTitleTemplate: prTitleTemplate.trim() || null,
									requireTaskLink,
									requireTaskComment:
										openProjectConfig?.requireTaskComment ?? false,
								})
							}
						>
							{saveOpenProject.isPending ? (
								<Trans>Saving…</Trans>
							) : (
								<Trans>Save OpenProject settings</Trans>
							)}
						</Button>
					</div>
				</div>
			</CardContent>
		</Card>
	);
}
