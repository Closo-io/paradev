import { S3Client } from "@aws-sdk/client-s3";
import app from "./app";
import type { UsercontentEnv } from "./env";
import { createMemoryCache, createS3R2Bucket } from "./node-adapters";

const required = (name: string): string => {
	const value = process.env[name]?.trim();
	if (!value) throw new Error(`${name} is required`);
	return value;
};

const s3 = new S3Client({
	region: process.env.S3_REGION?.trim() || "auto",
	...(process.env.S3_ENDPOINT?.trim()
		? { endpoint: process.env.S3_ENDPOINT.trim() }
		: {}),
	forcePathStyle: process.env.S3_FORCE_PATH_STYLE !== "false",
	credentials: {
		accessKeyId: required("S3_ACCESS_KEY_ID"),
		secretAccessKey: required("S3_SECRET_ACCESS_KEY"),
	},
});

const env: UsercontentEnv = {
	USERCONTENT_URL: required("USERCONTENT_URL"),
	MEDIA_URL: required("MEDIA_URL"),
	APP_URL: required("APP_URL"),
	FRAME_ANCESTORS: required("FRAME_ANCESTORS"),
	REALTIME_URL: required("REALTIME_URL"),
	USERCONTENT_TOKEN_SECRET: required("USERCONTENT_TOKEN_SECRET"),
	...(process.env.USERCONTENT_TOKEN_SECRET_PREVIOUS?.trim()
		? {
				USERCONTENT_TOKEN_SECRET_PREVIOUS:
					process.env.USERCONTENT_TOKEN_SECRET_PREVIOUS.trim(),
			}
		: {}),
	PRIVATE: createS3R2Bucket(
		s3,
		process.env.S3_PRIVATE_BUCKET?.trim() || "paradev-private",
	),
};

const memoryCache = createMemoryCache(200);
(globalThis as { caches?: { default: typeof memoryCache } }).caches = {
	default: memoryCache,
};

const executionCtx = {
	waitUntil: (promise: Promise<unknown>) => {
		void promise.catch(() => {});
	},
	passThroughOnException: () => {},
};

const port = Number(process.env.PORT ?? 8787);

Bun.serve({
	port,
	hostname: "0.0.0.0",
	async fetch(request) {
		return app.fetch(request, env, executionCtx as unknown as ExecutionContext);
	},
});

console.log(`[usercontent] listening on 0.0.0.0:${port}`);
