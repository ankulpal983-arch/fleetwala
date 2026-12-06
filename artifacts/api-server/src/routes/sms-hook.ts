import crypto from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { logger } from "../lib/logger";
import {
  dispatchViaConnectOtp,
  dispatchViaMsg91,
  isHostedSupabaseUrl,
  isMsg91Configured,
  resolveSelectedSmsProvider,
  validateConnectOtpKeyForEnv,
  type FetchLike,
  type SmsProviderId,
} from "../lib/sms-provider";

const INDIAN_E164_RX = /^\+91[6-9]\d{9}$/;
const HOOK_MAX_AGE_SECONDS = 300;
const RESEND_COOLDOWN_MS = 30_000;
const PHONE_HOURLY_WINDOW_MS = 60 * 60 * 1000;

interface PhoneThrottleEntry {
  lastSentAt: number;
  timestamps: number[];
}

export type AuthSmsMode =
  | "connectotp_test"
  | "connectotp_live"
  | "msg91_hook"
  | "local_test"
  | "disabled";

export interface AuthCapabilitiesPayload {
  phoneAuthEnabled: boolean;
  mode: AuthSmsMode;
  provider: SmsProviderId;
  simulated: boolean;
  otpLength: number;
  resendCooldownSeconds: number;
}

export function maskPhone(e164: string): string {
  if (e164.length < 6) return "***";
  return `${e164.slice(0, 3)}XXXXXX${e164.slice(-4)}`;
}

/**
 * Resolves server-side phone auth capabilities without exposing secrets.
 * Fails closed unless ENABLE_PHONE_AUTH=true and the selected provider
 * passes environment + key safety checks.
 */
export function resolveAuthCapabilities(env: NodeJS.ProcessEnv = process.env): AuthCapabilitiesPayload {
  const provider = resolveSelectedSmsProvider(env);
  const flagEnabled = env.ENABLE_PHONE_AUTH === "true";
  const hasHookSecret = Boolean(env.SUPABASE_AUTH_SMS_HOOK_SECRET?.trim());

  if (!flagEnabled) {
    return {
      phoneAuthEnabled: false,
      mode: "disabled",
      provider,
      simulated: false,
      otpLength: 6,
      resendCooldownSeconds: 30,
    };
  }

  // Never allow fixed Supabase test OTP config or offline local_test bypass in production
  const isProd = env.NODE_ENV === "production";
  if (isProd && env.LOCAL_TEST_SMS_ENABLED === "true") {
    return {
      phoneAuthEnabled: false,
      mode: "disabled",
      provider,
      simulated: false,
      otpLength: 6,
      resendCooldownSeconds: 30,
    };
  }

  if (provider === "connectotp") {
    const check = validateConnectOtpKeyForEnv(env);
    if (!check.ok || !hasHookSecret) {
      return {
        phoneAuthEnabled: false,
        mode: "disabled",
        provider: "connectotp",
        simulated: false,
        otpLength: 6,
        resendCooldownSeconds: 30,
      };
    }

    return {
      phoneAuthEnabled: true,
      mode: check.mode === "test" ? "connectotp_test" : "connectotp_live",
      provider: "connectotp",
      simulated: check.mode === "test",
      otpLength: 6,
      resendCooldownSeconds: 30,
    };
  }

  if (provider === "msg91") {
    const msg91Ready = isMsg91Configured(env) && hasHookSecret;
    return {
      phoneAuthEnabled: msg91Ready,
      mode: msg91Ready ? "msg91_hook" : "disabled",
      provider: "msg91",
      simulated: false,
      otpLength: 6,
      resendCooldownSeconds: 30,
    };
  }

  // Explicit offline local_test mode is strictly forbidden in production or against hosted Supabase
  const localTestAllowed =
    !isProd &&
    env.LOCAL_TEST_SMS_ENABLED === "true" &&
    !isHostedSupabaseUrl(env.SUPABASE_URL);

  return {
    phoneAuthEnabled: localTestAllowed,
    mode: localTestAllowed ? "local_test" : "disabled",
    provider: "local_test",
    simulated: localTestAllowed,
    otpLength: 6,
    resendCooldownSeconds: 30,
  };
}

/**
 * Verifies Standard Webhooks HMAC-SHA256 signature sent by Supabase Auth Send SMS Hook.
 * Secret format in Supabase is `v1,whsec_<base64>` (or raw `whsec_<base64>`).
 */
export function verifyStandardWebhookSignature(opts: {
  rawBody: string;
  webhookId?: string;
  webhookTimestamp?: string;
  webhookSignature?: string;
  secret?: string;
  nowSeconds?: number;
}): boolean {
  const { rawBody, webhookId, webhookTimestamp, webhookSignature, secret } = opts;
  if (!rawBody || !webhookId || !webhookTimestamp || !webhookSignature || !secret) {
    return false;
  }

  const tsNum = Number(webhookTimestamp);
  const nowSec = opts.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (!Number.isFinite(tsNum) || Math.abs(nowSec - tsNum) > HOOK_MAX_AGE_SECONDS) {
    return false;
  }

  const normalizedSecret = secret.replace(/^v1,/, "").replace(/^whsec_/, "");
  const secretBytes = Buffer.from(normalizedSecret, "base64");
  if (secretBytes.length === 0) return false;

  const signedContent = `${webhookId}.${webhookTimestamp}.${rawBody}`;
  const expected = crypto
    .createHmac("sha256", secretBytes)
    .update(signedContent)
    .digest();

  const signatures = webhookSignature.split(/\s+/).filter(Boolean);
  for (const sig of signatures) {
    const [version, b64] = sig.split(",");
    if (version !== "v1" || !b64) continue;
    const provided = Buffer.from(b64, "base64");
    if (provided.length === expected.length && crypto.timingSafeEqual(provided, expected)) {
      return true;
    }
  }
  return false;
}

export interface CreateSmsHookRouterOptions {
  getEnv?: () => NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
  nowFn?: () => number;
}

export function createSmsHookRouter(options: CreateSmsHookRouterOptions = {}): IRouter {
  const router: IRouter = Router();
  const getEnv = options.getEnv ?? (() => process.env);
  const nowFn = options.nowFn ?? (() => Date.now());

  // NOTE: Process-local state; multi-instance production requires a shared store (see docs/v2/19).
  const phoneLimits = new Map<string, PhoneThrottleEntry>();
  const seenWebhookIds = new Map<string, number>();
  let dailyCounter = { day: new Date(nowFn()).toISOString().slice(0, 10), count: 0 };

  function pruneReplayIds(nowMs: number) {
    const maxAgeMs = HOOK_MAX_AGE_SECONDS * 1000;
    for (const [id, seenAt] of seenWebhookIds.entries()) {
      if (nowMs - seenAt > maxAgeMs) {
        seenWebhookIds.delete(id);
      }
    }
  }

  function checkAndRecordSmsRateLimit(
    e164: string,
    env: NodeJS.ProcessEnv,
    nowMs: number,
  ): { ok: true } | { ok: false; retryAfterSec: number; reason: string } {
    const maxPerHour = Number(env.MAX_SMS_PER_PHONE_PER_HOUR) || 5;
    const maxPerDay = Number(env.MAX_SMS_PER_DAY) || 500;

    const today = new Date(nowMs).toISOString().slice(0, 10);
    if (dailyCounter.day !== today) {
      dailyCounter = { day: today, count: 0 };
    }
    if (dailyCounter.count >= maxPerDay) {
      return { ok: false, retryAfterSec: 3600, reason: "Daily SMS budget protection limit reached" };
    }

    const entry = phoneLimits.get(e164) ?? { lastSentAt: 0, timestamps: [] };
    if (entry.lastSentAt > 0 && nowMs - entry.lastSentAt < RESEND_COOLDOWN_MS) {
      const retryAfterSec = Math.ceil((RESEND_COOLDOWN_MS - (nowMs - entry.lastSentAt)) / 1000);
      return { ok: false, retryAfterSec, reason: "Please wait 30 seconds before requesting another OTP" };
    }

    const recent = entry.timestamps.filter((t) => nowMs - t < PHONE_HOURLY_WINDOW_MS);
    if (recent.length >= maxPerHour) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterSec = Math.max(60, Math.ceil((PHONE_HOURLY_WINDOW_MS - (nowMs - oldest)) / 1000));
      return { ok: false, retryAfterSec, reason: "Hourly OTP limit reached for this number" };
    }

    recent.push(nowMs);
    phoneLimits.set(e164, { lastSentAt: nowMs, timestamps: recent });
    dailyCounter.count += 1;
    return { ok: true };
  }

  router.get("/auth/capabilities", (_req: Request, res: Response) => {
    res.json(resolveAuthCapabilities(getEnv()));
  });

  router.post("/auth/sms-hook", async (req: Request, res: Response) => {
    const env = getEnv();
    const nowMs = nowFn();
    const hookSecret = env.SUPABASE_AUTH_SMS_HOOK_SECRET?.trim();
    const webhookId = req.header("webhook-id")?.trim();
    const webhookTimestamp = req.header("webhook-timestamp")?.trim();
    const webhookSignature = req.header("webhook-signature")?.trim();
    const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});

    const verified = verifyStandardWebhookSignature({
      rawBody,
      webhookId,
      webhookTimestamp,
      webhookSignature,
      secret: hookSecret,
      nowSeconds: Math.floor(nowMs / 1000),
    });

    if (!verified || !webhookId) {
      logger.warn({ hasSecret: Boolean(hookSecret) }, "Rejected unverified Supabase Send SMS Hook request");
      res.status(401).json({ error: { http_code: 401, message: "Invalid webhook signature" } });
      return;
    }

    pruneReplayIds(nowMs);
    if (seenWebhookIds.has(webhookId)) {
      logger.warn({ webhookId }, "Rejected duplicate Supabase Send SMS Hook replay");
      res.status(409).json({ error: { http_code: 409, message: "Duplicate webhook request rejected" } });
      return;
    }
    seenWebhookIds.set(webhookId, nowMs);

    const phone = String(req.body?.user?.phone ?? "").trim();
    const otp = String(req.body?.sms?.otp ?? "").trim();
    const normalizedPhone = phone.startsWith("+") ? phone : `+${phone}`;

    if (!INDIAN_E164_RX.test(normalizedPhone) || !/^\d{4,8}$/.test(otp)) {
      res.status(400).json({ error: { http_code: 400, message: "Valid Indian mobile number and OTP required" } });
      return;
    }

    const caps = resolveAuthCapabilities(env);
    if (!caps.phoneAuthEnabled) {
      logger.warn({ provider: caps.provider, mode: caps.mode }, "Rejected SMS hook because selected provider is disabled or misconfigured");
      res.status(503).json({ error: { http_code: 503, message: "Selected SMS provider is not enabled" } });
      return;
    }

    const limit = checkAndRecordSmsRateLimit(normalizedPhone, env, nowMs);
    if (!limit.ok) {
      logger.warn({ phone: maskPhone(normalizedPhone), reason: limit.reason }, "SMS hook rate limit triggered");
      res.setHeader("Retry-After", String(limit.retryAfterSec));
      res.status(429).json({ error: { http_code: 429, message: limit.reason } });
      return;
    }

    if (caps.mode === "local_test") {
      logger.info(
        { phone: maskPhone(normalizedPhone), provider: "local_test", status: "local_test" },
        "Local offline SMS hook accepted (OTP suppressed from logs)",
      );
      res.status(200).json({});
      return;
    }

    // Strict selected-provider dispatch with ZERO automatic cross-provider failover
    const result =
      caps.provider === "connectotp"
        ? await dispatchViaConnectOtp({
            phone: normalizedPhone,
            otp,
            env,
            fetchImpl: options.fetchImpl,
          })
        : await dispatchViaMsg91({
            phone: normalizedPhone,
            otp,
            env,
            fetchImpl: options.fetchImpl,
          });

    if (!result.ok) {
      const status = result.httpStatus ?? 502;
      logger.error(
        {
          phone: maskPhone(normalizedPhone),
          provider: result.provider,
          deliveryStatus: result.status,
          simulated: result.simulated,
          upstreamStatus: status,
        },
        "Upstream SMS provider rejected or failed OTP dispatch",
      );
      res.status(status).json({
        error: {
          http_code: status,
          message: result.errorMessage || "Upstream SMS delivery failed",
        },
      });
      return;
    }

    logger.info(
      {
        phone: maskPhone(normalizedPhone),
        provider: result.provider,
        deliveryStatus: result.status,
        simulated: result.simulated,
        messageId: result.messageId,
      },
      "SMS OTP dispatched via configured provider (OTP suppressed from logs)",
    );

    res.status(200).json({});
  });

  return router;
}

export default createSmsHookRouter();
