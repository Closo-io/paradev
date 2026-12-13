export type CompanyTaskTracker = "superset" | "linear" | "openproject";

export interface DefaultCompanySeed {
	slug: string;
	name: string;
	legacyNames?: readonly string[];
	taskTracker: CompanyTaskTracker;
	grayTheme: boolean;
}

export const DEFAULT_COMPANY_SEEDS: readonly DefaultCompanySeed[] = [
	{
		slug: "closo",
		name: "Closo",
		taskTracker: "openproject",
		grayTheme: false,
	},
	{
		slug: "allpaypayz",
		name: "Appz",
		legacyNames: ["allpaypayz"],
		taskTracker: "openproject",
		grayTheme: false,
	},
	{
		slug: "ai-integra",
		name: "Integra",
		legacyNames: ["AI Integra"],
		taskTracker: "superset",
		grayTheme: false,
	},
	{
		slug: "personal",
		name: "Personal",
		taskTracker: "superset",
		grayTheme: true,
	},
];

const PERSONAL_GRAY_CSS =
	":root { --primary: #6b7280; --ring: #9ca3af; --sidebar-primary: #6b7280; --accent: #f3f4f6; } .dark { --primary: #9ca3af; --ring: #6b7280; --sidebar-primary: #9ca3af; --accent: #27272a; }";

export function grayThemeCss(): string {
	return PERSONAL_GRAY_CSS;
}
