import { Readable } from "node:stream";
import {
	GetObjectCommand,
	type GetObjectCommandOutput,
	type S3Client,
} from "@aws-sdk/client-s3";

type R2Range = { offset: number; length?: number } | { suffix: number };

type S3Body = {
	transformToWebStream?: () => ReadableStream<Uint8Array>;
	transformToByteArray?: () => Promise<Uint8Array>;
} & Readable;

function toWebStream(body: S3Body): ReadableStream<Uint8Array> {
	if (typeof body.transformToWebStream === "function") {
		return body.transformToWebStream();
	}
	if (body instanceof ReadableStream) return body;
	if (body instanceof Uint8Array)
		return new Response(body).body as unknown as ReadableStream<Uint8Array>;
	return Readable.toWeb(body) as unknown as ReadableStream<Uint8Array>;
}

function statusOf(error: unknown): number | undefined {
	return (
		(error as { $metadata?: { httpStatusCode?: number } })?.$metadata
			?.httpStatusCode ?? (error as { statusCode?: number })?.statusCode
	);
}

function isMissingKey(error: unknown): boolean {
	const name = (error as { name?: string })?.name;
	return (
		statusOf(error) === 404 ||
		name === "NoSuchKey" ||
		name === "NotFound" ||
		name === "NoSuchBucket"
	);
}

function parseContentRangeTotal(
	header: string | undefined,
): number | undefined {
	const match = header?.match(/^bytes\s+(\d+)-(\d+)\/(\d+|\*)$/);
	if (!match || match[3] === "*") return undefined;
	return Number(match[3]);
}

export function createS3R2Bucket(
	client: Pick<S3Client, "send">,
	bucket: string,
): R2Bucket {
	return {
		async get(key: string, options?: { range?: R2Range }) {
			const range = options?.range;
			let rangeHeader: string | undefined;
			if (range && "offset" in range && range.offset !== undefined) {
				const end =
					range.length !== undefined
						? `-${range.offset + Math.max(range.length, 1) - 1}`
						: "-";
				rangeHeader = `bytes=${range.offset}${end}`;
			} else if (range && "suffix" in range) {
				rangeHeader = `bytes=-${Math.max(range.suffix, 1)}`;
			}

			let output: GetObjectCommandOutput;
			try {
				output = await client.send(
					new GetObjectCommand({
						Bucket: bucket,
						Key: key,
						...(rangeHeader ? { Range: rangeHeader } : {}),
					}),
				);
			} catch (error) {
				if (isMissingKey(error)) return null;
				throw error;
			}

			const body = output.Body as S3Body;
			if (!body) return null;
			const status = statusOf(output) ?? 200;
			const totalFromRange = parseContentRangeTotal(output.ContentRange);
			if (range && status !== 206 && totalFromRange === undefined) {
				throw new Error(`Range not satisfiable for ${key}`);
			}
			const bytes =
				typeof body.transformToByteArray === "function"
					? await body.transformToByteArray()
					: new Uint8Array(await new Response(toWebStream(body)).arrayBuffer());
			const fullSize =
				totalFromRange ??
				(status === 206
					? (output.ContentLength ?? 0) +
						(range && "offset" in range ? (range.offset ?? 0) : 0)
					: (output.ContentLength ?? bytes.byteLength));
			const objectRange = status === 206 && range ? range : undefined;

			return {
				key,
				size: fullSize,
				etag: (output.ETag ?? "").replace(/^"|"$/g, ""),
				httpEtag: output.ETag ?? "",
				uploaded: output.LastModified ?? new Date(0),
				body: new Response(bytes).body as ReadableStream<Uint8Array>,
				...(objectRange ? { range: objectRange } : {}),
				httpMetadata: { contentType: output.ContentType },
				customMetadata: output.Metadata,
				text: async () => new TextDecoder().decode(bytes),
				arrayBuffer: async () =>
					bytes.buffer.slice(
						bytes.byteOffset,
						bytes.byteOffset + bytes.byteLength,
					) as ArrayBuffer,
				json: async <T = unknown>() =>
					JSON.parse(new TextDecoder().decode(bytes)) as T,
				blob: async () =>
					new Blob([bytes], {
						type: output.ContentType ?? "application/octet-stream",
					}),
				writeHttpMetadata: (headers: Headers) => {
					if (output.ContentType)
						headers.set("Content-Type", output.ContentType);
				},
			} as unknown as R2ObjectBody;
		},
	} as unknown as R2Bucket;
}

interface CachedEntry {
	bytes: ArrayBuffer;
	status: number;
	headers: Record<string, string>;
	expiresAt: number;
}

export function createMemoryCache(
	maxEntries = 200,
	now: () => number = () => Date.now(),
): Pick<Cache, "match" | "put" | "delete"> {
	const entries = new Map<string, CachedEntry>();
	return {
		async match(request) {
			const key =
				typeof request === "string"
					? request
					: request instanceof URL
						? request.href
						: request.url;
			const entry = entries.get(key);
			if (!entry) return undefined;
			if (entry.expiresAt <= now()) {
				entries.delete(key);
				return undefined;
			}
			entries.delete(key);
			entries.set(key, entry);
			return new Response(entry.bytes.slice(0), {
				status: entry.status,
				headers: entry.headers,
			});
		},
		async put(request, response) {
			const key =
				typeof request === "string"
					? request
					: request instanceof URL
						? request.href
						: request.url;
			const cacheControl = response.headers.get("cache-control") ?? "";
			const maxAge = Number(
				cacheControl.match(/(?:^|,)\s*(?:s-maxage|max-age)=(\d+)/)?.[1] ?? 300,
			);
			const bytes = await response.clone().arrayBuffer();
			const headers: Record<string, string> = {};
			response.headers.forEach((value, name) => {
				headers[name] = value;
			});
			entries.delete(key);
			entries.set(key, {
				bytes,
				status: response.status,
				headers,
				expiresAt: now() + Math.max(1, maxAge) * 1000,
			});
			while (entries.size > Math.max(1, maxEntries)) {
				const oldest = entries.keys().next().value;
				if (oldest === undefined) break;
				entries.delete(oldest);
			}
		},
		async delete(request) {
			const key =
				typeof request === "string"
					? request
					: request instanceof URL
						? request.href
						: request.url;
			return entries.delete(key);
		},
	};
}
