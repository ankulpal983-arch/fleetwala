import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import express from "express";
import {
  CONNECTOTP_ENDPOINT,
  dispatchViaConnectOtp,
  validateConnectOtpKeyForEnv,
} from "../lib/sms-provider";
import {
  defaultPostgresSmsSecurityStore,
  getDbPool,
  hashPhoneForLimit,
  type FinalizeSmsEventInput,
  type ReserveSmsSlotInput,
  type ReserveSmsSlotResult,
  type SmsSecurityStore,
} from "../lib/sms-security-store";
import {
  createSmsHookRouter,
  resolveAuthCapabilities,
  verifyStandardWebhookSignature,
} from "./sms-hook";
import healthRouter from "./health";

const DEV_HOOK_SECRET = "v1,whsec_bG9jYWxfZGV2X3Rlc3Rfc2VjcmV0X2Zvcl9mbGVldHdhbGE=";

function signWebhookPayload(opts: {
  rawBody: string;
  webhookId: string;
  timestampSec: number;
  secret: string;
}): Record<string, string> {
  const secretBytes = Buffer.from(
    opts.secret.replace(/^v1,/, "").replace(/^whsec_/, ""),
    "base64",
  );
  const signedContent = `${opts.webhookId}.${opts.timestampSec}.${opts.rawBody}`;
  const sig = crypto.createHmac("sha256", secretBytes).update(signedContent).digest("base64");
  return {
    "Content-Type": "application/json",
    "webhook-id": opts.webhookId,
    "webhook-timestamp": String(opts.timestampSec),
    "webhook-signature": `v1,${sig}`,
  };
}

class InMemoryTestSecurityStore implements SmsSecurityStore {
  seenIds = new Set<string>();
  finalized = new Map<string, FinalizeSmsEventInput>();
  phoneLimits = new Map<string, { lastSent: number; hourStart: number; hourCount: number; dayKey: string; dayCount: number }>();
  dailyBudget = new Map<string, number>();
  liveTestTotal = 0;
  preprodTotal = 0;

  async reserveSlot(input: ReserveSmsSlotInput): Promise<ReserveSmsSlotResult> {
    if (this.seenIds.has(input.webhookId)) {
      return {
        allowed: false,
        decision: "duplicate_webhook",
        httpStatus: 409,
        retryAfterSec: 0,
        reason: "Duplicate webhook request rejected",
        dailyCount: 0,
        liveTestTotal: this.liveTestTotal,
      };
    }
    this.seenIds.add(input.webhookId);

    const now = input.nowMs ?? Date.now();
    const dayKey = new Date(now).toISOString().slice(0, 10);
    const entry = this.phoneLimits.get(input.phone) ?? {
      lastSent: 0,
      hourStart: now,
      hourCount: 0,
      dayKey,
      dayCount: 0,
    };

    if (entry.lastSent > 0 && now - entry.lastSent < input.cooldownSeconds * 1000) {
      const retry = Math.ceil((input.cooldownSeconds * 1000 - (now - entry.lastSent)) / 1000);
      return {
        allowed: false,
        decision: "rate_limited_cooldown",
        httpStatus: 429,
        retryAfterSec: retry,
        reason: "Please wait before requesting another verification code",
        dailyCount: 0,
        liveTestTotal: this.liveTestTotal,
      };
    }

    if (now - entry.hourStart >= 3600_000) {
      entry.hourStart = now;
      entry.hourCount = 0;
    }
    if (entry.dayKey !== dayKey) {
      entry.dayKey = dayKey;
      entry.dayCount = 0;
    }

    if (entry.hourCount >= input.maxPerPhoneHour) {
      return {
        allowed: false,
        decision: "rate_limited_hourly",
        httpStatus: 429,
        retryAfterSec: 60,
        reason: "Hourly OTP limit reached for this number",
        dailyCount: 0,
        liveTestTotal: this.liveTestTotal,
      };
    }
    if (entry.dayCount >= input.maxPerPhoneDay) {
      return {
        allowed: false,
        decision: "rate_limited_daily_phone",
        httpStatus: 429,
        retryAfterSec: 3600,
        reason: "Daily OTP limit reached for this number",
        dailyCount: 0,
        liveTestTotal: this.liveTestTotal,
      };
    }

    const gCount = this.dailyBudget.get(dayKey) ?? 0;
    if (gCount >= input.maxDailyGlobal) {
      return {
        allowed: false,
        decision: "budget_exhausted_daily",
        httpStatus: 429,
        retryAfterSec: 3600,
        reason: "Daily SMS budget protection limit reached",
        dailyCount: gCount,
        liveTestTotal: this.liveTestTotal,
      };
    }

    if (input.isLiveTestMode && this.liveTestTotal >= input.liveTestMaxTotal) {
      return {
        allowed: false,
        decision: "live_test_quota_exhausted",
        httpStatus: 429,
        retryAfterSec: 3600,
        reason: "Controlled live SMS test limit reached",
        dailyCount: gCount,
        liveTestTotal: this.liveTestTotal,
      };
    }

    if (!input.simulated && input.preprodMaxTotal && input.preprodMaxTotal > 0 && this.preprodTotal >= input.preprodMaxTotal) {
      return {
        allowed: false,
        decision: "preprod_total_quota_exhausted",
        httpStatus: 429,
        retryAfterSec: 3600,
        reason: "Cumulative pre-production SMS budget cap reached",
        dailyCount: gCount,
        liveTestTotal: this.preprodTotal,
      };
    }

    entry.lastSent = now;
    entry.hourCount += 1;
    entry.dayCount += 1;
    this.phoneLimits.set(input.phone, entry);
    this.dailyBudget.set(dayKey, gCount + 1);
    if (input.isLiveTestMode) this.liveTestTotal += 1;
    if (!input.simulated && input.preprodMaxTotal && input.preprodMaxTotal > 0) this.preprodTotal += 1;

    return {
      allowed: true,
      decision: "reserved",
      httpStatus: 200,
      retryAfterSec: 0,
      dailyCount: gCount + 1,
      liveTestTotal: this.liveTestTotal,
    };
  }

  async finalizeEvent(input: FinalizeSmsEventInput): Promise<void> {
    this.finalized.set(input.webhookId, input);
  }
}

async function withHookServer(
  envOverrides: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
  nowFn: () => number,
  securityStore: SmsSecurityStore,
  fn: (baseUrl: string) => Promise<void>,
) {
  const app = express();
  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: string }).rawBody = buf.toString("utf8");
      },
    }),
  );
  app.use(
    "/api",
    createSmsHookRouter({
      getEnv: () => envOverrides,
      fetchImpl,
      nowFn,
      securityStore,
    }),
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}/api`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

function makeDevConnectOtpEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "development",
    SUPABASE_URL: "http://127.0.0.1:54321",
    ENABLE_PHONE_AUTH: "true",
    SMS_PROVIDER: "connectotp",
    CONNECTOTP_MODE: "test",
    ALLOW_SIMULATED_SMS_TEST_MODE: "true",
    CONNECTOTP_SECRET_KEY: "sk_test_simulated_dev_key",
    CONNECTOTP_VALID_MINUTES: "10",
    SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
    ...extra,
  };
}

function makeControlledLiveTestEnv(extra: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "development",
    SUPABASE_URL: "http://127.0.0.1:54321",
    ENABLE_PHONE_AUTH: "true",
    SMS_PROVIDER: "connectotp",
    CONNECTOTP_MODE: "live_test",
    ENABLE_CONTROLLED_LIVE_SMS_TEST: "true",
    LIVE_SMS_TEST_ALLOWED_PHONE: "+919876500099",
    LIVE_SMS_TEST_MAX_TOTAL: "3",
    CONNECTOTP_SECRET_KEY: "sk_live_mocked_never_called_in_test",
    SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
    ...extra,
  };
}

test("Key and environment safety: blocks test keys in prod, hosted Supabase live_test, and unprotected live keys", () => {
  assert.equal(validateConnectOtpKeyForEnv(makeDevConnectOtpEnv({ NODE_ENV: "production" })).ok, false);
  assert.equal(
    validateConnectOtpKeyForEnv(makeDevConnectOtpEnv({ SUPABASE_URL: "https://jigbzsaaowtyaqhreplg.supabase.co" })).ok,
    false,
  );
  assert.equal(
    validateConnectOtpKeyForEnv(makeDevConnectOtpEnv({ CONNECTOTP_SECRET_KEY: "sk_live_unprotected" })).ok,
    false,
  );

  // Controlled live_test rejects production, hosted Supabase, missing opt-in, or missing/multiple phones
  assert.equal(validateConnectOtpKeyForEnv(makeControlledLiveTestEnv({ NODE_ENV: "production" })).ok, false);
  assert.equal(
    validateConnectOtpKeyForEnv(makeControlledLiveTestEnv({ SUPABASE_URL: "https://jigbzsaaowtyaqhreplg.supabase.co" })).ok,
    false,
  );
  assert.equal(
    validateConnectOtpKeyForEnv(makeControlledLiveTestEnv({ ENABLE_CONTROLLED_LIVE_SMS_TEST: "false" })).ok,
    false,
  );
  assert.equal(
    validateConnectOtpKeyForEnv(makeControlledLiveTestEnv({ LIVE_SMS_TEST_ALLOWED_PHONE: "+919876500099,+919876500088" })).ok,
    false,
  );
  assert.equal(validateConnectOtpKeyForEnv(makeControlledLiveTestEnv()).ok, true);

  // Fixed test OTP markers disable production phone auth
  const prodFixedOtp = resolveAuthCapabilities({
    NODE_ENV: "production",
    ENABLE_PHONE_AUTH: "true",
    SMS_PROVIDER: "connectotp",
    CONNECTOTP_MODE: "live",
    ALLOW_SIMULATED_SMS_TEST_MODE: "false",
    CONNECTOTP_SECRET_KEY: "sk_live_prod",
    GOTRUE_SMS_TEST_OTP: "919999000001=123456",
    SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
  });
  assert.equal(prodFixedOtp.phoneAuthEnabled, false);
});

test("Controlled live testing mode enforces single allowed mobile number and max 3 SMS total without spending real credits", async () => {
  let nowMs = 1_760_100_000_000;
  let upstreamCalls = 0;
  const store = new InMemoryTestSecurityStore();
  const env = makeControlledLiveTestEnv();

  const fetchMock: typeof fetch = async () => {
    upstreamCalls += 1;
    return new Response(JSON.stringify({ id: `live_${upstreamCalls}`, status: "queued", simulated: false }), {
      status: 202,
    });
  };

  await withHookServer(env, fetchMock, () => nowMs, store, async (baseUrl) => {
    // 1. Unauthorized phone -> 403 before reserving slot or calling upstream
    const unauthPhoneBody = JSON.stringify({ user: { phone: "+919876500001" }, sms: { otp: "111222" } });
    const unauthRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: signWebhookPayload({
        rawBody: unauthPhoneBody,
        webhookId: "wh_live_unauth",
        timestampSec: Math.floor(nowMs / 1000),
        secret: DEV_HOOK_SECRET,
      }),
      body: unauthPhoneBody,
    });
    assert.equal(unauthRes.status, 403);
    assert.equal(upstreamCalls, 0);

    // 2. Authorized phone up to 3 requests cleanly; 4th blocked with 429
    const authPhoneBody = JSON.stringify({ user: { phone: "+919876500099" }, sms: { otp: "333444" } });
    for (let i = 1; i <= 3; i += 1) {
      nowMs += 35_000;
      const r = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: authPhoneBody,
          webhookId: `wh_live_ok_${i}`,
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: authPhoneBody,
      });
      assert.equal(r.status, 200);
      assert.equal(store.finalized.get(`wh_live_ok_${i}`)?.creditConsumed, true);
    }
    assert.equal(upstreamCalls, 3);

    nowMs += 35_000;
    const fourthRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: signWebhookPayload({
        rawBody: authPhoneBody,
        webhookId: "wh_live_4_blocked",
        timestampSec: Math.floor(nowMs / 1000),
        secret: DEV_HOOK_SECRET,
      }),
      body: authPhoneBody,
    });
    assert.equal(fourthRes.status, 429);
    assert.equal(upstreamCalls, 3);
  });
});

test("Ambiguous provider timeout never retries and conservatively marks credit_consumed in live mode; DB outage fails closed (503)", async () => {
  const nowMs = 1_760_200_000_000;
  let upstreamCalls = 0;
  const store = new InMemoryTestSecurityStore();
  const env = makeControlledLiveTestEnv({ SMS_PROVIDER_TIMEOUT_MS: "500" });

  await withHookServer(
    env,
    async (_url, init) => {
      upstreamCalls += 1;
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    },
    () => nowMs,
    store,
    async (baseUrl) => {
      const body = JSON.stringify({ user: { phone: "+919876500099" }, sms: { otp: "555666" } });
      const res = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: body,
          webhookId: "wh_timeout_1",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body,
      });
      assert.equal(res.status, 504);
      assert.equal(upstreamCalls, 1, "Must NEVER blindly retry on timeout");
      assert.equal(store.finalized.get("wh_timeout_1")?.creditConsumed, true);
    },
  );

  // DB outage fail-closed check
  const brokenStore: SmsSecurityStore = {
    async reserveSlot() {
      throw new Error("ECONNREFUSED Postgres unavailable");
    },
    async finalizeEvent() {},
  };
  let callsDuringOutage = 0;
  await withHookServer(
    makeDevConnectOtpEnv(),
    async () => {
      callsDuringOutage += 1;
      return new Response("{}", { status: 202 });
    },
    () => nowMs,
    brokenStore,
    async (baseUrl) => {
      const body = JSON.stringify({ user: { phone: "+919876543210" }, sms: { otp: "123456" } });
      const res = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: body,
          webhookId: "wh_db_down_1",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body,
      });
      assert.equal(res.status, 503);
      assert.equal(callsDuringOutage, 0);
    },
  );
});

test("Persistent PostgreSQL rate limits, webhook replay, and concurrency survive backend server restarts", async (t) => {
  const dbUrl = process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
  process.env.DATABASE_URL = dbUrl;

  // Probe local Postgres connectivity cleanly; skip only if Postgres isn't reachable
  let pool: Awaited<ReturnType<typeof getDbPool>> | null = null;
  try {
    pool = await getDbPool();
    await pool.query("select 1 from public.sms_webhook_events limit 1");
  } catch {
    t.skip("Local PostgreSQL migration 030 not reachable in this environment");
    return;
  }

  const pgPool = pool!;
  const testRunTag = `pgtest_${Date.now()}`;
  const phone1 = "+919876599901";
  const phoneHash1 = hashPhoneForLimit(phone1);
  const nowMs = 1_760_300_000_000;
  const testDay = new Date(nowMs).toISOString().slice(0, 10);
  let providerCalls = 0;

  const env = makeDevConnectOtpEnv({
    MAX_SMS_PER_PHONE_PER_HOUR: "5",
    MAX_SMS_PER_PHONE_PER_DAY: "10",
    MAX_SMS_PER_DAY: "20",
  });

  try {
    await pgPool.query("delete from public.sms_phone_limits where phone_hash = $1", [phoneHash1]);
    await pgPool.query("delete from public.sms_daily_budget where budget_date = $1::date", [testDay]);
    await pgPool.query("delete from public.sms_webhook_events where webhook_id like $1", [`${testRunTag}%`]);

    // Instance 1: send 1 valid signed OTP -> 200; replay exact webhook_id -> 409
    await withHookServer(
      env,
      async () => {
        providerCalls += 1;
        return new Response(JSON.stringify({ id: `pg_${providerCalls}`, status: "queued", simulated: true }), {
          status: 202,
        });
      },
      () => nowMs,
      defaultPostgresSmsSecurityStore,
      async (baseUrl) => {
        const body = JSON.stringify({ user: { phone: phone1 }, sms: { otp: "654321" } });
        const h1 = signWebhookPayload({
          rawBody: body,
          webhookId: `${testRunTag}_1`,
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        });
        const r1 = await fetch(`${baseUrl}/auth/sms-hook`, { method: "POST", headers: h1, body });
        assert.equal(r1.status, 200);
        const rReplay = await fetch(`${baseUrl}/auth/sms-hook`, { method: "POST", headers: h1, body });
        assert.equal(rReplay.status, 409);
      },
    );

    // Instance 2 (simulating full server restart / second Render instance):
    // Both replay of _1 AND 5s cooldown violation with _2 MUST still be rejected persistently!
    await withHookServer(
      env,
      async () => {
        providerCalls += 1;
        return new Response(JSON.stringify({ id: `pg_${providerCalls}`, status: "queued", simulated: true }), {
          status: 202,
        });
      },
      () => nowMs + 5_000,
      defaultPostgresSmsSecurityStore,
      async (baseUrl) => {
        const body = JSON.stringify({ user: { phone: phone1 }, sms: { otp: "654321" } });
        // Same webhook_id after restart -> 409
        const rReplayAfterRestart = await fetch(`${baseUrl}/auth/sms-hook`, {
          method: "POST",
          headers: signWebhookPayload({
            rawBody: body,
            webhookId: `${testRunTag}_1`,
            timestampSec: Math.floor((nowMs + 5_000) / 1000),
            secret: DEV_HOOK_SECRET,
          }),
          body,
        });
        assert.equal(rReplayAfterRestart.status, 409);

        // Fresh webhook_id inside 30s cooldown after restart -> 429
        const rCooldownAfterRestart = await fetch(`${baseUrl}/auth/sms-hook`, {
          method: "POST",
          headers: signWebhookPayload({
            rawBody: body,
            webhookId: `${testRunTag}_2`,
            timestampSec: Math.floor((nowMs + 5_000) / 1000),
            secret: DEV_HOOK_SECRET,
          }),
          body,
        });
        assert.equal(rCooldownAfterRestart.status, 429);
      },
    );

    // Concurrent race test on Instance 3 (after 35s cooldown): fire 5 parallel requests with distinct webhook IDs -> strictly 1 allowed!
    await withHookServer(
      env,
      async () => {
        providerCalls += 1;
        return new Response(JSON.stringify({ id: `pg_${providerCalls}`, status: "queued", simulated: true }), {
          status: 202,
        });
      },
      () => nowMs + 35_000,
      defaultPostgresSmsSecurityStore,
      async (baseUrl) => {
        const body = JSON.stringify({ user: { phone: phone1 }, sms: { otp: "777888" } });
        const statuses = await Promise.all(
          [1, 2, 3, 4, 5].map(async (idx) => {
            const r = await fetch(`${baseUrl}/auth/sms-hook`, {
              method: "POST",
              headers: signWebhookPayload({
                rawBody: body,
                webhookId: `${testRunTag}_conc_${idx}`,
                timestampSec: Math.floor((nowMs + 35_000) / 1000),
                secret: DEV_HOOK_SECRET,
              }),
              body,
            });
            return r.status;
          }),
        );
        assert.equal(statuses.filter((s) => s === 200).length, 1);
        assert.equal(statuses.filter((s) => s === 429).length, 4);
      },
    );

    assert.equal(providerCalls, 2);
  } finally {
    await pgPool.query("delete from public.sms_webhook_events where webhook_id like $1", [`${testRunTag}%`]);
    await pgPool.query("delete from public.sms_phone_limits where phone_hash = $1", [phoneHash1]);
    await pgPool.query("delete from public.sms_daily_budget where budget_date = $1::date", [testDay]);
    await pgPool.end().catch(() => undefined);
  }
});

test("Webhook rejects invalid signature (401), invalid phone (400), hourly/per-phone daily caps, and daily budget cap (20)", async () => {
  let nowMs = 1_760_400_000_000;
  let upstreamCalls = 0;
  const store = new InMemoryTestSecurityStore();
  const env = makeDevConnectOtpEnv({
    SMS_RESEND_COOLDOWN_SECONDS: "30",
    MAX_SMS_PER_PHONE_PER_HOUR: "2",
    MAX_SMS_PER_PHONE_PER_DAY: "3",
    MAX_SMS_PER_DAY: "4",
  });

  await withHookServer(
    env,
    async () => {
      upstreamCalls += 1;
      return new Response(JSON.stringify({ id: `ok_${upstreamCalls}`, status: "queued", simulated: true }), {
        status: 202,
      });
    },
    () => nowMs,
    store,
    async (baseUrl) => {
      const p1Body = JSON.stringify({ user: { phone: "+919876543210" }, sms: { otp: "111111" } });

      // Invalid HMAC signature -> 401
      const badSigRes = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "webhook-id": "wh_bad_sig",
          "webhook-timestamp": String(Math.floor(nowMs / 1000)),
          "webhook-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        },
        body: p1Body,
      });
      assert.equal(badSigRes.status, 401);

      // Invalid phone -> 400
      const badPhoneBody = JSON.stringify({ user: { phone: "+14155551234" }, sms: { otp: "111111" } });
      const badPhoneRes = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: badPhoneBody,
          webhookId: "wh_bad_phone",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: badPhoneBody,
      });
      assert.equal(badPhoneRes.status, 400);

      // 2 hourly requests for p1 pass, 3rd within hour rejected (429)
      for (let i = 1; i <= 2; i += 1) {
        nowMs += 35_000;
        const r = await fetch(`${baseUrl}/auth/sms-hook`, {
          method: "POST",
          headers: signWebhookPayload({
            rawBody: p1Body,
            webhookId: `wh_hr_${i}`,
            timestampSec: Math.floor(nowMs / 1000),
            secret: DEV_HOOK_SECRET,
          }),
          body: p1Body,
        });
        assert.equal(r.status, 200);
      }
      nowMs += 35_000;
      const hrBlocked = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: p1Body,
          webhookId: "wh_hr_3_blocked",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: p1Body,
      });
      assert.equal(hrBlocked.status, 429);

      // Jump 65 minutes: hourly window resets, 3rd p1 request of the day passes, 4th blocked by per-phone daily limit (3)
      nowMs += 65 * 60_000;
      const day3 = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: p1Body,
          webhookId: "wh_day_3",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: p1Body,
      });
      assert.equal(day3.status, 200);

      nowMs += 35_000;
      const dayBlocked = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: p1Body,
          webhookId: "wh_day_4_blocked",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: p1Body,
      });
      assert.equal(dayBlocked.status, 429);

      // 4th global SMS on p2 passes (reaching MAX_SMS_PER_DAY=4), 5th on p3 blocked by global daily cap
      const p2Body = JSON.stringify({ user: { phone: "+919876543211" }, sms: { otp: "222222" } });
      const g4 = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: p2Body,
          webhookId: "wh_global_4",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: p2Body,
      });
      assert.equal(g4.status, 200);

      const p3Body = JSON.stringify({ user: { phone: "+919876543212" }, sms: { otp: "333333" } });
      const g5Blocked = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: p3Body,
          webhookId: "wh_global_5_blocked",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: p3Body,
      });
      assert.equal(g5Blocked.status, 429);
      assert.equal(upstreamCalls, 4);
    },
  );
});

test("ConnectOTP adapter contract + verifyStandardWebhookSignature", async () => {
  let capturedUrl = "";
  const okRes = await dispatchViaConnectOtp({
    phone: "+919876543210",
    otp: "482913",
    env: makeDevConnectOtpEnv(),
    fetchImpl: async (url) => {
      capturedUrl = String(url);
      return new Response(JSON.stringify({ id: "otp_123", status: "queued", simulated: true }), { status: 202 });
    },
  });
  assert.equal(okRes.ok, true);
  assert.equal(okRes.status, "simulated");
  assert.equal(capturedUrl, CONNECTOTP_ENDPOINT);

  const rawBody = JSON.stringify({ user: { phone: "+919876543210" }, sms: { otp: "123456" } });
  const nowSec = 1_760_000_000;
  const headers = signWebhookPayload({
    rawBody,
    webhookId: "wh_unit_1",
    timestampSec: nowSec,
    secret: DEV_HOOK_SECRET,
  });
  assert.equal(
    verifyStandardWebhookSignature({
      rawBody,
      webhookId: headers["webhook-id"],
      webhookTimestamp: headers["webhook-timestamp"],
      webhookSignature: headers["webhook-signature"],
      secret: DEV_HOOK_SECRET,
      nowSeconds: nowSec,
    }),
    true,
  );
  assert.equal(
    verifyStandardWebhookSignature({
      rawBody,
      webhookId: headers["webhook-id"],
      webhookTimestamp: String(nowSec - 400),
      webhookSignature: headers["webhook-signature"],
      secret: DEV_HOOK_SECRET,
      nowSeconds: nowSec,
    }),
    false,
  );
});

test("Pre-production SMS allowlist blocks unauthorized phones before quota/credit consumption and fails closed on store error", async () => {
  const nowMs = 1_760_500_000_000;
  let upstreamCalls = 0;

  // 1. ENV allowlist mode (simulating Render connectotp_live with PREPRODUCTION_SMS_ALLOWLIST_ONLY=true)
  const restrictedStore = new InMemoryTestSecurityStore();
  const prodRestrictedEnv: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    SUPABASE_URL: "https://example-hosted.supabase.co",
    ENABLE_PHONE_AUTH: "true",
    SMS_PROVIDER: "connectotp",
    CONNECTOTP_MODE: "live",
    ALLOW_SIMULATED_SMS_TEST_MODE: "false",
    CONNECTOTP_SECRET_KEY: "sk_live_preprod_test_key",
    SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
    PREPRODUCTION_SMS_ALLOWLIST_ONLY: "true",
    PREPRODUCTION_ALLOWED_PHONES: "+919876543210",
    SMS_RESEND_COOLDOWN_SECONDS: "30",
    MAX_SMS_PER_PHONE_PER_HOUR: "5",
    MAX_SMS_PER_PHONE_PER_DAY: "10",
    MAX_SMS_PER_DAY: "20",
  };

  await withHookServer(
    prodRestrictedEnv,
    async () => {
      upstreamCalls += 1;
      return new Response(JSON.stringify({ id: `preprod_${upstreamCalls}`, status: "queued" }), { status: 202 });
    },
    () => nowMs,
    restrictedStore,
    async (baseUrl) => {
      const deniedBody = JSON.stringify({ user: { phone: "+919876500099" }, sms: { otp: "112233" } });
      const deniedRes = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: deniedBody,
          webhookId: "wh_preprod_denied_1",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: deniedBody,
      });
      assert.equal(deniedRes.status, 403);
      assert.equal(upstreamCalls, 0);

      const allowedBody = JSON.stringify({ user: { phone: "+919876543210" }, sms: { otp: "445566" } });
      const allowedRes = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: allowedBody,
          webhookId: "wh_preprod_allowed_1",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: allowedBody,
      });
      assert.equal(allowedRes.status, 200);
      assert.equal(upstreamCalls, 1);
    },
  );

  // 2. Database allowlist lookup returning restricted=true, allowed=false -> 403; throwing error -> 503 fail-closed
  const dbStore: SmsSecurityStore = new InMemoryTestSecurityStore();
  let simulateDbDown = false;
  dbStore.checkPreproductionSmsAllowlist = async (phone: string) => {
    if (simulateDbDown) {
      throw new Error("Simulated Postgres connection failure");
    }
    return { restricted: true, allowed: phone === "+919876543210" };
  };

  const baseLiveEnv: NodeJS.ProcessEnv = {
    ...prodRestrictedEnv,
    PREPRODUCTION_SMS_ALLOWLIST_ONLY: "false",
    PREPRODUCTION_ALLOWED_PHONES: "",
  };

  await withHookServer(
    baseLiveEnv,
    async () => {
      upstreamCalls += 1;
      return new Response(JSON.stringify({ id: `db_preprod_${upstreamCalls}`, status: "queued" }), { status: 202 });
    },
    () => nowMs,
    dbStore,
    async (baseUrl) => {
      const unapprovedBody = JSON.stringify({ user: { phone: "+919876500088" }, sms: { otp: "998877" } });
      const r403 = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: unapprovedBody,
          webhookId: "wh_db_preprod_denied",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: unapprovedBody,
      });
      assert.equal(r403.status, 403);
      assert.equal(upstreamCalls, 1);

      simulateDbDown = true;
      const r503 = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: unapprovedBody,
          webhookId: "wh_db_preprod_down",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body: unapprovedBody,
      });
      assert.equal(r503.status, 503);
      assert.equal(upstreamCalls, 1);
    },
  );
});

test("Cumulative pre-production SMS cap holds across days and /healthz reports V2 release commit metadata", async () => {
  let nowMs = 1_760_600_000_000;
  let upstreamCalls = 0;
  const store = new InMemoryTestSecurityStore();
  const env: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    SUPABASE_URL: "https://example-hosted.supabase.co",
    ENABLE_PHONE_AUTH: "true",
    SMS_PROVIDER: "connectotp",
    CONNECTOTP_MODE: "live",
    ALLOW_SIMULATED_SMS_TEST_MODE: "false",
    CONNECTOTP_SECRET_KEY: "sk_live_preprod_budget_test",
    SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
    PREPRODUCTION_SMS_ALLOWLIST_ONLY: "true",
    PREPRODUCTION_ALLOWED_PHONES: "+919876543210",
    PREPRODUCTION_SMS_MAX_TOTAL: "2",
    SMS_RESEND_COOLDOWN_SECONDS: "30",
    MAX_SMS_PER_PHONE_PER_HOUR: "5",
    MAX_SMS_PER_PHONE_PER_DAY: "10",
    MAX_SMS_PER_DAY: "20",
  };

  await withHookServer(
    env,
    async () => {
      upstreamCalls += 1;
      return new Response(JSON.stringify({ id: `cum_${upstreamCalls}`, status: "queued" }), { status: 202 });
    },
    () => nowMs,
    store,
    async (baseUrl) => {
      const body = JSON.stringify({ user: { phone: "+919876543210" }, sms: { otp: "123456" } });

      // Day 1: 2 OTPs allowed
      for (const idx of [1, 2]) {
        nowMs += 35_000;
        const r = await fetch(`${baseUrl}/auth/sms-hook`, {
          method: "POST",
          headers: signWebhookPayload({
            rawBody: body,
            webhookId: `wh_cum_${idx}`,
            timestampSec: Math.floor(nowMs / 1000),
            secret: DEV_HOOK_SECRET,
          }),
          body,
        });
        assert.equal(r.status, 200);
      }

      // Day 2 (+24h): daily limits reset, yet cumulative cap (2 total) still blocks 3rd dispatch -> 429
      nowMs += 86_400_000;
      const blockedDay2 = await fetch(`${baseUrl}/auth/sms-hook`, {
        method: "POST",
        headers: signWebhookPayload({
          rawBody: body,
          webhookId: "wh_cum_3_day2",
          timestampSec: Math.floor(nowMs / 1000),
          secret: DEV_HOOK_SECRET,
        }),
        body,
      });
      assert.equal(blockedDay2.status, 429);
      assert.equal(upstreamCalls, 2);
    },
  );

  // Verify /healthz contract includes V2 release & commit fields
  const app = express();
  app.use("/api", healthRouter);
  const srv = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  try {
    const addr = srv.address() as { port: number };
    const r = await fetch(`http://127.0.0.1:${addr.port}/api/healthz`);
    assert.equal(r.status, 200);
    const payload = (await r.json()) as { status: string; release: string; commit: string };
    assert.equal(payload.status, "ok");
    assert.equal(payload.release, "fleetwala-v2");
    assert.equal(typeof payload.commit, "string");
  } finally {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
  }
});

test("Rejects copy-paste corrupted ConnectOTP keys (e.g. CopyDone suffix) and captures upstreamStatusCode on failure", async () => {
  const corruptedEnv: NodeJS.ProcessEnv = {
    NODE_ENV: "production",
    SUPABASE_URL: "https://jigbzsaaowtyaqhreplg.supabase.co",
    ENABLE_PHONE_AUTH: "true",
    SMS_PROVIDER: "connectotp",
    CONNECTOTP_MODE: "live",
    ALLOW_SIMULATED_SMS_TEST_MODE: "false",
    CONNECTOTP_SECRET_KEY: "sk_live_sample_secret_value_0hvwCopyDone",
    SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
  };

  const validation = validateConnectOtpKeyForEnv(corruptedEnv);
  assert.equal(validation.ok, false);
  const caps = resolveAuthCapabilities(corruptedEnv);
  assert.equal(caps.phoneAuthEnabled, false);

  const errRes = await dispatchViaConnectOtp({
    phone: "+919876543210",
    otp: "123456",
    env: {
      ...corruptedEnv,
      CONNECTOTP_SECRET_KEY: "sk_live_valid_token_0hvw",
    },
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: "Invalid API key" }), { status: 401 }),
  });
  assert.equal(errRes.ok, false);
  assert.equal(errRes.httpStatus, 502);
  assert.equal(errRes.upstreamStatusCode, 401);
  assert.equal(errRes.errorMessage, "Invalid API key");
});
