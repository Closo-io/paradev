"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Avatar, AvatarFallback, AvatarImage } from "@superset/ui/avatar";
import { Button } from "@superset/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@superset/ui/card";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTRPC } from "@/trpc/react";

export function OrganizationGeneralCard({
	organization,
	isOwner,
}: {
	organization: { id: string; name: string; slug: string; logo: string | null };
	isOwner: boolean;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [name, setName] = useState(organization.name);
	const [logoPreview, setLogoPreview] = useState(organization.logo);

	useEffect(() => {
		setName(organization.name);
		setLogoPreview(organization.logo);
	}, [organization.name, organization.logo]);

	const refresh = async () => {
		await queryClient.invalidateQueries(
			trpc.user.myOrganizations.queryFilter(),
		);
		router.refresh();
	};

	const updateOrganization = useMutation(
		trpc.organization.update.mutationOptions({
			onSuccess: async () => {
				toast.success(t({ message: "Organization updated" }));
				await refresh();
			},
			onError: (error) =>
				toast.error(
					errorMessage(error, t({ message: "Failed to update organization" })),
				),
		}),
	);
	const uploadLogo = useMutation(
		trpc.organization.uploadLogo.mutationOptions({
			onSuccess: async (result) => {
				setLogoPreview(result.url);
				toast.success(t({ message: "Logo updated" }));
				await refresh();
			},
			onError: (error) =>
				toast.error(
					errorMessage(error, t({ message: "Failed to upload logo" })),
				),
		}),
	);

	const handleLogoFile = async (file: File | undefined) => {
		if (!file || !isOwner) return;
		if (file.size > 2 * 1024 * 1024) {
			toast.error(t({ message: "Logo must be 2 MB or smaller" }));
			return;
		}
		const dataUrl = await new Promise<string>((resolve, reject) => {
			const reader = new FileReader();
			reader.onload = () => resolve(String(reader.result));
			reader.onerror = () => reject(reader.error);
			reader.readAsDataURL(file);
		});
		const fileData = dataUrl.split(",")[1];
		if (!fileData) return;
		await uploadLogo.mutateAsync({
			organizationId: organization.id,
			fileData,
			fileName: file.name,
			mimeType: file.type || "image/png",
		});
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<Trans>General</Trans>
				</CardTitle>
				<CardDescription>
					{isOwner ? (
						<Trans>Update your organization&apos;s name and logo.</Trans>
					) : (
						<Trans>Only the organization owner can edit these settings.</Trans>
					)}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4">
				<div className="flex items-center gap-4">
					<Avatar className="size-12 rounded-md">
						<AvatarImage src={logoPreview ?? undefined} alt="" />
						<AvatarFallback className="rounded-md text-sm">
							{organization.name.charAt(0).toUpperCase()}
						</AvatarFallback>
					</Avatar>
					<div className="space-y-1">
						<input
							ref={fileInputRef}
							type="file"
							accept="image/*"
							className="hidden"
							onChange={(event) => {
								void handleLogoFile(event.target.files?.[0]);
								event.target.value = "";
							}}
						/>
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={!isOwner || uploadLogo.isPending}
							onClick={() => fileInputRef.current?.click()}
						>
							{uploadLogo.isPending ? (
								<Trans>Uploading…</Trans>
							) : (
								<Trans>Upload logo</Trans>
							)}
						</Button>
						<p className="text-xs text-muted-foreground">
							<Trans>PNG, JPG, or SVG up to 2 MB.</Trans>
						</p>
					</div>
				</div>
				<div className="space-y-2">
					<Label htmlFor="org-name">
						<Trans>Name</Trans>
					</Label>
					<div className="flex gap-2">
						<Input
							id="org-name"
							value={name}
							onChange={(event) => setName(event.target.value)}
							disabled={!isOwner || updateOrganization.isPending}
							maxLength={100}
						/>
						<Button
							type="button"
							variant="outline"
							disabled={
								!isOwner ||
								name.trim().length === 0 ||
								name.trim() === organization.name ||
								updateOrganization.isPending
							}
							onClick={() =>
								updateOrganization.mutate({
									id: organization.id,
									name: name.trim(),
								})
							}
						>
							<Trans>Save</Trans>
						</Button>
					</div>
				</div>
				<div className="space-y-2">
					<Label htmlFor="org-slug">
						<Trans>Slug</Trans>
					</Label>
					<Input id="org-slug" value={organization.slug} readOnly disabled />
				</div>
			</CardContent>
		</Card>
	);
}
