import {
	buildFallbackPrComment,
	buildPrDraftPrompt,
	type PrCommentContext,
} from "@superset/shared/open-project";
import { gatewayKey } from "../chats/turns/gateway-key";

export async function draftOpenProjectComment(
	context: PrCommentContext,
	options: {
		generate?: (prompt: string) => Promise<string | null>;
		timeoutMs?: number;
	} = {},
): Promise<{ text: string; source: "model" | "fallback" }> {
	const prompt = buildPrDraftPrompt(context);
	const generate = options.generate ?? generateWithGateway;
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		const generated = await Promise.race([
			generate(prompt),
			new Promise<null>((resolve) => {
				timer = setTimeout(() => resolve(null), options.timeoutMs ?? 8_000);
			}),
		]);
		const trimmed = generated?.trim();
		if (trimmed) return { text: trimmed.slice(0, 4000), source: "model" };
	} catch {
		// Fall back to the deterministic summary below.
	} finally {
		if (timer) clearTimeout(timer);
	}
	return { text: buildFallbackPrComment(context), source: "fallback" };
}

async function generateWithGateway(prompt: string): Promise<string | null> {
	const key = await gatewayKey();
	if (!key) return null;
	const response = await fetch(
		"https://ai-gateway.vercel.sh/v1/chat/completions",
		{
			method: "POST",
			headers: {
				Authorization: `Bearer ${key}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model: "openai/gpt-4o-mini",
				messages: [{ role: "user", content: prompt }],
				max_tokens: 300,
				temperature: 0.2,
			}),
			signal: AbortSignal.timeout(6_000),
		},
	);
	if (!response.ok) return null;
	const data = (await response.json()) as {
		choices?: Array<{ message?: { content?: string } }>;
	};
	return data.choices?.[0]?.message?.content ?? null;
}
