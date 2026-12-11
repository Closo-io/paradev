import { db } from "@superset/db/client";
import {
	credentialProfileKinds,
	credentialProfileOrganizations,
	credentialProfileScopes,
	credentialProfiles,
	members,
	organizationHarnessBindings,
} from "@superset/db/schema";
import {
	CREDENTIAL_HARNESSES,
	credentialProfileToEnv,
	maskCredentialSecret,
	selectCredentialProfileForLaunch,
} from "@superset/shared/company-workspaces";
import { open, seal } from "@superset/shared/secret-box";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { userError } from "../../i18n-error";
import { createTRPCRouter, personProcedure } from "../../trpc";
import { verifyOrgAdmin, verifyOrgMembership } from "../integration/utils";
import { requireActiveOrgMembership } from "../utils/active-org";

export function credentialProfileAad(profileId: string): string {
	return `v1:credential-profile:${profileId}`;
}

async function userOrgIds(userId: string): Promise<string[]> {
	const rows = await db
		.select({ organizationId: members.organizationId })
		.from(members)
		.where(eq(members.userId, userId));
	return rows.map((row) => row.organizationId);
}

async function requireUsableProfile(input: {
	profileId: string;
	organizationId: string;
	harness: string;
	userId: string;
}) {
	const [profile] = await db
		.select({
			id: credentialProfiles.id,
			harness: credentialProfiles.harness,
			scope: credentialProfiles.scope,
			ownerUserId: credentialProfiles.ownerUserId,
			encryptedSecret: credentialProfiles.encryptedSecret,
			baseUrl: credentialProfiles.baseUrl,
			defaultModel: credentialProfiles.defaultModel,
		})
		.from(credentialProfiles)
		.where(eq(credentialProfiles.id, input.profileId))
		.limit(1);
	if (!profile || profile.harness !== input.harness) {
		throw userError({
			code: "NOT_FOUND",
			message: "Credential profile not found for this harness",
			i18nKey: "serverError.credentialProfiles.notFound",
		});
	}
	if (profile.ownerUserId !== input.userId) {
		if (profile.scope !== "shared") {
			throw userError({
				code: "FORBIDDEN",
				message: "This personal credential profile belongs to another user",
				i18nKey: "serverError.credentialProfiles.personalForbidden",
			});
		}
		const [assignment] = await db
			.select({ profileId: credentialProfileOrganizations.profileId })
			.from(credentialProfileOrganizations)
			.where(
				and(
					eq(credentialProfileOrganizations.profileId, profile.id),
					eq(
						credentialProfileOrganizations.organizationId,
						input.organizationId,
					),
				),
			)
			.limit(1);
		if (!assignment) {
			throw userError({
				code: "FORBIDDEN",
				message: "This shared profile is not assigned to this organization",
				i18nKey: "serverError.credentialProfiles.notAssigned",
			});
		}
	}
	return profile;
}

export async function resolveLaunchProfile(input: {
	organizationId: string;
	userId: string;
	harness: string;
	sessionProfileId?: string | null;
	projectProfileId?: string | null;
}) {
	const orgBindings = await db
		.select({
			credentialProfileId: organizationHarnessBindings.credentialProfileId,
		})
		.from(organizationHarnessBindings)
		.where(
			and(
				eq(organizationHarnessBindings.organizationId, input.organizationId),
				eq(organizationHarnessBindings.harness, input.harness),
			),
		)
		.limit(1);
	const personalDefaults = await db
		.select({ id: credentialProfiles.id })
		.from(credentialProfiles)
		.where(
			and(
				eq(credentialProfiles.ownerUserId, input.userId),
				eq(credentialProfiles.harness, input.harness),
				eq(credentialProfiles.scope, "personal"),
				eq(credentialProfiles.isDefault, true),
			),
		)
		.limit(1);

	const orgBindingProfileId = orgBindings[0]?.credentialProfileId ?? null;
	const personalDefaultProfileId = personalDefaults[0]?.id ?? null;
	const candidateIds = [
		input.sessionProfileId,
		input.projectProfileId,
		orgBindingProfileId,
		personalDefaultProfileId,
	].filter((id): id is string => Boolean(id));
	if (candidateIds.length === 0) {
		return { profileId: null, source: "local" as const, env: {} };
	}

	const rows = await db
		.select({
			id: credentialProfiles.id,
			harness: credentialProfiles.harness,
			scope: credentialProfiles.scope,
			ownerUserId: credentialProfiles.ownerUserId,
			kind: credentialProfiles.kind,
			encryptedSecret: credentialProfiles.encryptedSecret,
			baseUrl: credentialProfiles.baseUrl,
			defaultModel: credentialProfiles.defaultModel,
			organizationId: credentialProfileOrganizations.organizationId,
		})
		.from(credentialProfiles)
		.leftJoin(
			credentialProfileOrganizations,
			eq(credentialProfileOrganizations.profileId, credentialProfiles.id),
		)
		.where(inArray(credentialProfiles.id, candidateIds));

	const orgIdsByProfile = new Map<string, string[]>();
	for (const row of rows) {
		if (!row.organizationId) continue;
		const list = orgIdsByProfile.get(row.id) ?? [];
		list.push(row.organizationId);
		orgIdsByProfile.set(row.id, list);
	}
	const selected = selectCredentialProfileForLaunch({
		harness: input.harness,
		organizationId: input.organizationId,
		userId: input.userId,
		sessionProfileId: input.sessionProfileId,
		projectProfileId: input.projectProfileId,
		orgBindingProfileId,
		personalDefaultProfileId,
		profiles: rows.map((row) => ({
			id: row.id,
			harness: row.harness,
			ownerUserId: row.ownerUserId,
			scope: row.scope,
			organizationIds: orgIdsByProfile.get(row.id) ?? [],
		})),
	});
	if (!selected.profileId) {
		return { profileId: null, source: "local" as const, env: {} };
	}
	const chosen = rows.find((row) => row.id === selected.profileId);
	if (!chosen) return { profileId: null, source: "local" as const, env: {} };
	const secret = chosen.encryptedSecret
		? open(chosen.encryptedSecret, credentialProfileAad(chosen.id))
		: null;
	return {
		profileId: chosen.id,
		source: selected.source,
		env: credentialProfileToEnv({
			harness: chosen.harness,
			kind: chosen.kind,
			secret,
			baseUrl: chosen.baseUrl,
			defaultModel: chosen.defaultModel,
		}),
	};
}

export const credentialProfilesRouter = createTRPCRouter({
	list: personProcedure.query(async ({ ctx }) => {
		const userId = ctx.session.user.id;
		const orgIds = await userOrgIds(userId);
		const owned = await db
			.select({
				id: credentialProfiles.id,
				name: credentialProfiles.name,
				harness: credentialProfiles.harness,
				kind: credentialProfiles.kind,
				baseUrl: credentialProfiles.baseUrl,
				defaultModel: credentialProfiles.defaultModel,
				scope: credentialProfiles.scope,
				isDefault: credentialProfiles.isDefault,
				encryptedSecret: credentialProfiles.encryptedSecret,
				secretHint: credentialProfiles.secretHint,
				ownerUserId: credentialProfiles.ownerUserId,
				updatedAt: credentialProfiles.updatedAt,
			})
			.from(credentialProfiles)
			.where(eq(credentialProfiles.ownerUserId, userId));

		const shared = orgIds.length
			? await db
					.select({
						id: credentialProfiles.id,
						name: credentialProfiles.name,
						harness: credentialProfiles.harness,
						kind: credentialProfiles.kind,
						baseUrl: credentialProfiles.baseUrl,
						defaultModel: credentialProfiles.defaultModel,
						scope: credentialProfiles.scope,
						isDefault: credentialProfiles.isDefault,
						encryptedSecret: credentialProfiles.encryptedSecret,
						secretHint: credentialProfiles.secretHint,
						ownerUserId: credentialProfiles.ownerUserId,
						updatedAt: credentialProfiles.updatedAt,
					})
					.from(credentialProfiles)
					.innerJoin(
						credentialProfileOrganizations,
						eq(credentialProfileOrganizations.profileId, credentialProfiles.id),
					)
					.innerJoin(
						members,
						eq(
							members.organizationId,
							credentialProfileOrganizations.organizationId,
						),
					)
					.where(
						and(
							eq(members.userId, userId),
							eq(credentialProfiles.scope, "shared"),
						),
					)
			: [];

		const byId = new Map(
			[...owned, ...shared].map((profile) => [profile.id, profile]),
		);
		const profiles = [...byId.values()];
		if (profiles.length === 0) return { profiles: [], organizationIds: orgIds };
		const assignments = await db
			.select({
				profileId: credentialProfileOrganizations.profileId,
				organizationId: credentialProfileOrganizations.organizationId,
			})
			.from(credentialProfileOrganizations)
			.where(
				inArray(
					credentialProfileOrganizations.profileId,
					profiles.map((profile) => profile.id),
				),
			);
		const bindings = orgIds.length
			? await db
					.select({
						organizationId: organizationHarnessBindings.organizationId,
						harness: organizationHarnessBindings.harness,
						credentialProfileId:
							organizationHarnessBindings.credentialProfileId,
					})
					.from(organizationHarnessBindings)
					.where(inArray(organizationHarnessBindings.organizationId, orgIds))
			: [];

		return {
			organizationIds: orgIds,
			bindings,
			profiles: profiles.map((profile) => ({
				id: profile.id,
				name: profile.name,
				harness: profile.harness,
				kind: profile.kind,
				baseUrl: profile.baseUrl,
				defaultModel: profile.defaultModel,
				scope: profile.scope,
				isDefault: profile.isDefault,
				hasSecret: Boolean(profile.encryptedSecret),
				secretHint: profile.secretHint,
				isOwner: profile.ownerUserId === userId,
				organizationIds: assignments
					.filter((row) => row.profileId === profile.id)
					.map((row) => row.organizationId),
				updatedAt: profile.updatedAt,
			})),
		};
	}),

	create: personProcedure
		.input(
			z
				.object({
					name: z.string().trim().min(1).max(100),
					harness: z.enum(CREDENTIAL_HARNESSES),
					kind: z.enum(credentialProfileKinds),
					secret: z.string().trim().min(1).max(8192).optional(),
					baseUrl: z.string().url().max(500).optional(),
					defaultModel: z.string().trim().max(100).optional(),
					scope: z.enum(credentialProfileScopes).default("personal"),
					isDefault: z.boolean().default(false),
					organizationIds: z.array(z.uuid()).max(50).default([]),
				})
				.refine(
					(value) => value.kind === "custom_endpoint" || Boolean(value.secret),
					{
						message: "An API key or account token is required",
						path: ["secret"],
					},
				),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const id = crypto.randomUUID();
			if (input.organizationIds.length) {
				await Promise.all(
					input.organizationIds.map((orgId) =>
						verifyOrgMembership(userId, orgId),
					),
				);
			}
			if (input.isDefault) {
				await db
					.update(credentialProfiles)
					.set({ isDefault: false })
					.where(
						and(
							eq(credentialProfiles.ownerUserId, userId),
							eq(credentialProfiles.harness, input.harness),
						),
					);
			}
			const secret = input.secret?.trim();
			await db.insert(credentialProfiles).values({
				id,
				ownerUserId: userId,
				name: input.name,
				harness: input.harness,
				kind: input.kind,
				encryptedSecret: secret ? seal(secret, credentialProfileAad(id)) : null,
				secretHint: secret ? maskCredentialSecret(secret) : null,
				baseUrl: input.baseUrl ?? null,
				defaultModel: input.defaultModel ?? null,
				scope: input.scope,
				isDefault: input.isDefault,
			});
			const orgIds = input.scope === "shared" ? input.organizationIds : [];
			if (orgIds.length) {
				await db
					.insert(credentialProfileOrganizations)
					.values(
						orgIds.map((organizationId) => ({ profileId: id, organizationId })),
					);
			}
			return { id };
		}),

	update: personProcedure
		.input(
			z.object({
				id: z.uuid(),
				name: z.string().trim().min(1).max(100).optional(),
				secret: z.string().trim().min(1).max(8192).optional(),
				baseUrl: z.string().url().max(500).nullable().optional(),
				defaultModel: z.string().trim().max(100).nullable().optional(),
				scope: z.enum(credentialProfileScopes).optional(),
				isDefault: z.boolean().optional(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const [existing] = await db
				.select({
					id: credentialProfiles.id,
					harness: credentialProfiles.harness,
				})
				.from(credentialProfiles)
				.where(
					and(
						eq(credentialProfiles.id, input.id),
						eq(credentialProfiles.ownerUserId, userId),
					),
				)
				.limit(1);
			if (!existing) {
				throw userError({
					code: "NOT_FOUND",
					message: "Credential profile not found",
					i18nKey: "serverError.credentialProfiles.notFound",
				});
			}
			if (input.isDefault) {
				await db
					.update(credentialProfiles)
					.set({ isDefault: false })
					.where(
						and(
							eq(credentialProfiles.ownerUserId, userId),
							eq(credentialProfiles.harness, existing.harness),
						),
					);
			}
			const secret = input.secret?.trim();
			await db
				.update(credentialProfiles)
				.set({
					...(input.name !== undefined ? { name: input.name } : {}),
					...(input.baseUrl !== undefined ? { baseUrl: input.baseUrl } : {}),
					...(input.defaultModel !== undefined
						? { defaultModel: input.defaultModel }
						: {}),
					...(input.scope !== undefined ? { scope: input.scope } : {}),
					...(input.isDefault !== undefined
						? { isDefault: input.isDefault }
						: {}),
					...(secret
						? {
								encryptedSecret: seal(secret, credentialProfileAad(input.id)),
								secretHint: maskCredentialSecret(secret),
							}
						: {}),
				})
				.where(eq(credentialProfiles.id, input.id));
			if (input.scope === "personal") {
				await db
					.delete(credentialProfileOrganizations)
					.where(eq(credentialProfileOrganizations.profileId, input.id));
			}
			return { id: input.id };
		}),

	remove: personProcedure
		.input(z.object({ id: z.uuid() }))
		.mutation(async ({ ctx, input }) => {
			await db
				.delete(credentialProfiles)
				.where(
					and(
						eq(credentialProfiles.id, input.id),
						eq(credentialProfiles.ownerUserId, ctx.session.user.id),
					),
				);
			return { id: input.id };
		}),

	setOrganizations: personProcedure
		.input(
			z.object({ id: z.uuid(), organizationIds: z.array(z.uuid()).max(50) }),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const [existing] = await db
				.select({ id: credentialProfiles.id })
				.from(credentialProfiles)
				.where(
					and(
						eq(credentialProfiles.id, input.id),
						eq(credentialProfiles.ownerUserId, userId),
					),
				)
				.limit(1);
			if (!existing) {
				throw userError({
					code: "NOT_FOUND",
					message: "Credential profile not found",
					i18nKey: "serverError.credentialProfiles.notFound",
				});
			}
			await Promise.all(
				input.organizationIds.map((orgId) =>
					verifyOrgMembership(userId, orgId),
				),
			);
			await db
				.delete(credentialProfileOrganizations)
				.where(eq(credentialProfileOrganizations.profileId, input.id));
			if (input.organizationIds.length) {
				await db.insert(credentialProfileOrganizations).values(
					input.organizationIds.map((organizationId) => ({
						profileId: input.id,
						organizationId,
					})),
				);
			}
			return { id: input.id };
		}),

	bindHarness: personProcedure
		.input(
			z.object({
				organizationId: z.uuid(),
				harness: z.enum(CREDENTIAL_HARNESSES),
				credentialProfileId: z.uuid().nullable(),
			}),
		)
		.mutation(async ({ ctx, input }) => {
			const userId = ctx.session.user.id;
			const { membership } = await verifyOrgMembership(
				userId,
				input.organizationId,
			);
			const isAdmin =
				membership.role === "owner" || membership.role === "admin";
			if (!isAdmin) {
				const profile = input.credentialProfileId
					? await requireUsableProfile({
							profileId: input.credentialProfileId,
							organizationId: input.organizationId,
							harness: input.harness,
							userId,
						})
					: null;
				if (!profile) await verifyOrgAdmin(userId, input.organizationId);
			}
			if (!input.credentialProfileId) {
				await db
					.delete(organizationHarnessBindings)
					.where(
						and(
							eq(
								organizationHarnessBindings.organizationId,
								input.organizationId,
							),
							eq(organizationHarnessBindings.harness, input.harness),
						),
					);
				return { bound: null };
			}
			await requireUsableProfile({
				profileId: input.credentialProfileId,
				organizationId: input.organizationId,
				harness: input.harness,
				userId,
			});
			await db
				.insert(organizationHarnessBindings)
				.values({
					organizationId: input.organizationId,
					harness: input.harness,
					credentialProfileId: input.credentialProfileId,
				})
				.onConflictDoUpdate({
					target: [
						organizationHarnessBindings.organizationId,
						organizationHarnessBindings.harness,
					],
					set: { credentialProfileId: input.credentialProfileId },
				});
			return { bound: input.credentialProfileId };
		}),

	resolveForLaunch: personProcedure
		.input(
			z.object({
				harness: z.enum(CREDENTIAL_HARNESSES),
				sessionProfileId: z.uuid().nullish(),
				projectProfileId: z.uuid().nullish(),
			}),
		)
		.query(async ({ ctx, input }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			return resolveLaunchProfile({
				organizationId,
				userId: ctx.session.user.id,
				harness: input.harness,
				sessionProfileId: input.sessionProfileId,
				projectProfileId: input.projectProfileId,
			});
		}),
});
