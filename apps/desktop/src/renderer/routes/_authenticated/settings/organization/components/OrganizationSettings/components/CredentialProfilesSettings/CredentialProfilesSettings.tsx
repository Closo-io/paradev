import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	CREDENTIAL_HARNESSES,
	type CredentialHarness,
	type CredentialProfileKindValue,
	type CredentialProfileScopeValue,
} from "@superset/shared/company-workspaces";
import { Badge } from "@superset/ui/badge";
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
import { useState } from "react";
import { LuKeyRound, LuPlus, LuTrash2 } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

const NONE = "none";

export function CredentialProfilesSettings() {
	const { t } = useLingui();
	const utils = cloudTrpc.useUtils();
	const data = cloudTrpc.credentialProfiles.list.useQuery(undefined, {
		placeholderData: (previous) => previous,
	});
	const organizations = cloudTrpc.organization.list.useQuery(undefined, {
		placeholderData: (previous) => previous,
	});

	const invalidate = () => utils.credentialProfiles.list.invalidate();
	const create = cloudTrpc.credentialProfiles.create.useMutation({
		onSuccess: async () => {
			await invalidate();
			toast.success(t({ message: "Credential profile saved" }));
			setName("");
			setSecret("");
		},
		onError: (error) => toast.error(errorMessage(error)),
	});
	const update = cloudTrpc.credentialProfiles.update.useMutation({
		onSuccess: invalidate,
		onError: (error) => toast.error(errorMessage(error)),
	});
	const remove = cloudTrpc.credentialProfiles.remove.useMutation({
		onSuccess: invalidate,
		onError: (error) => toast.error(errorMessage(error)),
	});
	const bind = cloudTrpc.credentialProfiles.bindHarness.useMutation({
		onSuccess: invalidate,
		onError: (error) => toast.error(errorMessage(error)),
	});

	const [name, setName] = useState("");
	const [harness, setHarness] = useState<CredentialHarness>("kimi");
	const [kind, setKind] = useState<CredentialProfileKindValue>("api_key");
	const [secret, setSecret] = useState("");
	const [baseUrl, setBaseUrl] = useState("");
	const [scope, setScope] = useState<CredentialProfileScopeValue>("personal");
	const [orgIds, setOrgIds] = useState<string[]>([]);

	const profiles = data.data?.profiles ?? [];
	const bindings = data.data?.bindings ?? [];
	const orgs = organizations.data ?? [];

	return (
		<div className="mt-4 flex flex-col gap-5 rounded-lg border border-border p-4">
			<div>
				<h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
					<LuKeyRound className="size-4" />
					<Trans>AI subscriptions & API keys</Trans>
				</h3>
				<p className="mt-0.5 text-xs text-muted-foreground">
					<Trans>
						Personal keys stay private to you. Shared profiles can be assigned
						to one or more companies and bound to an agent CLI.
					</Trans>
				</p>
			</div>

			<div className="flex flex-col gap-2">
				{profiles.length === 0 && (
					<p className="text-xs text-muted-foreground">
						<Trans>
							No credential profiles yet. The agent CLI's local sign-in is used.
						</Trans>
					</p>
				)}
				{profiles.map((profile) => (
					<div
						key={profile.id}
						className="flex flex-wrap items-center gap-2 rounded-md border border-border/70 px-3 py-2"
					>
						<div className="min-w-0 flex-1">
							<div className="flex items-center gap-2 text-sm font-medium">
								<span className="truncate">{profile.name}</span>
								<Badge variant="outline" className="text-[10px]">
									{profile.harness}
								</Badge>
								<Badge variant="secondary" className="text-[10px]">
									{profile.scope === "shared" ? (
										<Trans>Shared</Trans>
									) : (
										<Trans>Personal</Trans>
									)}
								</Badge>
							</div>
							<div className="text-[11px] text-muted-foreground">
								{profile.secretHint ?? <Trans>Endpoint only</Trans>}
							</div>
						</div>
						{profile.isOwner && (
							<>
								<Button
									variant="ghost"
									size="sm"
									className="h-7 text-xs"
									onClick={() =>
										update.mutate({
											id: profile.id,
											isDefault: !profile.isDefault,
											scope: profile.scope,
										})
									}
								>
									{profile.isDefault ? (
										<Trans>Default</Trans>
									) : (
										<Trans>Make default</Trans>
									)}
								</Button>
								<Button
									variant="ghost"
									size="icon-xs"
									aria-label={t({ message: "Delete profile" })}
									onClick={() => remove.mutate({ id: profile.id })}
								>
									<LuTrash2 className="size-3.5" />
								</Button>
							</>
						)}
					</div>
				))}
			</div>

			<div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-2">
				<div className="flex flex-col gap-1.5">
					<Label className="text-xs">
						<Trans>Profile name</Trans>
					</Label>
					<Input
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder={t({ message: "Work subscription" })}
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label className="text-xs">
						<Trans>Agent CLI</Trans>
					</Label>
					<Select
						value={harness}
						onValueChange={(v) => setHarness(v as CredentialHarness)}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{CREDENTIAL_HARNESSES.map((item) => (
								<SelectItem key={item} value={item}>
									{item}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label className="text-xs">
						<Trans>Credential type</Trans>
					</Label>
					<Select
						value={kind}
						onValueChange={(v) => setKind(v as CredentialProfileKindValue)}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="api_key">
								<Trans>API key</Trans>
							</SelectItem>
							<SelectItem value="oauth_account">
								<Trans>Subscription / OAuth token</Trans>
							</SelectItem>
							<SelectItem value="custom_endpoint">
								<Trans>Custom endpoint</Trans>
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label className="text-xs">
						<Trans>Secret</Trans>
					</Label>
					<Input
						type="password"
						autoComplete="off"
						value={secret}
						onChange={(e) => setSecret(e.target.value)}
						placeholder={t({ message: "Saved encrypted; never shown again" })}
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label className="text-xs">
						<Trans>Base URL (optional)</Trans>
					</Label>
					<Input
						value={baseUrl}
						onChange={(e) => setBaseUrl(e.target.value)}
						placeholder="https://api.example.com"
					/>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label className="text-xs">
						<Trans>Visibility</Trans>
					</Label>
					<Select
						value={scope}
						onValueChange={(v) => setScope(v as CredentialProfileScopeValue)}
					>
						<SelectTrigger>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="personal">
								<Trans>Personal (only me)</Trans>
							</SelectItem>
							<SelectItem value="shared">
								<Trans>Shared with companies</Trans>
							</SelectItem>
						</SelectContent>
					</Select>
				</div>
			</div>

			{scope === "shared" && (
				<div className="flex flex-wrap gap-3">
					{orgs.map((org) => (
						<Label
							key={org.id}
							className="flex items-center gap-1.5 text-xs font-normal"
						>
							<Checkbox
								checked={orgIds.includes(org.id)}
								onCheckedChange={(checked) =>
									setOrgIds((prev) =>
										checked === true
											? [...prev, org.id]
											: prev.filter((id) => id !== org.id),
									)
								}
							/>
							{org.name}
						</Label>
					))}
				</div>
			)}

			<div className="flex justify-end">
				<Button
					size="sm"
					className="gap-1.5"
					disabled={
						!name.trim() ||
						(kind !== "custom_endpoint" && !secret.trim()) ||
						create.isPending
					}
					onClick={() =>
						create.mutate({
							name: name.trim(),
							harness,
							kind,
							...(secret.trim() ? { secret: secret.trim() } : {}),
							...(baseUrl.trim() ? { baseUrl: baseUrl.trim() } : {}),
							scope,
							organizationIds: scope === "shared" ? orgIds : [],
						})
					}
				>
					<LuPlus className="size-3.5" />
					{create.isPending ? (
						<Trans>Saving…</Trans>
					) : (
						<Trans>Add profile</Trans>
					)}
				</Button>
			</div>

			<div className="flex flex-col gap-2 border-t border-border pt-4">
				<h4 className="text-xs font-semibold text-foreground">
					<Trans>Default profile per company and agent</Trans>
				</h4>
				{orgs.map((org) => (
					<div key={org.id} className="flex flex-wrap items-center gap-2">
						<span className="w-28 truncate text-xs font-medium">
							{org.name}
						</span>
						{CREDENTIAL_HARNESSES.map((h) => {
							const bound = bindings.find(
								(row) => row.organizationId === org.id && row.harness === h,
							);
							return (
								<Select
									key={h}
									value={bound?.credentialProfileId ?? NONE}
									onValueChange={(value) =>
										bind.mutate({
											organizationId: org.id,
											harness: h,
											credentialProfileId: value === NONE ? null : value,
										})
									}
								>
									<SelectTrigger size="sm" className="h-7 w-40 text-[11px]">
										<SelectValue />
									</SelectTrigger>
									<SelectContent>
										<SelectItem value={NONE}>
											{h}: <Trans>Auto / local</Trans>
										</SelectItem>
										{profiles
											.filter((p) => p.harness === h)
											.map((p) => (
												<SelectItem key={p.id} value={p.id}>
													{h}: {p.name}
												</SelectItem>
											))}
									</SelectContent>
								</Select>
							);
						})}
					</div>
				))}
			</div>
		</div>
	);
}
