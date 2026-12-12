import { z } from "zod";
import type { TerminalColors, Theme, UIColors } from "../themes/types";
import { normalizeArtifactDomain } from "./artifact-domain";

const colorToken = z.string().trim().min(1).max(200);

export const uiColorsSchema = z.object({
	background: colorToken,
	foreground: colorToken,
	card: colorToken,
	cardForeground: colorToken,
	popover: colorToken,
	popoverForeground: colorToken,
	primary: colorToken,
	primaryForeground: colorToken,
	secondary: colorToken,
	secondaryForeground: colorToken,
	muted: colorToken,
	mutedForeground: colorToken,
	accent: colorToken,
	accentForeground: colorToken,
	tertiary: colorToken,
	tertiaryActive: colorToken,
	destructive: colorToken,
	destructiveForeground: colorToken,
	warning: colorToken.optional(),
	warningForeground: colorToken.optional(),
	success: colorToken.optional(),
	border: colorToken,
	input: colorToken,
	ring: colorToken,
	sidebar: colorToken,
	sidebarForeground: colorToken,
	sidebarPrimary: colorToken,
	sidebarPrimaryForeground: colorToken,
	sidebarAccent: colorToken,
	sidebarAccentForeground: colorToken,
	sidebarBorder: colorToken,
	sidebarRing: colorToken,
	chart1: colorToken,
	chart2: colorToken,
	chart3: colorToken,
	chart4: colorToken,
	chart5: colorToken,
	highlightMatch: colorToken,
	highlightActive: colorToken,
	highlight: colorToken.optional(),
	highlightForeground: colorToken.optional(),
}) satisfies z.ZodType<UIColors>;

export const terminalColorsSchema = z.object({
	background: colorToken,
	foreground: colorToken,
	cursor: colorToken,
	cursorAccent: colorToken.optional(),
	selectionBackground: colorToken.optional(),
	selectionForeground: colorToken.optional(),
	black: colorToken,
	red: colorToken,
	green: colorToken,
	yellow: colorToken,
	blue: colorToken,
	magenta: colorToken,
	cyan: colorToken,
	white: colorToken,
	brightBlack: colorToken,
	brightRed: colorToken,
	brightGreen: colorToken,
	brightYellow: colorToken,
	brightBlue: colorToken,
	brightMagenta: colorToken,
	brightCyan: colorToken,
	brightWhite: colorToken,
}) satisfies z.ZodType<TerminalColors>;

export const organizationThemeSchema = z.object({
	id: z.string().trim().min(1).max(100),
	name: z.string().trim().min(1).max(100),
	author: z.string().max(100).optional(),
	version: z.string().max(40).optional(),
	description: z.string().max(500).optional(),
	type: z.enum(["dark", "light"]),
	ui: uiColorsSchema,
	terminal: terminalColorsSchema.optional(),
	editor: z
		.object({
			colors: z.record(z.string(), colorToken).optional(),
			syntax: z.record(z.string(), colorToken).optional(),
		})
		.optional(),
	css: z.string().max(50_000).optional(),
	isBuiltIn: z.boolean().optional(),
	isCustom: z.boolean().optional(),
}) satisfies z.ZodType<Theme>;

export const organizationProfileThemesSchema = z.object({
	light: organizationThemeSchema.optional(),
	dark: organizationThemeSchema.optional(),
});

const slugId = z
	.string()
	.trim()
	.regex(/^[a-z0-9][a-z0-9-]*$/)
	.max(80);

export const organizationProfileTabSchema = z
	.object({
		id: slugId,
		title: z.string().trim().min(1).max(60),
		icon: z.string().trim().min(1).max(50).optional(),
		kind: z.enum(["placeholder", "url"]),
		url: z.string().url().max(2048).optional(),
		placeholderTitle: z.string().max(120).optional(),
		placeholderDescription: z.string().max(500).optional(),
	})
	.refine((tab) => tab.kind !== "url" || Boolean(tab.url), {
		message: 'A tab of kind "url" requires a url',
	});

export const featuredPluginSchema = z.object({
	name: slugId,
	recommendedScope: z.enum(["global", "project"]),
});

export const automationTemplateTargetSchema = z.object({
	agent: z.string().trim().min(1).max(100).optional(),
	projectId: z.string().trim().min(1).max(100).optional(),
});

export const automationTemplateSchema = z.object({
	id: slugId,
	name: z.string().trim().min(1).max(120),
	description: z.string().max(500),
	prompt: z.string().trim().min(1).max(20_000),
	schedule: z.string().trim().min(1).max(200).optional(),
	target: automationTemplateTargetSchema.optional(),
});

export const artifactDomainSchema = z
	.string()
	.transform((value, ctx) => {
		const normalized = normalizeArtifactDomain(value);
		if (normalized === null) {
			ctx.addIssue({
				code: "custom",
				message: "Enter a valid domain name, such as artifacts.example.com",
			});
			return z.NEVER;
		}
		return normalized;
	})
	.nullable()
	.optional();

export const organizationProfileDataSchema = z.object({
	artifactDomain: artifactDomainSchema,
	themes: organizationProfileThemesSchema,
	tabs: z.array(organizationProfileTabSchema).max(20),
	featuredPlugins: z.array(featuredPluginSchema).max(50),
	automationTemplates: z.array(automationTemplateSchema).max(50),
});

export const organizationProfileUpdateSchema = z.object({
	artifactDomain: artifactDomainSchema,
	themes: organizationProfileThemesSchema.optional(),
	tabs: z.array(organizationProfileTabSchema).max(20).optional(),
	featuredPlugins: z.array(featuredPluginSchema).max(50).optional(),
	automationTemplates: z.array(automationTemplateSchema).max(50).optional(),
});

export type OrganizationTheme = z.infer<typeof organizationThemeSchema>;
export type OrganizationProfileThemes = z.infer<
	typeof organizationProfileThemesSchema
>;
export type OrganizationProfileTab = z.infer<
	typeof organizationProfileTabSchema
>;
export type FeaturedPlugin = z.infer<typeof featuredPluginSchema>;
export type AutomationTemplateTarget = z.infer<
	typeof automationTemplateTargetSchema
>;
export type OrganizationAutomationTemplate = z.infer<
	typeof automationTemplateSchema
>;
export type OrganizationProfileData = z.infer<
	typeof organizationProfileDataSchema
>;
export type OrganizationProfileUpdate = z.infer<
	typeof organizationProfileUpdateSchema
>;

export const EMPTY_ORGANIZATION_PROFILE: OrganizationProfileData = {
	themes: {},
	tabs: [],
	featuredPlugins: [],
	automationTemplates: [],
};

export function resolveOrganizationProfile(
	input: Partial<OrganizationProfileData> | null | undefined,
): OrganizationProfileData {
	return organizationProfileDataSchema.parse({
		themes: input?.themes ?? {},
		tabs: input?.tabs ?? [],
		featuredPlugins: input?.featuredPlugins ?? [],
		automationTemplates: input?.automationTemplates ?? [],
	});
}
