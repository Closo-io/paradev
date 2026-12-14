import "../../scripts/test-preload.ts";

process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";
process.env.AUTUMN_SECRET_KEY ??= "am_sk_test_placeholder";
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
process.env.DATABASE_URL_UNPOOLED ??= process.env.DATABASE_URL;
process.env.RESEND_API_KEY ??= "re_placeholder";
process.env.KV_REST_API_URL ??= "https://example.upstash.io";
process.env.KV_REST_API_TOKEN ??= "test-token";
process.env.NEXT_PUBLIC_WEB_URL ??= "https://app.test";
process.env.NEXT_PUBLIC_MARKETING_URL ??= "https://marketing.test";
