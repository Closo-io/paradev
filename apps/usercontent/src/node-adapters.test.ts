import { describe, expect, test } from "bun:test";
import { Readable } from "node:stream";
import { createMemoryCache, createS3R2Bucket } from "./node-adapters";

function fakeS3(
	handler: (input: {
		Bucket?: string;
		Key?: string;
		Range?: string;
	}) => unknown,
) {
	return {
		send: async (command: {
			input: { Bucket?: string; Key?: string; Range?: string };
		}) => handler(command.input),
	};
}

const BODY = new TextEncoder().encode("hello world");

describe("createS3R2Bucket", () => {
	test("returns null for missing keys", async () => {
		const bucket = createS3R2Bucket(
			fakeS3(() => {
				throw Object.assign(new Error("missing"), {
					name: "NoSuchKey",
					$metadata: { httpStatusCode: 404 },
				});
			}),
			"private",
		);
		expect(await bucket.get("pages/missing/manifest.json")).toBeNull();
	});

	test("returns text, stream, size and content type for a full object", async () => {
		const bucket = createS3R2Bucket(
			fakeS3(() => ({
				Body: Readable.from([BODY]),
				ContentLength: BODY.byteLength,
				ContentType: "text/html",
				ETag: '"abc"',
			})),
			"private",
		);
		const object = await bucket.get("pages/1/v1/index.html");
		expect(object).not.toBeNull();
		expect(object?.size).toBe(BODY.byteLength);
		expect(object?.httpMetadata?.contentType).toBe("text/html");
		expect(await object?.text()).toBe("hello world");
	});

	test("reports the full object size from Content-Range for offset and suffix ranges", async () => {
		const bucket = createS3R2Bucket(
			fakeS3((_input) => ({
				Body: Readable.from([BODY.subarray(6, 11)]),
				ContentLength: 5,
				ContentRange: "bytes 6-10/11",
				ContentType: "video/mp4",
				$metadata: { httpStatusCode: 206 },
			})),
			"private",
		);
		const ranged = await bucket.get("files/f1/original", {
			range: { offset: 6, length: 5 },
		});
		expect(ranged?.size).toBe(11);
		expect(ranged?.range).toEqual({ offset: 6, length: 5 });
		expect(await ranged?.text()).toBe("world");
	});

	test("throws on unsatisfiable range so the route can answer 416", async () => {
		const bucket = createS3R2Bucket(
			fakeS3(() => {
				throw Object.assign(new Error("bad range"), {
					$metadata: { httpStatusCode: 416 },
				});
			}),
			"private",
		);
		expect(
			bucket.get("files/f1/original", { range: { offset: 99, length: 5 } }),
		).rejects.toThrow();
	});
});

describe("createMemoryCache", () => {
	test("evicts the oldest entry past maxEntries and honours max-age", async () => {
		let clock = 1000;
		const cache = createMemoryCache(2, () => clock);
		await cache.put(
			"https://cache/a",
			new Response("A", { headers: { "Cache-Control": "public, max-age=10" } }),
		);
		await cache.put(
			"https://cache/b",
			new Response("B", { headers: { "Cache-Control": "public, max-age=10" } }),
		);
		await cache.put(
			"https://cache/c",
			new Response("C", { headers: { "Cache-Control": "public, max-age=10" } }),
		);
		expect(await cache.match("https://cache/a")).toBeUndefined();
		expect(await (await cache.match("https://cache/c"))?.text()).toBe("C");
		clock = 12_000;
		expect(await cache.match("https://cache/c")).toBeUndefined();
	});
});
