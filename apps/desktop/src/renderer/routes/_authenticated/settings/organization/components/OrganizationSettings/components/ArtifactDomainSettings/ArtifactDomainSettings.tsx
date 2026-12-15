import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isValidArtifactDomain } from "@superset/shared/organization-profile";
import { Button } from "@superset/ui/button";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { toast } from "@superset/ui/sonner";
import { useState } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export function ArtifactDomainSettings() {
	const organizationId = useActiveOrganizationId();
	if (!organizationId) return null;
	return <DomainForm key={organizationId} organizationId={organizationId} />;
}
function DomainForm({ organizationId }: { organizationId: string }) {
	const { t } = useLingui();
	const [draft, setDraft] = useState<string | null>(null);
	const utils = cloudTrpc.useUtils();
	const query = cloudTrpc.organizationProfile.get.useQuery(undefined, {
		queryKeyHashFn: (key) => JSON.stringify([...key, organizationId]),
	});
	const update = cloudTrpc.organizationProfile.update.useMutation({
		onSuccess: async () => {
			await utils.organizationProfile.get.invalidate();
			setDraft(null);
			toast.success(t({ message: "Artifact domain saved" }));
		},
		onError: (error) => toast.error(errorMessage(error)),
	});

	const saved = query.data?.profile?.artifactDomain ?? "";
	const domain = draft ?? saved;
	const trimmed = domain.trim();
	const invalid = trimmed !== "" && !isValidArtifactDomain(trimmed);

	return (
		<div className="mt-4 flex flex-col gap-3 rounded-lg border border-border p-4">
			<div>
				<h3 className="text-sm font-medium text-foreground">
					<Trans>Artifact domain</Trans>
				</h3>
				<p className="mt-0.5 text-xs text-muted-foreground">
					<Trans>
						Publish organization pages and interactive artifacts at
						https://&lt;domain&gt;/&lt;slug&gt;. Point a CNAME record for this
						domain to your Paradev web app host.
					</Trans>
				</p>
			</div>
			<div className="flex flex-col gap-1.5">
				<Label htmlFor="org-artifact-domain" className="text-xs">
					<Trans>Custom domain</Trans>
				</Label>
				<Input
					id="org-artifact-domain"
					placeholder={t({ message: "e.g. artifacts.example.com" })}
					inputMode="url"
					autoCapitalize="none"
					spellCheck={false}
					aria-invalid={invalid}
					value={domain}
					disabled={!query.data?.canEdit || update.isPending}
					onChange={(event) => setDraft(event.target.value)}
				/>
				{invalid && (
					<p className="text-xs text-destructive">
						<Trans>Enter a domain name without a protocol or path.</Trans>
					</p>
				)}
			</div>
			{query.data?.canEdit && (
				<div className="flex justify-end">
					<Button
						size="sm"
						disabled={invalid || update.isPending || trimmed === saved}
						onClick={() => update.mutate({ artifactDomain: trimmed || null })}
					>
						{update.isPending ? (
							<Trans>Saving…</Trans>
						) : (
							<Trans>Save artifact domain</Trans>
						)}
					</Button>
				</div>
			)}
		</div>
	);
}
