import { DESKTOP_DOWNLOAD_LINKS } from "@superset/shared/app-identity";

// macOS user agents may report Intel on Apple Silicon. Let the user choose.
export const macInstallers = [
	{ chip: "Apple Silicon", href: DESKTOP_DOWNLOAD_LINKS.macArm64 },
	{ chip: "Intel", href: DESKTOP_DOWNLOAD_LINKS.macX64 },
] as const;
