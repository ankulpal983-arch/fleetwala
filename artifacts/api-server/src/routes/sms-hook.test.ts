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
  createSmsHookRouter,
  resolveAuthCapabilities,
  verifyStandardWebhookSignature,
} from "./sms-hook";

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

async function withHookServer(
  envOverrides: NodeJS.ProcessEnv,
  fetchImpl: typeof fetch,
  nowFn: () => number,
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

test("Test-key protection blocks sk_test_ in production or hosted Supabase, and blocks sk_live_ in local dev", () => {
  assert.equal(
    validateConnectOtpKeyForEnv(makeDevConnectOtpEnv({ NODE_ENV: "production" })).ok,
    false,
  );
  assert.equal(
    validateConnectOtpKeyForEnv(
      makeDevConnectOtpEnv({ SUPABASE_URL: "https://jigbzsaaowtyaqhreplg.supabase.co" }),
    ).ok,
    false,
  );
  assert.equal(
    validateConnectOtpKeyForEnv(
      makeDevConnectOtpEnv({ CONNECTOTP_SECRET_KEY: "sk_live_accidental_credit_spend" }),
    ).ok,
    false,
  );
  assert.equal(
    validateConnectOtpKeyForEnv(
      makeDevConnectOtpEnv({ CONNECTOTP_SECRET_KEY: "bad_prefix_key" }),
    ).ok,
    false,
  );

  const prodTestLeak = resolveAuthCapabilities({
    NODE_ENV: "production",
    ENABLE_PHONE_AUTH: "true",
    SMS_PROVIDER: "connectotp",
    CONNECTOTP_SECRET_KEY: "sk_test_leak",
    ALLOW_SIMULATED_SMS_TEST_MODE: "true",
    LOCAL_TEST_SMS_ENABLED: "true",
    SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
  });
  assert.equal(prodTestLeak.phoneAuthEnabled, false);
  assert.equal(prodTestLeak.mode, "disabled");

  const validDev = resolveAuthCapabilities(makeDevConnectOtpEnv());
  assert.equal(validDev.phoneAuthEnabled, true);
  assert.equal(validDev.mode, "connectotp_test");
  assert.equal(validDev.provider, "connectotp");
  assert.equal(validDev.simulated, true);
});

test("ConnectOTP adapter sends official POST /v1/otp schema, Bearer auth, and handles queued/delivered/simulated/errors/timeouts", async () => {
  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};
  let capturedBody: Record<string, unknown> = {};

  const okRes = await dispatchViaConnectOtp({
    phone: "+919876543210",
    code_unused: undefined as never,
    otp: "482913",
    env: makeDevConnectOtpEnv(),
    fetchImpl: async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
      capturedBody = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ id: "otp_123", status: "queued", simulated: true }),
        { status: 202, headers: { "Content-Type": "application/json" } },
      );
    },
  } as Parameters<typeof dispatchViaConnectOtp>[0]);

  assert.equal(okRes.ok, true);
  assert.equal(okRes.status, "simulated");
  assert.equal(okRes.simulated, true);
  assert.equal(okRes.messageId, "otp_123");
  assert.equal(capturedUrl, CONNECTOTP_ENDPOINT);
  assert.equal(capturedHeaders.Authorization, "Bearer sk_test_simulated_dev_key");
  assert.deepEqual(capturedBody, {
    phone: "+919876543210",
    code: "482913",
    valid_minutes: 10,
  });

  const liveDeliveredRes = await dispatchViaConnectOtp({
    phone: "+919876543210",
    otp: "654321",
    env: {
      NODE_ENV: "production",
      ENABLE_PHONE_AUTH: "true",
      SMS_PROVIDER: "connectotp",
      CONNECTOTP_MODE: "live",
      CONNECTOTP_SECRET_KEY: "sk_live_prod_key",
      SUPABASE_AUTH_SMS_HOOK_SECRET: DEV_HOOK_SECRET,
    },
    fetchImpl: async () =>
      new Response(JSON.stringify({ id: "otp_live_1", status: "delivered", simulated: false }), {
        status: 202,
      }),
  });
  assert.equal(liveDeliveredRes.ok, true);
  assert.equal(liveDeliveredRes.status, "delivered");
  assert.equal(liveDeliveredRes.simulated, false);

  const rejectedRes = await dispatchViaConnectOtp({
    phone: "+919876543210",
    otp: "123456",
    env: makeDevConnectOtpEnv(),
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: "Invalid API key" }), { status: 401 }),
  });
  assert.equal(rejectedRes.ok, false);
  assert.equal(rejectedRes.status, "rejected");
  assert.equal(rejectedRes.httpStatus, 502);

  const timeoutRes = await dispatchViaConnectOtp({
    phone: "+919876543210",
    otp: "123456",
    env: makeDevConnectOtpEnv({ SMS_PROVIDER_TIMEOUT_MS: "500" }),
    fetchImpl: async (_url, init) => {
      return await new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          const err = new Error("aborted");
          err.name = "AbortError";
          reject(err);
        });
      });
    },
  });
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.status, "timeout");
  assert.equal(timeoutRes.httpStatus, 504);
});

test("SMS hook enforces Standard Webhooks signature, timestamp, replay protection, cooldown, budget, and never falls back to MSG91", async () => {
  let nowMs = 1_760_000_000_000;
  let providerCalls = 0;
  let nextMode: "ok" | "fail" = "ok";

  const env = makeDevConnectOtpEnv({
    MSG91_AUTH_KEY: "msg91-configured-but-must-never-fallback",
    MSG91_TEMPLATE_ID: "tpl_1",
    MSG91_SENDER_ID: "FLTWLA",
    MAX_SMS_PER_PHONE_PER_HOUR: "2",
    MAX_SMS_PER_DAY: "3",
  });

  const fetchMock: typeof fetch = async (url) => {
    providerCalls += 1;
    assert.equal(String(url), CONNECTOTP_ENDPOINT, "Must never fall back to MSG91 when SMS_PROVIDER=connectotp");
    if (nextMode === "fail") {
      return new Response(JSON.stringify({ error: "Invalid ConnectOTP key" }), { status: 401 });
    }
    return new Response(JSON.stringify({ id: `msg_${providerCalls}`, status: "queued", simulated: true }), {
      status: 202,
    });
  };

  await withHookServer(env, fetchMock, () => nowMs, async (baseUrl) => {
    // 1. Capabilities endpoint hides secrets and returns connectotp_test
    const capsRes = await fetch(`${baseUrl}/auth/capabilities`);
    assert.equal(capsRes.status, 200);
    const capsText = await capsRes.text();
    assert.equal(capsText.includes("sk_test_"), false);
    assert.equal(capsText.includes("whsec_"), false);
    const capsJson = JSON.parse(capsText) as { phoneAuthEnabled: boolean; mode: string; provider: string };
    assert.equal(capsJson.phoneAuthEnabled, true);
    assert.equal(capsJson.mode, "connectotp_test");
    assert.equal(capsJson.provider, "connectotp");

    const validBody = JSON.stringify({ user: { phone: "+919876543210" }, sms: { otp: "739201" } });

    // 2. Unsigned request -> 401
    const unauthRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: validBody,
    });
    assert.equal(unauthRes.status, 401);

    // 3. Stale timestamp (>300s) -> 401
    const staleHeaders = signWebhookPayload({
      rawBody: validBody,
      webhookId: "wh_stale_1",
      timestampSec: Math.floor(nowMs / 1000) - 400,
      secret: DEV_HOOK_SECRET,
    });
    const staleRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: staleHeaders,
      body: validBody,
    });
    assert.equal(staleRes.status, 401);

    // 4. Invalid phone number -> 400
    const badPhoneBody = JSON.stringify({ user: { phone: "+14155551234" }, sms: { otp: "123456" } });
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

    // 5. Valid signed hook -> 200 & dispatches to ConnectOTP
    const okHeaders = signWebhookPayload({
      rawBody: validBody,
      webhookId: "wh_msg_1",
      timestampSec: Math.floor(nowMs / 1000),
      secret: DEV_HOOK_SECRET,
    });
    const okRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: okHeaders,
      body: validBody,
    });
    assert.equal(okRes.status, 200);
    assert.equal(providerCalls, 1);

    // 6. Duplicate webhook-id replay -> 409 and does NOT call ConnectOTP again
    const replayRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: okHeaders,
      body: validBody,
    });
    assert.equal(replayRes.status, 409);
    assert.equal(providerCalls, 1);

    // 7. Resend within 30s cooldown with fresh webhook-id -> 429
    nowMs += 10_000;
    const cooldownRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: signWebhookPayload({
        rawBody: validBody,
        webhookId: "wh_msg_2",
        timestampSec: Math.floor(nowMs / 1000),
        secret: DEV_HOOK_SECRET,
      }),
      body: validBody,
    });
    assert.equal(cooldownRes.status, 429);
    assert.equal(cooldownRes.headers.get("retry-after"), "20");
    assert.equal(providerCalls, 1);

    // 8. After 31s, second OTP for same number succeeds; third in same hour is blocked by hourly limit (2/hr)
    nowMs += 31_000;
    const secondOkRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: signWebhookPayload({
        rawBody: validBody,
        webhookId: "wh_msg_3",
        timestampSec: Math.floor(nowMs / 1000),
        secret: DEV_HOOK_SECRET,
      }),
      body: validBody,
    });
    assert.equal(secondOkRes.status, 200);
    assert.equal(providerCalls, 2);

    nowMs += 35_000;
    const hourlyBlockedRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: signWebhookPayload({
        rawBody: validBody,
        webhookId: "wh_msg_4",
        timestampSec: Math.floor(nowMs / 1000),
        secret: DEV_HOOK_SECRET,
      }),
      body: validBody,
    });
    assert.equal(hourlyBlockedRes.status, 429);
    assert.equal(providerCalls, 2);

    // 9. Provider rejection (invalid key) propagates 502 error to Supabase and never falls back to MSG91
    nextMode = "fail";
    const secondPhoneBody = JSON.stringify({ user: { phone: "+919876543211" }, sms: { otp: "998877" } });
    const providerFailRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: signWebhookPayload({
        rawBody: secondPhoneBody,
        webhookId: "wh_msg_5",
        timestampSec: Math.floor(nowMs / 1000),
        secret: DEV_HOOK_SECRET,
      }),
      body: secondPhoneBody,
    });
    assert.equal(providerFailRes.status, 502);
    assert.equal(providerCalls, 3);

    // 10. Daily budget cap (MAX_SMS_PER_DAY=3) blocks 4th attempt across numbers
    const thirdPhoneBody = JSON.stringify({ user: { phone: "+919876543212" }, sms: { otp: "112233" } });
    const dailyCapRes = await fetch(`${baseUrl}/auth/sms-hook`, {
      method: "POST",
      headers: signWebhookPayload({
        rawBody: thirdPhoneBody,
        webhookId: "wh_msg_6",
        timestampSec: Math.floor(nowMs / 1000),
        secret: DEV_HOOK_SECRET,
      }),
      body: thirdPhoneBody,
    });
    assert.equal(dailyCapRes.status, 429);
  });
});

test("verifyStandardWebhookSignature preserves baseline verification semantics", () => {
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

  // Tampered raw body fails
  assert.equal(
    verifyStandardWebhookSignature({
      rawBody: rawBody.replace("123456", "999999"),
      webhookId: headers["webhook-id"],
      webhookTimestamp: headers["webhook-timestamp"],
      webhookSignature: headers["webhook-signature"],
      secret: DEV_HOOK_SECRET,
      nowSeconds: nowSec,
    }),
    false,
  );
});
