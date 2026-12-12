export function customPageHost(
	pageUrl: string,
	defaultWebUrl: string | undefined,
): string | null {
	try {
		const url = new URL(pageUrl);
		const defaultHost = defaultWebUrl
			? new URL(defaultWebUrl).host.toLowerCase()
			: null;
		if (url.host.toLowerCase() === defaultHost) return null;
		return url.host;
	} catch {
		return null;
	}
}
