import { COMPANY_SSO_PROVIDER_ID } from "@superset/shared/constants";
import { normalizeSsoIssuer } from "@superset/shared/sso-issuer";

export function buildDesktopConnectUrl(input: {
	apiUrl: string;
	protocol: string;
	provider: string;
	issuer?: string;
	state: string;
	isLinux: boolean;
	localCallbackUrl?: string;
}): string {
	const ssoIssuer = input.issuer ? normalizeSsoIssuer(input.issuer) : null;
	if (input.issuer && !ssoIssuer) {
		throw new Error("Invalid SSO issuer URL");
	}

	const url = new URL(`${input.apiUrl}/api/auth/desktop/connect`);
	url.searchParams.set("provider", input.provider);
	if (input.provider === COMPANY_SSO_PROVIDER_ID && ssoIssuer) {
		url.searchParams.set("issuer", ssoIssuer);
	}
	url.searchParams.set("state", input.state);
	url.searchParams.set("protocol", input.protocol);
	if (input.isLinux && input.localCallbackUrl) {
		url.searchParams.set("local_callback", input.localCallbackUrl);
	}
	return url.toString();
}
