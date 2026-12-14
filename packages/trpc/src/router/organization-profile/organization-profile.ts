import { db } from "@superset/db/client";
import { organizationProfiles, organizations } from "@superset/db/schema";
import { findOrgMembership } from "@superset/db/utils";
import {
	APPZ_DEFAULT_PROFILE,
	CLOSO_DEFAULT_PROFILE,
	EMPTY_ORGANIZATION_PROFILE,
	INTEGRA_DEFAULT_PROFILE,
	type OrganizationProfileData,
	organizationProfileDataSchema,
	organizationProfileUpdateSchema,
} from "@superset/shared/organization-profile";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { env } from "../../env";
import { userError } from "../../i18n-error";
import { nudge } from "../../lib/realtime";
import { createTRPCRouter, personProcedure } from "../../trpc";
import { verifyOrgAdmin } from "../integration/utils";
import { clearArtifactDomainCache } from "../page/page-url";
import {
	requireActiveOrgId,
	requireActiveOrgMembership,
} from "../utils/active-org";

export function seedProfileForOrganization(
	organizationSlug: string | undefined,
	rawSeedJson: string | undefined = env.ORGANIZATION_PROFILE_SEED_JSON,
): OrganizationProfileData | null {
	if (organizationSlug === "closo") {
		return {
			...CLOSO_DEFAULT_PROFILE,
			artifactDomain:
				env.CLOSO_ARTIFACT_DOMAIN?.trim() ||
				CLOSO_DEFAULT_PROFILE.artifactDomain ||
				"artifacts.closo.io",
		};
	}
	if (organizationSlug === "allpaypayz") return APPZ_DEFAULT_PROFILE;
	if (organizationSlug === "ai-integra") return INTEGRA_DEFAULT_PROFILE;
	if (!rawSeedJson) return null;
	try {
		const parsed = organizationProfileDataSchema.safeParse(
			JSON.parse(rawSeedJson),
		);
		return parsed.success ? parsed.data : null;
	} catch {
		return null;
	}
}

export const organizationProfileRouter = createTRPCRouter({
	get: personProcedure.query(async ({ ctx }) => {
		const organizationId = await requireActiveOrgMembership(ctx);
		const [row, membership, org] = await Promise.all([
			db.query.organizationProfiles.findFirst({
				where: eq(organizationProfiles.organizationId, organizationId),
			}),
			findOrgMembership({
				userId: ctx.session.user.id,
				organizationId,
			}),
			db.query.organizations.findFirst({
				where: eq(organizations.id, organizationId),
				columns: { slug: true },
			}),
		]);

		return {
			profile: row
				? organizationProfileDataSchema.parse({
						artifactDomain: row.artifactDomain,
						themes: row.themes,
						// Upgrade only the built-in placeholder in stored Closo profiles.
						tabs:
							org?.slug === "closo"
								? row.tabs.map((tab) =>
										tab.id === "atlas" &&
										tab.kind === "placeholder" &&
										tab.title === "Atlas" &&
										(!tab.placeholderDescription ||
											tab.placeholderDescription === "Coming Soon")
											? {
													...tab,
													kind: "url" as const,
													url: "https://atlas.closo.io/",
													placeholderDescription: undefined,
													placeholderTitle: undefined,
												}
											: tab,
									)
								: row.tabs,
						featuredPlugins: row.featuredPlugins,
						automationTemplates: row.automationTemplates,
					})
				: seedProfileForOrganization(org?.slug),
			canEdit: membership?.role === "owner" || membership?.role === "admin",
		};
	}),

	update: personProcedure
		.input(organizationProfileUpdateSchema)
		.mutation(async ({ ctx, input }) => {
			const organizationId = requireActiveOrgId(ctx);
			await verifyOrgAdmin(ctx.session.user.id, organizationId);

			const existing = await db.query.organizationProfiles.findFirst({
				where: eq(organizationProfiles.organizationId, organizationId),
			});
			const org = existing
				? null
				: await db.query.organizations.findFirst({
						where: eq(organizations.id, organizationId),
						columns: { slug: true },
					});
			const base = existing
				? organizationProfileDataSchema.parse({
						themes: existing.themes,
						tabs: existing.tabs,
						featuredPlugins: existing.featuredPlugins,
						automationTemplates: existing.automationTemplates,
					})
				: (seedProfileForOrganization(org?.slug) ?? EMPTY_ORGANIZATION_PROFILE);

			const next = organizationProfileDataSchema.parse({
				artifactDomain:
					input.artifactDomain !== undefined
						? input.artifactDomain
						: (base.artifactDomain ?? null),
				themes: input.themes ?? base.themes,
				tabs: input.tabs ?? base.tabs,
				featuredPlugins: input.featuredPlugins ?? base.featuredPlugins,
				automationTemplates:
					input.automationTemplates ?? base.automationTemplates,
			});

			const [row] = await db
				.insert(organizationProfiles)
				.values({
					organizationId,
					...next,
					updatedByUserId: ctx.session.user.id,
				})
				.onConflictDoUpdate({
					target: organizationProfiles.organizationId,
					set: { ...next, updatedByUserId: ctx.session.user.id },
				})
				.returning()
				.catch((error: unknown) => {
					if (
						error &&
						typeof error === "object" &&
						"code" in error &&
						(error as { code?: unknown }).code === "23505"
					) {
						throw userError({
							code: "CONFLICT",
							message:
								"This artifact domain is already used by another organization",
							i18nKey: "serverError.organizationProfile.artifactDomainTaken",
						});
					}
					throw error;
				});

			if (!row) {
				throw new TRPCError({
					code: "INTERNAL_SERVER_ERROR",
					message: "Failed to save organization profile",
				});
			}
			clearArtifactDomainCache(organizationId);
			nudge(organizationId, "organization_profile");
			return {
				profile: next,
				canEdit: true,
			};
		}),
});
