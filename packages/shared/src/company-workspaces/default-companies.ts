export type CompanyTaskTracker = "superset" | "linear" | "openproject";

export interface DefaultCompanySeed {
	slug: string;
	name: string;
	legacyNames?: readonly string[];
	taskTracker: CompanyTaskTracker;
	grayTheme: boolean;
	brandColor: string;
	brandIcon: string;
}

export const DEFAULT_COMPANY_SEEDS: readonly DefaultCompanySeed[] = [
	{
		slug: "closo",
		name: "Closo",
		taskTracker: "openproject",
		grayTheme: false,
		brandColor: "#5865f2",
		brandIcon: "building-office",
	},
	{
		slug: "allpaypayz",
		name: "Appz",
		legacyNames: ["allpaypayz"],
		taskTracker: "openproject",
		grayTheme: false,
		brandColor: "#ff3d00",
		brandIcon: "credit-card",
	},
	{
		slug: "ai-integra",
		name: "Integra",
		legacyNames: ["AI Integra"],
		taskTracker: "superset",
		grayTheme: false,
		brandColor: "#11877e",
		brandIcon: "users-three",
	},
	{
		slug: "personal",
		name: "Personal",
		taskTracker: "superset",
		grayTheme: true,
		brandColor: "#6b7280",
		brandIcon: "folder-simple",
	},
];

const PERSONAL_GRAY_CSS =
	":root { --primary: #6b7280; --ring: #9ca3af; --sidebar-primary: #6b7280; --accent: #f3f4f6; } .dark { --primary: #9ca3af; --ring: #6b7280; --sidebar-primary: #9ca3af; --accent: #27272a; }";

export function grayThemeCss(): string {
	return PERSONAL_GRAY_CSS;
}
