/**
 * Kimi Code subscription quota, using the desktop/CLI's read-only OAuth login.
 *
 * Read-only: a lapsed access token is reported, never refreshed. Kimi renews
 * it from the refresh token on its next run.
 */
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { UsageAccount, UsageQuotaWindow } from "./types";

const USAGES_TIMEOUT_MS = 10_000;
const ME_TIMEOUT_MS = 5_000;

export const KIMI_STALE_TOKEN_DETAIL = "Refreshes when Kimi next runs.";
export const KIMI_EXPIRED_TOKEN_DETAIL =
	"Kimi sign-in expired — run `/login` in Kimi Code.";

export interface KimiCredential {
	access_token?: string;
	refresh_token?: string;
	expires_at?: number | string;
	token_type?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return value && typeof value === "object" && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

function pick(source: Record<string, unknown>, ...keys: string[]): unknown {
	for (const key of keys) {
		if (source[key] !== undefined && source[key] !== null) return source[key];
	}
	return undefined;
}

function nonEmptyString(value: unknown): string | null {
	return typeof value === "string" && value.trim() ? value.trim() : null;
}

function finiteNumber(value: unknown): number | null {
	const numeric =
		typeof value === "number"
			? value
			: typeof value === "string" && value.trim()
				? Number(value)
				: Number.NaN;
	return Number.isFinite(numeric) ? numeric : null;
}

export function kimiCodeHome(): string {
	return process.env.KIMI_CODE_HOME?.trim() || join(homedir(), ".kimi-code");
}

export async function kimiCodeBaseUrl(home = kimiCodeHome()): Promise<string> {
	const fromEnv = process.env.KIMI_CODE_BASE_URL?.trim();
	if (fromEnv) return fromEnv.replace(/\/+$/, "");
	let region = "";
	try {
		region = (await readFile(join(home, "region"), "utf8")).trim();
	} catch {
		// No region file: fall back to the default endpoint below.
	}
	return region === "global"
		? "https://api.kimi.ai/coding/v1"
		: "https://api.kimi.com/coding/v1";
}

export function classifyKimiToken(
	credential: Pick<KimiCredential, "expires_at" | "refresh_token">,
	now = Date.now(),
): "live" | "token_stale" | "token_expired" {
	const raw = credential.expires_at;
	const numeric = finiteNumber(raw);
	const expiresAtMs =
		numeric !== null
			? numeric < 1e12
				? numeric * 1000
				: numeric
			: typeof raw === "string"
				? Date.parse(raw)
				: Number.POSITIVE_INFINITY;
	if (!Number.isFinite(expiresAtMs) || expiresAtMs > now) return "live";
	return nonEmptyString(credential.refresh_token)
		? "token_stale"
		: "token_expired";
}

function parseResetAt(value: unknown): Date | null {
	if (typeof value === "string") {
		const trimmed = value.trim();
		if (!trimmed) return null;
		const numeric = Number(trimmed);
		if (Number.isFinite(numeric) && numeric > 0) {
			return new Date(numeric < 1e12 ? numeric * 1000 : numeric);
		}
		const parsed = Date.parse(trimmed);
		return Number.isFinite(parsed) ? new Date(parsed) : null;
	}
	if (typeof value === "number" && Number.isFinite(value) && value > 0) {
		return new Date(value < 1e12 ? value * 1000 : value);
	}
	return null;
}

export function parseKimiUsages(payload: unknown): {
	windows: UsageQuotaWindow[];
	extraUsage: UsageAccount["extraUsage"];
} {
	const root = asRecord(payload);
	const usages = asRecord(root?.usages);
	const windows: UsageQuotaWindow[] = [];
	if (usages) {
		const specs: Array<{
			keys: string[];
			id: string;
			label: string;
		}> = [
			{ keys: ["limit_5h", "limit5h"], id: "five_hour", label: "Session (5h)" },
			{ keys: ["limit_7d", "limit7d"], id: "seven_day", label: "Weekly" },
			{
				keys: ["limit_month_total", "monthTotal"],
				id: "monthly",
				label: "Monthly",
			},
			{
				keys: ["limit_month_code", "monthCode"],
				id: "monthly",
				label: "Monthly",
			},
		];
		for (const spec of specs) {
			if (windows.some((window) => window.id === spec.id)) continue;
			const entry = asRecord(pick(usages, ...spec.keys));
			if (!entry) continue;
			const rawRatio = finiteNumber(pick(entry, "used_ratio", "usedRatio"));
			if (rawRatio === null) continue;
			const usedPercent = Math.max(
				0,
				Math.min(100, rawRatio <= 1 ? rawRatio * 100 : rawRatio),
			);
			windows.push({
				id: spec.id,
				label: spec.label,
				usedPercent,
				resetsAt: parseResetAt(pick(entry, "reset_time", "resetAt")),
			});
		}
	}

	const extra = asRecord(pick(root ?? {}, "extraUsage", "extra_usage"));
	const enabled = Boolean(
		pick(
			extra ?? {},
			"monthlyChargeLimitEnabled",
			"monthly_charge_limit_enabled",
		),
	);
	const used = finiteNumber(
		pick(extra ?? {}, "monthlyUsedCents", "monthly_used_cents"),
	);
	const limit = finiteNumber(
		pick(extra ?? {}, "monthlyChargeLimitCents", "monthly_charge_limit_cents"),
	);
	return {
		windows,
		extraUsage: extra
			? {
					usedCents: Math.max(0, used ?? 0),
					limitCents: enabled ? Math.max(0, limit ?? 0) : 0,
				}
			: null,
	};
}

export function parseKimiProfile(payload: unknown): {
	email: string | null;
	label: string | null;
	plan: string | null;
} {
	const root = asRecord(payload) ?? {};
	const user = asRecord(root.user) ?? {};
	return {
		email: nonEmptyString(root.email) ?? nonEmptyString(user.email),
		label:
			nonEmptyString(root.nickname) ??
			nonEmptyString(root.name) ??
			nonEmptyString(user.nickname) ??
			nonEmptyString(user.name),
		plan:
			nonEmptyString(root.user_level_name) ??
			nonEmptyString(root.plan) ??
			nonEmptyString(asRecord(root.membership)?.tier) ??
			nonEmptyString(asRecord(user.membership)?.tier),
	};
}

async function readCredential(
	home: string,
): Promise<{ path: string; credential: KimiCredential } | null> {
	const dir = join(home, "credentials");
	let names: string[];
	try {
		names = (await readdir(dir))
			.filter(
				(name) => name.startsWith("kimi-code-env-") && name.endsWith(".json"),
			)
			.sort();
	} catch {
		return null;
	}
	const candidates = await Promise.all(
		names.map(async (name) => {
			const path = join(dir, name);
			try {
				const modified = (await stat(path)).mtimeMs;
				const parsed = asRecord(JSON.parse(await readFile(path, "utf8")));
				return parsed
					? { path, credential: parsed as KimiCredential, modified }
					: null;
			} catch {
				return null;
			}
		}),
	);
	return (
		candidates
			.filter(
				(candidate): candidate is NonNullable<typeof candidate> =>
					candidate !== null,
			)
			.sort(
				(a, b) => b.modified - a.modified || a.path.localeCompare(b.path),
			)[0] ?? null
	);
}

async function fetchJson(
	fetchImpl: typeof fetch,
	url: string,
	accessToken: string,
	timeoutMs: number,
): Promise<{ status: number; body: unknown }> {
	const response = await fetchImpl(url, {
		headers: {
			Authorization: `Bearer ${accessToken}`,
			Accept: "application/json",
			"User-Agent": "KimiCLI/1.0",
		},
		signal: AbortSignal.timeout(timeoutMs),
	});
	const body = response.ok ? ((await response.json()) as unknown) : null;
	return { status: response.status, body };
}

export async function fetchKimiAccounts(
	options: { home?: string; fetchImpl?: typeof fetch; now?: number } = {},
): Promise<UsageAccount[]> {
	const home = options.home ?? kimiCodeHome();
	const fetchImpl = options.fetchImpl ?? fetch;
	const found = await readCredential(home);
	if (!found) return [];
	const { path: accountKey, credential } = found;
	const accessToken = nonEmptyString(credential.access_token);
	const base: Omit<UsageAccount, "status" | "statusDetail" | "windows"> = {
		agent: "kimi",
		credentialKind: "subscription",
		accountKey,
		sourceLabel: "~/.kimi-code",
		label: null,
		email: null,
		plan: null,
		creditsBalance: null,
		extraUsage: null,
		selection: null,
		isDefault: false,
		fetchedAt: new Date(options.now ?? Date.now()),
	};

	if (!accessToken) {
		return [
			{
				...base,
				status: "signed_out",
				statusDetail: KIMI_EXPIRED_TOKEN_DETAIL,
				windows: [],
			},
		];
	}
	const lapsed = classifyKimiToken(credential, options.now ?? Date.now());
	if (lapsed !== "live") {
		return [
			{
				...base,
				status: lapsed,
				statusDetail:
					lapsed === "token_stale"
						? KIMI_STALE_TOKEN_DETAIL
						: KIMI_EXPIRED_TOKEN_DETAIL,
				windows: [],
			},
		];
	}

	try {
		const baseUrl = await kimiCodeBaseUrl(home);
		const usages = await fetchJson(
			fetchImpl,
			`${baseUrl}/usages`,
			accessToken,
			USAGES_TIMEOUT_MS,
		);
		if (usages.status === 401 || usages.status === 403) {
			return [
				{
					...base,
					status: "token_expired",
					statusDetail: KIMI_EXPIRED_TOKEN_DETAIL,
					windows: [],
				},
			];
		}
		if (usages.status < 200 || usages.status >= 300) {
			throw new Error(`Usage endpoint returned ${usages.status}.`);
		}
		const { windows, extraUsage } = parseKimiUsages(usages.body);

		let profile: ReturnType<typeof parseKimiProfile> = {
			email: null,
			label: null,
			plan: null,
		};
		try {
			const me = await fetchJson(
				fetchImpl,
				`${baseUrl}/me`,
				accessToken,
				ME_TIMEOUT_MS,
			);
			if (me.status >= 200 && me.status < 300)
				profile = parseKimiProfile(me.body);
		} catch {
			// Profile is best-effort: quota windows still render without it.
		}

		return [
			{
				...base,
				...profile,
				status: "ok",
				statusDetail: null,
				windows,
				extraUsage,
			},
		];
	} catch (error) {
		return [
			{
				...base,
				status: "unavailable",
				statusDetail:
					error instanceof Error ? error.message : "Failed to fetch usage.",
				windows: [],
			},
		];
	}
}
