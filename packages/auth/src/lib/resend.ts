import { Resend } from "resend";

import { env } from "../env";

export const resend: Resend | null = env.RESEND_API_KEY
	? new Resend(env.RESEND_API_KEY)
	: null;
