import { connectorNameFromRedirect } from "@/app/utils/connectorNameFromRedirect";
import { env } from "@/env";
import { SignInForm } from "./components/SignInForm";

export default async function SignInPage({
	searchParams,
}: {
	searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
	const params = await searchParams;
	const param = (name: string) => {
		const value = params[name];
		return typeof value === "string" ? value : null;
	};
	const redirect = param("redirect");

	return (
		<SignInForm
			redirect={redirect}
			callbackErrorParam={param("error")}
			connectorName={connectorNameFromRedirect({
				redirect,
				apiUrl: env.NEXT_PUBLIC_API_URL,
			})}
			sessionExpired={param("reason") === "session_expired"}
			ssoIssuer={
				(
					process.env.NEXT_PUBLIC_CLOSO_SSO_ISSUER ||
					process.env.CLOSO_SSO_ISSUER
				)?.trim() || null
			}
			hasGithub={Boolean(process.env.GH_CLIENT_ID?.trim())}
			hasGoogle={Boolean(process.env.GOOGLE_CLIENT_ID?.trim())}
		/>
	);
}
