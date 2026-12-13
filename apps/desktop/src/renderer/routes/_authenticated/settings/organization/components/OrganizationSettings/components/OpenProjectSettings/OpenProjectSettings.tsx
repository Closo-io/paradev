import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import type { OpenProjectAuthType } from "@superset/shared/open-project";
import { Button } from "@superset/ui/button";
import { Checkbox } from "@superset/ui/checkbox";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useEffect, useState } from "react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function OpenProjectSettings() {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();
	const query = cloudTrpc.openProject.getConfig.useQuery(undefined, {
		placeholderData: (previous) => previous,
	});
	const update = cloudTrpc.openProject.updateConfig.useMutation({
		onSuccess: async () => {
			await utils.openProject.getConfig.invalidate();
			toast.success(t({ message: "OpenProject settings saved" }));
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const [baseUrl, setBaseUrl] = useState("");
	const [authType, setAuthType] = useState<OpenProjectAuthType>("api_key");
	const [apiToken, setApiToken] = useState("");
	const [requireTaskLink, setRequireTaskLink] = useState(false);
	const [prTitleTemplate, setPrTitleTemplate] = useState(
		"{task}: {description} ({env})",
	);
	const [requireTaskComment, setRequireTaskComment] = useState(false);

	useEffect(() => {
		if (!query.data) return;
		const config = query.data.config;
		if (config) {
			setBaseUrl(config.baseUrl);
			setAuthType(config.authType);
			setRequireTaskLink(config.requireTaskLink);
			setPrTitleTemplate(config.prTitleTemplate ?? "");
			setRequireTaskComment(config.requireTaskComment);
		}
	}, [query.data]);

	return (
		<div className="mt-4 flex flex-col gap-4 rounded-lg border border-border p-4">
			<div>
				<h3 className="text-sm font-medium text-foreground">
					<Trans>OpenProject connection</Trans>
				</h3>
				<p className="mt-0.5 text-xs text-muted-foreground">
					<Trans>
						Self-hosted OpenProject instance and pull request rules for this
						organization.
					</Trans>
				</p>
			</div>

			<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="op-base-url" className="text-xs">
						<Trans>Instance URL</Trans>
					</Label>
					<Input
						id="op-base-url"
						placeholder="https://openproject.example.com"
						value={baseUrl}
						disabled={!query.data?.canEdit}
						onChange={(event) => setBaseUrl(event.target.value)}
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label className="text-xs">
						<Trans>Authentication</Trans>
					</Label>
					<Select
						value={authType}
						disabled={!query.data?.canEdit}
						onValueChange={(value) => setAuthType(value as OpenProjectAuthType)}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="api_key">
								<Trans>API key (Basic)</Trans>
							</SelectItem>
							<SelectItem value="oidc">
								<Trans>OIDC access token (Bearer)</Trans>
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>

			<div className="flex flex-col gap-1.5">
				<Label htmlFor="op-token" className="text-xs">
					<Trans>API token</Trans>
				</Label>
				<Input
					id="op-token"
					type="password"
					autoComplete="off"
					disabled={!query.data?.canEdit}
					placeholder={
						query.data?.config?.hasToken
							? t({ message: "Token saved — leave blank to keep it" })
							: t({ message: "Enter the OpenProject API token" })
					}
					value={apiToken}
					onChange={(event) => setApiToken(event.target.value)}
				/>
			</div>

			<div className="flex flex-col gap-3 border-t border-border pt-3">
				<Label className="flex items-center gap-2 text-sm font-normal">
					<Checkbox
						checked={requireTaskLink}
						disabled={!query.data?.canEdit}
						onCheckedChange={(checked) => setRequireTaskLink(checked === true)}
					/>
					<Trans>Require an OpenProject task link in every pull request</Trans>
				</Label>
				{requireTaskLink && (
					<div className="flex flex-col gap-1.5 pl-6">
						<Label htmlFor="op-title-template" className="text-xs">
							<Trans>PR title template</Trans>
						</Label>
						<Input
							id="op-title-template"
							disabled={!query.data?.canEdit}
							value={prTitleTemplate}
							onChange={(event) => setPrTitleTemplate(event.target.value)}
							placeholder={t({
								message: "{task}: {description} ({env})",
							})}
						/>
						<p className="text-[11px] text-muted-foreground">
							<Trans>
								Available placeholders: {"{task}"} (OP-123), {"{id}"} (123),{" "}
								{"{description}"}, {"{env}"}.
							</Trans>
						</p>
					</div>
				)}
				<Label className="flex items-center gap-2 text-sm font-normal">
					<Checkbox
						checked={requireTaskComment}
						disabled={!query.data?.canEdit}
						onCheckedChange={(checked) =>
							setRequireTaskComment(checked === true)
						}
					/>
					<Trans>
						Require an OpenProject comment when creating a pull request
					</Trans>
				</Label>
			</div>

			{query.data?.canEdit && (
				<div className="flex justify-end">
					<Button
						size="sm"
						disabled={!baseUrl.trim() || update.isPending}
						onClick={() =>
							update.mutate({
								baseUrl: baseUrl.trim(),
								authType,
								...(apiToken.trim() ? { apiToken: apiToken.trim() } : {}),
								requireTaskLink,
								prTitleTemplate: requireTaskLink
									? prTitleTemplate.trim()
									: null,
								requireTaskComment,
							})
						}
					>
						{update.isPending ? (
							<Trans>Saving…</Trans>
						) : (
							<Trans>Save OpenProject settings</Trans>
						)}
					</Button>
				</div>
			)}
		</div>
	);
}
