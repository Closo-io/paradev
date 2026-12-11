import { z } from "zod";

export const OPEN_PROJECT_AUTH_TYPES = ["api_key", "oidc"] as const;
export type OpenProjectAuthType = (typeof OPEN_PROJECT_AUTH_TYPES)[number];

export const openProjectBaseUrlSchema = z
	.string()
	.trim()
	.url()
	.refine(
		(value) => {
			const url = new URL(value);
			return (
				url.protocol === "https:" ||
				(url.protocol === "http:" &&
					["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
			);
		},
		{
			message:
				"OpenProject URL must use https (or loopback http for local dev)",
		},
	)
	.transform((value) => value.replace(/\/+$/, ""));

export function validatePrTitleTemplate(template: string): boolean {
	return /\{task\}|\{id\}/.test(template);
}

export const organizationOpenProjectConfigSchema = z
	.object({
		baseUrl: openProjectBaseUrlSchema,
		authType: z.enum(OPEN_PROJECT_AUTH_TYPES),
		requireTaskLink: z.boolean(),
		prTitleTemplate: z.string().trim().max(200).nullable(),
		requireTaskComment: z.boolean(),
	})
	.refine(
		(config) =>
			!config.requireTaskLink ||
			(config.prTitleTemplate !== null &&
				validatePrTitleTemplate(config.prTitleTemplate)),
		{
			message:
				"prTitleTemplate is required when requireTaskLink is enabled and must include {task} or {id}",
			path: ["prTitleTemplate"],
		},
	);

export const organizationOpenProjectConfigUpdateSchema = z
	.object({
		baseUrl: openProjectBaseUrlSchema,
		authType: z.enum(OPEN_PROJECT_AUTH_TYPES),
		apiToken: z.string().trim().max(4096).optional(),
		requireTaskLink: z.boolean().default(false),
		prTitleTemplate: z.string().trim().max(200).nullable().optional(),
		requireTaskComment: z.boolean().default(false),
	})
	.refine(
		(config) =>
			!config.requireTaskLink ||
			(config.prTitleTemplate != null &&
				validatePrTitleTemplate(config.prTitleTemplate)),
		{
			message:
				"prTitleTemplate is required when requireTaskLink is enabled and must include {task} or {id}",
			path: ["prTitleTemplate"],
		},
	);

export type OrganizationOpenProjectConfig = z.infer<
	typeof organizationOpenProjectConfigSchema
>;
export type OrganizationOpenProjectConfigUpdate = z.infer<
	typeof organizationOpenProjectConfigUpdateSchema
>;
