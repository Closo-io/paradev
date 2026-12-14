"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { authClient } from "@superset/auth/client";
import { errorMessage } from "@superset/i18n/errors";
import { Avatar, AvatarFallback, AvatarImage } from "@superset/ui/avatar";
import { Badge } from "@superset/ui/badge";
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
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@superset/ui/select";
import { toast } from "@superset/ui/sonner";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTRPC } from "@/trpc/react";

type OrgRole = "owner" | "admin" | "member";

export interface MemberRow {
	id: string;
	userId: string;
	role: string;
	user: {
		id: string;
		name: string | null;
		email: string | null;
		image: string | null;
	};
}

export function OrganizationMembersCard({
	organizationId,
	members,
	currentUserId,
	myRole,
}: {
	organizationId: string;
	members: MemberRow[];
	currentUserId: string | undefined;
	myRole: string | null | undefined;
}) {
	const { t } = useLingui();
	const trpc = useTRPC();
	const queryClient = useQueryClient();
	const canManage = myRole === "owner" || myRole === "admin";
	const [email, setEmail] = useState("");
	const [inviteRole, setInviteRole] = useState<"admin" | "member">("member");
	const [isInviting, setIsInviting] = useState(false);

	const invitations = useQuery({
		...trpc.organization.listInvitations.queryOptions(),
		enabled: canManage,
	});

	const updateRole = useMutation(
		trpc.organization.updateMemberRole.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries(
					trpc.organization.listMembers.queryFilter(),
				);
			},
			onError: (error) =>
				toast.error(
					errorMessage(error, t({ message: "Failed to update role" })),
				),
		}),
	);
	const removeMember = useMutation(
		trpc.organization.removeMember.mutationOptions({
			onSuccess: async () => {
				toast.success(t({ message: "Member removed" }));
				await queryClient.invalidateQueries(
					trpc.organization.listMembers.queryFilter(),
				);
			},
			onError: (error) =>
				toast.error(
					errorMessage(error, t({ message: "Failed to remove member" })),
				),
		}),
	);

	const handleInvite = async (event: React.FormEvent) => {
		event.preventDefault();
		const trimmed = email.trim().toLowerCase();
		if (!trimmed || !canManage || isInviting) return;
		setIsInviting(true);
		try {
			const { error } = await authClient.organization.inviteMember({
				organizationId,
				email: trimmed,
				role: inviteRole,
				resend: true,
			});
			if (error) throw error;
			setEmail("");
			toast.success(t({ message: "Invitation sent" }));
			await queryClient.invalidateQueries(
				trpc.organization.listInvitations.queryFilter(),
			);
		} catch (err) {
			toast.error(
				errorMessage(err, t({ message: "Failed to send invitation" })),
			);
		} finally {
			setIsInviting(false);
		}
	};

	const handleCancelInvitation = async (invitationId: string) => {
		try {
			const { error } = await authClient.organization.cancelInvitation({
				invitationId,
			});
			if (error) throw error;
			toast.success(t({ message: "Invitation canceled" }));
			await queryClient.invalidateQueries(
				trpc.organization.listInvitations.queryFilter(),
			);
		} catch (err) {
			toast.error(
				errorMessage(err, t({ message: "Failed to cancel invitation" })),
			);
		}
	};

	return (
		<Card>
			<CardHeader>
				<CardTitle>
					<Trans>Members</Trans>
				</CardTitle>
				<CardDescription>
					<Trans>
						Manage who belongs to this organization and their roles.
					</Trans>
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-5">
				{canManage && (
					<form
						onSubmit={(event) => void handleInvite(event)}
						className="flex flex-wrap items-end gap-2 rounded-md border bg-muted/30 p-3"
					>
						<div className="min-w-48 flex-1 space-y-1.5">
							<Label htmlFor="invite-email">
								<Trans>Invite by email</Trans>
							</Label>
							<Input
								id="invite-email"
								type="email"
								required
								value={email}
								onChange={(event) => setEmail(event.target.value)}
								placeholder="teammate@company.com"
								disabled={isInviting}
							/>
						</div>
						<Select
							value={inviteRole}
							onValueChange={(value) =>
								setInviteRole(value as "admin" | "member")
							}
						>
							<SelectTrigger
								className="w-32"
								aria-label={t({ message: "Role" })}
							>
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="member">
									<Trans>Member</Trans>
								</SelectItem>
								<SelectItem value="admin">
									<Trans>Admin</Trans>
								</SelectItem>
							</SelectContent>
						</Select>
						<Button type="submit" disabled={!email.trim() || isInviting}>
							{isInviting ? <Trans>Inviting…</Trans> : <Trans>Invite</Trans>}
						</Button>
					</form>
				)}

				<div className="divide-y rounded-md border">
					{members.map((member) => {
						const role = member.role as OrgRole;
						const isSelf = member.userId === currentUserId;
						const canEditRole =
							canManage && !isSelf && !(myRole === "admin" && role === "owner");
						return (
							<div
								key={member.id}
								className="flex items-center gap-3 px-3 py-2.5"
							>
								<Avatar className="size-8 shrink-0">
									<AvatarImage src={member.user.image ?? undefined} alt="" />
									<AvatarFallback className="text-xs">
										{(member.user.name ?? member.user.email ?? "?")
											.charAt(0)
											.toUpperCase()}
									</AvatarFallback>
								</Avatar>
								<div className="min-w-0 flex-1">
									<div className="truncate text-sm font-medium">
										{member.user.name ?? member.user.email}
										{isSelf && (
											<span className="ml-1.5 text-xs font-normal text-muted-foreground">
												(<Trans>You</Trans>)
											</span>
										)}
									</div>
									<div className="truncate text-xs text-muted-foreground">
										{member.user.email}
									</div>
								</div>
								{canEditRole ? (
									<Select
										value={role}
										onValueChange={(value) =>
											updateRole.mutate({
												organizationId,
												memberId: member.id,
												role: value as OrgRole,
											})
										}
									>
										<SelectTrigger
											className="w-32"
											size="sm"
											aria-label={t({ message: "Role" })}
										>
											<SelectValue />
										</SelectTrigger>
										<SelectContent>
											<SelectItem value="member">
												<Trans>Member</Trans>
											</SelectItem>
											<SelectItem value="admin">
												<Trans>Admin</Trans>
											</SelectItem>
											{myRole === "owner" && (
												<SelectItem value="owner">
													<Trans>Owner</Trans>
												</SelectItem>
											)}
										</SelectContent>
									</Select>
								) : (
									<Badge variant="secondary" className="capitalize">
										{role === "owner" ? (
											<Trans>Owner</Trans>
										) : role === "admin" ? (
											<Trans>Admin</Trans>
										) : (
											<Trans>Member</Trans>
										)}
									</Badge>
								)}
								{canEditRole && (
									<Button
										type="button"
										variant="ghost"
										size="sm"
										className="text-destructive hover:text-destructive"
										disabled={removeMember.isPending}
										onClick={() => {
											if (
												window.confirm(
													t({
														message: `Remove ${member.user.email ?? "this member"} from the organization?`,
													}),
												)
											) {
												removeMember.mutate({
													organizationId,
													userId: member.userId,
												});
											}
										}}
									>
										<Trans>Remove</Trans>
									</Button>
								)}
							</div>
						);
					})}
				</div>

				{canManage && (invitations.data?.length ?? 0) > 0 && (
					<div className="space-y-2">
						<div className="text-sm font-medium">
							<Trans>Pending invitations</Trans>
						</div>
						<div className="divide-y rounded-md border">
							{invitations.data?.map((invitation) => (
								<div
									key={invitation.id}
									className="flex items-center gap-3 px-3 py-2.5"
								>
									<div className="min-w-0 flex-1 truncate text-sm">
										{invitation.email}
									</div>
									<Badge variant="outline" className="capitalize">
										{invitation.role}
									</Badge>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => void handleCancelInvitation(invitation.id)}
									>
										<Trans>Cancel</Trans>
									</Button>
								</div>
							))}
						</div>
					</div>
				)}
			</CardContent>
		</Card>
	);
}
