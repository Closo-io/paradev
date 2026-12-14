"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@superset/ui/dialog";
import { Input } from "@superset/ui/input";
import { Label } from "@superset/ui/label";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
	isValidOrganizationSlug,
	slugifyOrganizationName,
} from "@/lib/organization-slug";
import { useTRPC } from "@/trpc/react";

export function CreateOrganizationDialog({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const [slug, setSlug] = useState("");
	const [slugTouched, setSlugTouched] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const createOrganization = useMutation(
		trpc.organization.create.mutationOptions(),
	);
	const canSubmit =
		name.trim().length > 0 &&
		isValidOrganizationSlug(slug) &&
		!createOrganization.isPending;

	const handleOpenChange = (next: boolean) => {
		if (!next && createOrganization.isPending) return;
		if (!next) {
			setName("");
			setSlug("");
			setSlugTouched(false);
			setError(null);
		}
		onOpenChange(next);
	};

	const handleSubmit = async (event: React.FormEvent) => {
		event.preventDefault();
		if (!canSubmit) return;
		setError(null);
		try {
			const created = await createOrganization.mutateAsync({
				name: name.trim(),
				slug,
			});
			await authClient.organization.setActive({ organizationId: created.id });
			await queryClient.invalidateQueries();
			toast.success(t({ message: "Organization created" }));
			handleOpenChange(false);
			router.refresh();
		} catch (err) {
			setError(
				errorMessage(err, t({ message: "Failed to create organization" })),
			);
		}
	};

	return (
		<Dialog open={open} onOpenChange={handleOpenChange}>
			<DialogContent className="sm:max-w-md">
				<form
					onSubmit={(event) => void handleSubmit(event)}
					className="space-y-4"
				>
					<DialogHeader>
						<DialogTitle>
							<Trans>Create organization</Trans>
						</DialogTitle>
						<DialogDescription>
							<Trans>
								Create a new workspace for your team. You can invite members
								after creating it.
							</Trans>
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-2">
						<Label htmlFor="create-org-name">
							<Trans>Name</Trans>
						</Label>
						<Input
							id="create-org-name"
							value={name}
							onChange={(event) => {
								setName(event.target.value);
								if (!slugTouched)
									setSlug(slugifyOrganizationName(event.target.value));
							}}
							placeholder={t({ message: "Acme Inc." })}
							disabled={createOrganization.isPending}
							autoFocus
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="create-org-slug">
							<Trans>Slug</Trans>
						</Label>
						<Input
							id="create-org-slug"
							value={slug}
							onChange={(event) => {
								setSlugTouched(true);
								setSlug(event.target.value.toLowerCase());
							}}
							placeholder="acme-inc"
							disabled={createOrganization.isPending}
						/>
						<p className="text-xs text-muted-foreground">
							<Trans>
								3–50 characters: lowercase letters, numbers, and hyphens.
							</Trans>
						</p>
					</div>
					{error && (
						<p role="alert" className="text-sm text-destructive">
							{error}
						</p>
					)}
					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => handleOpenChange(false)}
							disabled={createOrganization.isPending}
						>
							<Trans>Cancel</Trans>
						</Button>
						<Button type="submit" disabled={!canSubmit}>
							{createOrganization.isPending ? (
								<Trans>Creating…</Trans>
							) : (
								<Trans>Create organization</Trans>
							)}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
