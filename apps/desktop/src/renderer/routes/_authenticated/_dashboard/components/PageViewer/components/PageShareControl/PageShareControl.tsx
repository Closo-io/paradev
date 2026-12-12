import { Trans, useLingui } from "@lingui/react/macro";
import type { PageShareRole } from "@superset/db/enums";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import type { PageVisibility } from "@superset/ui/page-comments";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { ShareAccess, type ShareConfirmation } from "@superset/ui/share-access";
import { toast } from "@superset/ui/sonner";
import { Building2, Globe, Lock, Share2 } from "lucide-react";
import { useState } from "react";
import { usePageHeaderData } from "renderer/routes/_authenticated/_dashboard/hooks/usePageHeaderData";

export function PageShareControl({ slug }: { slug: string }) {
	const { t } = useLingui();
	const [open, setOpen] = useState(false);
	const { page, currentUserId, onSetVisibility, sharing } = usePageHeaderData({
		slug,
	});

	if (!page) return null;
	const organizationName = sharing.organizationName;
	const roleOptions = [
		{
			id: "view",
			label: t({ message: "Can view" }),
			description: t({ message: "Read the page" }),
		},
		{
			id: "comment",
			label: t({ message: "Can comment" }),
			description: t({ message: "Read the page and leave comments" }),
		},
		{
			id: "edit",
			label: t({ message: "Can edit" }),
			description: t({ message: "Publish new versions, rename and share" }),
		},
	];

	const copyLink = async () => {
		await navigator.clipboard.writeText(page.url);
		toast.success(t({ message: "Link copied" }));
	};

	const confirm = (from: string, to: string): ShareConfirmation | null => {
		if (to === "everyone" && from !== "everyone") {
			return {
				title: t({ message: "Make this page public?" }),
				description: t({
					message: `Anyone with the link can view it, including people outside ${organizationName} and people who aren't signed in.`,
				}),
				actionLabel: t({ message: "Make public" }),
			};
		}
		return null;
	};

	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					variant="outline"
					size="sm"
					className="h-7 gap-1.5 px-2 text-xs"
				>
					<Share2 className="size-3.5" />
					<Trans>Share</Trans>
				</Button>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-[30rem] max-w-[90vw] p-0">
				<ShareAccess
					title={<Trans>Share artifact</Trans>}
					owner={
						page.owner
							? {
									userId: page.owner.id,
									name: page.owner.name,
									email: page.owner.email,
									image: page.owner.image,
								}
							: null
					}
					currentUserId={currentUserId ?? null}
					grantees={sharing.grantees}
					canManage={page.canEdit ?? false}
					roles={roleOptions}
					defaultRole="comment"
					roleNote=""
					directory={sharing.directory}
					organizationName={organizationName}
					organizationLogo={sharing.organizationLogo ?? null}
					inviteNew={sharing.inviteNew}
					onUpgrade={sharing.onUpgrade}
					onCopyLink={copyLink}
					onAdd={sharing.onAdd}
					onRemove={sharing.onRemove}
					onSetRole={(grantee, role) =>
						sharing.onSetRole(grantee, role as PageShareRole)
					}
					onResendInvite={sharing.onResendInvite}
					general={{
						value: page.visibility,
						options: [
							{
								value: "just_me",
								label: t({ message: "Only people invited" }),
								icon: <Lock className="size-3.5" />,
							},
							{
								value: "org",
								label: t({ message: `Anyone in ${organizationName}` }),
								icon: <Building2 className="size-3.5" />,
								organization: true,
							},
							{
								value: "everyone",
								label: t({ message: "Anyone with the link" }),
								icon: <Globe className="size-3.5" />,
							},
						],
						onChange: async (next) => {
							try {
								await onSetVisibility(next as PageVisibility);
								if (next !== "just_me") await copyLink().catch(() => {});
							} catch (error) {
								toast.error(errorMessage(error));
							}
						},
						confirm,
						role: {
							value: sharing.organizationRole,
							options: roleOptions,
							appliesTo: ["org", "everyone"],
							onChange: (role) =>
								sharing.onSetOrganizationRole(role as PageShareRole),
						},
					}}
				/>
			</PopoverContent>
		</Popover>
	);
}
