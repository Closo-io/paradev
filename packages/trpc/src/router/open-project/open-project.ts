import { db } from "@superset/db/client";
import { organizationOpenProjectConfigs } from "@superset/db/schema";
import { findOrgMembership } from "@superset/db/utils";
import {
	evaluateOpenProjectPrPolicy,
	type OpenProjectPrPolicy,
	organizationOpenProjectConfigUpdateSchema,
} from "@superset/shared/open-project";
import { open, seal, secretsKeyConfigured } from "@superset/shared/secret-box";
import { TRPCError, type TRPCRouterRecord } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { env } from "../../env";
import { userError } from "../../i18n-error";
import { createTRPCRouter, personProcedure } from "../../trpc";
import { verifyOrgAdmin } from "../integration/utils";
import {
	requireActiveOrgId,
	requireActiveOrgMembership,
} from "../utils/active-org";
import { createOpenProjectClient, type OpenProjectClient } from "./client";
import { draftOpenProjectComment } from "./draft";

export function openProjectTokenAad(organizationId: string): string {
	return `organization-openproject:${organizationId}`;
}

export async function provisionClosoOpenProjectConfig(
	organizationId: string,
	updatedByUserId?: string,
	settings: {
		baseUrl?: string | undefined;
		apiToken?: string | undefined;
	} = {},
): Promise<boolean> {
	const baseUrl = (settings.baseUrl ?? env.CLOSO_OPENPROJECT_BASE_URL)
		?.trim()
		.replace(/\/+$/, "");
	const apiToken = (
		settings.apiToken ?? env.CLOSO_OPENPROJECT_API_TOKEN
	)?.trim();
	if (!baseUrl || !apiToken || !secretsKeyConfigured()) return false;
	const existing = await db.query.organizationOpenProjectConfigs.findFirst({
		where: eq(organizationOpenProjectConfigs.organizationId, organizationId),
		columns: { organizationId: true },
	});
	if (existing) return false;
	await db
		.insert(organizationOpenProjectConfigs)
		.values({
			organizationId,
			baseUrl,
			encryptedApiToken: seal(apiToken, openProjectTokenAad(organizationId)),
			authType: "api_key",
			prTitleTemplate: "{task}: {description} ({env})",
			...(updatedByUserId ? { updatedByUserId } : {}),
		})
		.onConflictDoNothing({
			target: organizationOpenProjectConfigs.organizationId,
		});
	return true;
}

const EMPTY_POLICY: OpenProjectPrPolicy = {
	requireTaskLink: false,
	prTitleTemplate: null,
	requireTaskComment: false,
};

async function clientForOrganization(
	organizationId: string,
	clientFactory: typeof createOpenProjectClient = createOpenProjectClient,
): Promise<{ client: OpenProjectClient; policy: OpenProjectPrPolicy }> {
	const row = await db.query.organizationOpenProjectConfigs.findFirst({
		where: eq(organizationOpenProjectConfigs.organizationId, organizationId),
	});
	if (!row?.encryptedApiToken) {
		throw userError({
			code: "PRECONDITION_FAILED",
			message: "OpenProject is not configured for this organization",
			i18nKey: "serverError.openProject.notConfigured",
		});
	}
	const token = open(
		row.encryptedApiToken,
		openProjectTokenAad(organizationId),
	);
	return {
		client: clientFactory({
			baseUrl: row.baseUrl,
			token,
			authType: row.authType,
		}),
		policy: {
			requireTaskLink: row.requireTaskLink,
			prTitleTemplate: row.prTitleTemplate,
			requireTaskComment: row.requireTaskComment,
		},
	};
}

export function createOpenProjectRouter(
	deps: { clientFactory?: typeof createOpenProjectClient } = {},
) {
	return createTRPCRouter({
		getConfig: personProcedure.query(async ({ ctx }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const [row, membership] = await Promise.all([
				db.query.organizationOpenProjectConfigs.findFirst({
					where: eq(
						organizationOpenProjectConfigs.organizationId,
						organizationId,
					),
				}),
				findOrgMembership({
					userId: ctx.session.user.id,
					organizationId,
				}),
			]);
			return {
				config: row
					? {
							baseUrl: row.baseUrl,
							authType: row.authType,
							requireTaskLink: row.requireTaskLink,
							prTitleTemplate: row.prTitleTemplate,
							requireTaskComment: row.requireTaskComment,
							hasToken: Boolean(row.encryptedApiToken),
						}
					: null,
				canEdit: membership?.role === "owner" || membership?.role === "admin",
			};
		}),

		updateConfig: personProcedure
			.input(organizationOpenProjectConfigUpdateSchema)
			.mutation(async ({ ctx, input }) => {
				const organizationId = requireActiveOrgId(ctx);
				await verifyOrgAdmin(ctx.session.user.id, organizationId);

				const encryptedApiToken = input.apiToken
					? seal(input.apiToken, openProjectTokenAad(organizationId))
					: undefined;

				const [row] = await db
					.insert(organizationOpenProjectConfigs)
					.values({
						organizationId,
						baseUrl: input.baseUrl,
						authType: input.authType,
						requireTaskLink: input.requireTaskLink,
						prTitleTemplate: input.prTitleTemplate ?? null,
						requireTaskComment: input.requireTaskComment,
						...(encryptedApiToken ? { encryptedApiToken } : {}),
						updatedByUserId: ctx.session.user.id,
					})
					.onConflictDoUpdate({
						target: organizationOpenProjectConfigs.organizationId,
						set: {
							baseUrl: input.baseUrl,
							authType: input.authType,
							requireTaskLink: input.requireTaskLink,
							prTitleTemplate: input.prTitleTemplate ?? null,
							requireTaskComment: input.requireTaskComment,
							...(encryptedApiToken ? { encryptedApiToken } : {}),
							updatedByUserId: ctx.session.user.id,
						},
					})
					.returning();

				if (!row) {
					throw new TRPCError({
						code: "INTERNAL_SERVER_ERROR",
						message: "Failed to save OpenProject configuration",
					});
				}
				return {
					baseUrl: row.baseUrl,
					authType: row.authType,
					requireTaskLink: row.requireTaskLink,
					prTitleTemplate: row.prTitleTemplate,
					requireTaskComment: row.requireTaskComment,
					hasToken: Boolean(row.encryptedApiToken),
				};
			}),

		listProjects: personProcedure.query(async ({ ctx }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const { client } = await clientForOrganization(
				organizationId,
				deps.clientFactory,
			);
			return client.listProjects();
		}),

		recentTasks: personProcedure
			.input(z.object({ organizationId: z.string().min(1) }))
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				if (organizationId !== input.organizationId)
					throw new TRPCError({ code: "FORBIDDEN" });
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				const { items } = await client.listWorkPackages({
					pageSize: 20,
					newestFirst: true,
				});
				return {
					organizationId,
					items: items.map(({ id, key, subject }) => ({ id, key, subject })),
				};
			}),
		listTasks: personProcedure
			.input(
				z
					.object({
						projectId: z.number().int().positive().optional(),
						query: z.string().max(200).optional(),
						status: z.string().max(50).optional(),
						assignee: z.string().max(50).optional(),
						page: z.number().int().positive().optional(),
						cursor: z.number().int().positive().optional(),
						pageSize: z.number().int().positive().max(200).optional(),
					})
					.optional(),
			)
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				const { cursor, ...rest } = input ?? {};
				return client.listWorkPackages({
					...rest,
					page: cursor ?? rest.page,
				});
			}),

		getTask: personProcedure
			.input(z.object({ id: z.number().int().positive() }))
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.getWorkPackage(input.id);
			}),

		addComment: personProcedure
			.input(
				z.object({
					id: z.number().int().positive(),
					raw: z.string().trim().min(1).max(20_000),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.addWorkPackageComment(input.id, input.raw);
			}),

		listStatuses: personProcedure.query(async ({ ctx }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const { client } = await clientForOrganization(
				organizationId,
				deps.clientFactory,
			);
			return client.listStatuses();
		}),

		listPriorities: personProcedure.query(async ({ ctx }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const { client } = await clientForOrganization(
				organizationId,
				deps.clientFactory,
			);
			return client.listPriorities();
		}),

		listTypes: personProcedure.query(async ({ ctx }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const { client } = await clientForOrganization(
				organizationId,
				deps.clientFactory,
			);
			return client.listTypes();
		}),

		listUsers: personProcedure.query(async ({ ctx }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const { client } = await clientForOrganization(
				organizationId,
				deps.clientFactory,
			);
			return client.listUsers();
		}),

		listProjectVersions: personProcedure
			.input(z.object({ projectId: z.number().int().positive() }))
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.listProjectVersions(input.projectId);
			}),

		listProjectTypes: personProcedure
			.input(z.object({ projectId: z.number().int().positive() }))
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.listProjectTypes(input.projectId);
			}),

		listProjectMembers: personProcedure
			.input(z.object({ projectId: z.number().int().positive() }))
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.listProjectMembers(input.projectId);
			}),

		listActivities: personProcedure
			.input(
				z.object({
					id: z.number().int().positive(),
					page: z.number().int().positive().optional(),
					cursor: z.number().int().positive().optional(),
					pageSize: z.number().int().positive().max(200).optional(),
				}),
			)
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.listWorkPackageActivities(input.id, {
					page: input.cursor ?? input.page,
					pageSize: input.pageSize,
				});
			}),

		listAttachments: personProcedure
			.input(z.object({ id: z.number().int().positive() }))
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.listWorkPackageAttachments(input.id);
			}),

		getAttachmentContent: personProcedure
			.input(z.object({ id: z.number().int().positive() }))
			.query(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.getAttachmentContent(input.id);
			}),

		createTask: personProcedure
			.input(
				z.object({
					projectId: z.number().int().positive(),
					subject: z.string().trim().min(1).max(500),
					description: z.string().max(50_000).optional(),
					typeId: z.number().int().positive().optional(),
					statusId: z.number().int().positive().optional(),
					priorityId: z.number().int().positive().optional(),
					assigneeId: z.number().int().positive().nullable().optional(),
					responsibleId: z.number().int().positive().nullable().optional(),
					versionId: z.number().int().positive().nullable().optional(),
					parentId: z.number().int().positive().nullable().optional(),
					startDate: z.string().nullable().optional(),
					dueDate: z.string().nullable().optional(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				return client.createWorkPackage(input);
			}),

		updateTask: personProcedure
			.input(
				z.object({
					id: z.number().int().positive(),
					lockVersion: z.number().int().nonnegative(),
					subject: z.string().trim().min(1).max(500).optional(),
					description: z.string().max(50_000).optional(),
					statusId: z.number().int().positive().nullable().optional(),
					priorityId: z.number().int().positive().nullable().optional(),
					assigneeId: z.number().int().positive().nullable().optional(),
					responsibleId: z.number().int().positive().nullable().optional(),
					versionId: z.number().int().positive().nullable().optional(),
					typeId: z.number().int().positive().nullable().optional(),
					parentId: z.number().int().positive().nullable().optional(),
					startDate: z.string().nullable().optional(),
					dueDate: z.string().nullable().optional(),
					percentageDone: z.number().int().min(0).max(100).optional(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				const { id, ...patch } = input;
				return client.updateWorkPackage(id, patch);
			}),

		bulkUpdateTasks: personProcedure
			.input(
				z.object({
					ids: z.array(z.number().int().positive()).min(1).max(100),
					patch: z.object({
						statusId: z.number().int().positive().nullable().optional(),
						priorityId: z.number().int().positive().nullable().optional(),
						assigneeId: z.number().int().positive().nullable().optional(),
						responsibleId: z.number().int().positive().nullable().optional(),
						versionId: z.number().int().positive().nullable().optional(),
						dueDate: z.string().nullable().optional(),
					}),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const { client } = await clientForOrganization(
					organizationId,
					deps.clientFactory,
				);
				const succeeded: number[] = [];
				const failed: Array<{ id: number; message: string }> = [];
				let cursor = 0;

				const worker = async () => {
					while (cursor < input.ids.length) {
						const id = input.ids[cursor++];
						if (id === undefined) return;
						try {
							const current = await client.getWorkPackage(id);
							await client.updateWorkPackage(
								id,
								{
									lockVersion: current.lockVersion ?? 0,
									...input.patch,
								},
								current,
							);
							succeeded.push(id);
						} catch (error) {
							failed.push({
								id,
								message:
									error instanceof Error
										? error.message
										: "Failed to update OpenProject task",
							});
						}
					}
				};

				await Promise.all(
					Array.from({ length: Math.min(5, input.ids.length) }, () => worker()),
				);
				succeeded.sort((a, b) => a - b);
				failed.sort((a, b) => a.id - b.id);
				return { succeeded, failed };
			}),

		getPrPolicy: personProcedure.query(async ({ ctx }) => {
			const organizationId = await requireActiveOrgMembership(ctx);
			const row = await db.query.organizationOpenProjectConfigs.findFirst({
				where: eq(
					organizationOpenProjectConfigs.organizationId,
					organizationId,
				),
			});
			return {
				requireTaskLink: row?.requireTaskLink ?? false,
				prTitleTemplate: row?.prTitleTemplate ?? null,
				requireTaskComment: row?.requireTaskComment ?? false,
				baseUrl: row?.baseUrl ?? null,
				hasToken: Boolean(row?.encryptedApiToken),
			};
		}),

		validatePr: personProcedure
			.input(
				z.object({
					title: z.string().min(1),
					branch: z.string().optional(),
					body: z.string().optional(),
					openProjectComment: z.string().optional(),
				}),
			)
			.mutation(async ({ ctx, input }) => {
				const organizationId = await requireActiveOrgMembership(ctx);
				const row = await db.query.organizationOpenProjectConfigs.findFirst({
					where: eq(
						organizationOpenProjectConfigs.organizationId,
						organizationId,
					),
				});
				const policy = row
					? {
							requireTaskLink: row.requireTaskLink,
							prTitleTemplate: row.prTitleTemplate,
							requireTaskComment: row.requireTaskComment,
						}
					: EMPTY_POLICY;
				const result = evaluateOpenProjectPrPolicy(policy, input);
				if (!result.ok) {
					if (result.violation === "missing_task") {
						throw userError({
							code: "PRECONDITION_FAILED",
							message:
								"Link an OpenProject task (OP-<id> or #<id>) in the PR title or branch name",
							i18nKey: "serverError.openProject.prPolicy.missing_task",
						});
					}
					if (result.violation === "template_mismatch") {
						throw userError({
							code: "PRECONDITION_FAILED",
							message: `PR title must follow the organization template: ${policy.prTitleTemplate}`,
							i18nKey: "serverError.openProject.prPolicy.template_mismatch",
							params: { template: policy.prTitleTemplate ?? "" },
						});
					}
					throw userError({
						code: "PRECONDITION_FAILED",
						message:
							"An OpenProject comment is required by your organization policy",
						i18nKey: "serverError.openProject.prPolicy.missing_comment",
					});
				}
				return { ok: true, taskId: result.taskId };
			}),

		draftComment: personProcedure
			.input(
				z.object({
					taskId: z.number().int().positive(),
					prTitle: z.string().min(1).max(500),
					prUrl: z.string().max(2048).optional(),
					branch: z.string().max(300).optional(),
					baseBranch: z.string().max(300).optional(),
					files: z.array(z.string().max(500)).max(200).optional(),
					commits: z.array(z.string().max(500)).max(50).optional(),
				}),
			)
			.query(async ({ ctx, input }) => {
				await requireActiveOrgMembership(ctx);
				return draftOpenProjectComment(input);
			}),
	});
}

export const openProjectRouter = createOpenProjectRouter();
export type OpenProjectRouterRecord = TRPCRouterRecord;
