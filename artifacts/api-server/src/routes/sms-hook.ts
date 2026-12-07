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
import {
  defaultPostgresSmsSecurityStore,
  type SmsSecurityStore,
} from "../lib/sms-security-store";

const INDIAN_E164_RX = /^\+91[6-9]\d{9}$/;
const HOOK_MAX_AGE_SECONDS = 300;
const DEFAULT_COOLDOWN_SECONDS = 30;
const DEFAULT_MAX_PER_PHONE_HOUR = 5;
const DEFAULT_MAX_PER_PHONE_DAY = 10;
const DEFAULT_MAX_DAILY_GLOBAL = 20;
const DEFAULT_LIVE_TEST_MAX_TOTAL = 3;

export type AuthSmsMode =
  | "connectotp_test"
  | "connectotp_live_test"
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

function positiveIntEnv(raw: string | undefined, fallback: number): number {
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function optionalPositiveIntEnv(raw: string | undefined): number | null {
  if (!raw || raw.trim().length === 0) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * Resolves server-side phone auth capabilities without exposing secrets,
 * allowed test phone numbers, or credit counters.
 */
export function resolveAuthCapabilities(env: NodeJS.ProcessEnv = process.env): AuthCapabilitiesPayload {
  const provider = resolveSelectedSmsProvider(env);
  const flagEnabled = env.ENABLE_PHONE_AUTH === "true";
  const hasHookSecret = Boolean(env.SUPABASE_AUTH_SMS_HOOK_SECRET?.trim());
  const cooldownSec = positiveIntEnv(env.SMS_RESEND_COOLDOWN_SECONDS, DEFAULT_COOLDOWN_SECONDS);

  if (!flagEnabled) {
    return {
      phoneAuthEnabled: false,
      mode: "disabled",
      provider,
      simulated: false,
      otpLength: 6,
      resendCooldownSeconds: cooldownSec,
    };
  }

  // Strictly block simulated/local test SMS flags or fixed test OTP markers in production
  const isProd = env.NODE_ENV === "production";
  if (
    isProd &&
    (env.LOCAL_TEST_SMS_ENABLED === "true" ||
      env.GOTRUE_SMS_TEST_OTP?.trim() ||
      env.ENABLE_CONTROLLED_LIVE_SMS_TEST === "true" ||
      env.CONNECTOTP_MODE?.trim().toLowerCase() === "live_test")
  ) {
    return {
      phoneAuthEnabled: false,
      mode: "disabled",
      provider,
      simulated: false,
      otpLength: 6,
      resendCooldownSeconds: cooldownSec,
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
        resendCooldownSeconds: cooldownSec,
      };
    }

    const mode: AuthSmsMode =
      check.mode === "test"
        ? "connectotp_test"
        : check.mode === "live_test"
          ? "connectotp_live_test"
          : "connectotp_live";

    return {
      phoneAuthEnabled: true,
      mode,
      provider: "connectotp",
      simulated: check.mode === "test",
      otpLength: 6,
      resendCooldownSeconds: cooldownSec,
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
      resendCooldownSeconds: cooldownSec,
    };
  }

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
    resendCooldownSeconds: cooldownSec,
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
  securityStore?: SmsSecurityStore;
}

export function createSmsHookRouter(options: CreateSmsHookRouterOptions = {}): IRouter {
  const router: IRouter = Router();
  const getEnv = options.getEnv ?? (() => process.env);
  const nowFn = options.nowFn ?? (() => Date.now());
  const securityStore = options.securityStore ?? defaultPostgresSmsSecurityStore;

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
      res.status(503).json({ error: { http_code: 503, message: "SMS authentication service is not enabled" } });
      return;
    }

    // Controlled Live SMS Testing allowlist check BEFORE consuming any quota or credit
    const isLiveTestMode = caps.mode === "connectotp_live_test";
    if (isLiveTestMode) {
      const allowedPhone = env.LIVE_SMS_TEST_ALLOWED_PHONE?.trim() || "";
      if (!INDIAN_E164_RX.test(allowedPhone) || normalizedPhone !== allowedPhone) {
        logger.warn(
          { phone: maskPhone(normalizedPhone), mode: caps.mode },
          "Blocked unauthorized mobile number in controlled live SMS testing mode",
        );
        res.status(403).json({
          error: {
            http_code: 403,
            message: "This mobile number is not authorized for controlled live SMS testing",
          },
        });
        return;
      }
    }

    // Controlled Pre-Production SMS allowlist check BEFORE consuming any quota or credit
    const envAllowlist = new Set(
      (env.PREPRODUCTION_ALLOWED_PHONES ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter((value) => INDIAN_E164_RX.test(value)),
    );
    const envAllowlistOnly = env.PREPRODUCTION_SMS_ALLOWLIST_ONLY === "true";
    let dbAllowlist: { restricted: boolean; allowed: boolean } | null = null;
    if (securityStore.checkPreproductionSmsAllowlist) {
      try {
        dbAllowlist = await securityStore.checkPreproductionSmsAllowlist(normalizedPhone);
      } catch (err) {
        logger.error(
          { err, phone: maskPhone(normalizedPhone) },
          "Pre-production SMS allowlist lookup unavailable; failing closed",
        );
        res.status(503).json({
          error: {
            http_code: 503,
            message: "Pre-production SMS allowlist verification is temporarily unavailable.",
          },
        });
        return;
      }
    }

    const preprodRestricted = Boolean(dbAllowlist?.restricted) || envAllowlistOnly;
    const preprodAllowed = Boolean(dbAllowlist?.allowed) || envAllowlist.has(normalizedPhone);
    if (preprodRestricted && !preprodAllowed) {
      logger.warn(
        { phone: maskPhone(normalizedPhone), mode: caps.mode },
        "Blocked SMS OTP dispatch for non-allowlisted mobile in pre-production restricted mode",
      );
      res.status(403).json({
        error: {
          http_code: 403,
          message: "Pre-production SMS OTP is restricted to approved tester mobile numbers.",
        },
      });
      return;
    }

    const cooldownSeconds = positiveIntEnv(env.SMS_RESEND_COOLDOWN_SECONDS, DEFAULT_COOLDOWN_SECONDS);
    const maxPerPhoneHour = positiveIntEnv(env.MAX_SMS_PER_PHONE_PER_HOUR, DEFAULT_MAX_PER_PHONE_HOUR);
    const maxPerPhoneDay = positiveIntEnv(env.MAX_SMS_PER_PHONE_PER_DAY, DEFAULT_MAX_PER_PHONE_DAY);
    const maxDailyGlobal = positiveIntEnv(env.MAX_SMS_PER_DAY, DEFAULT_MAX_DAILY_GLOBAL);
    const liveTestMaxTotal = positiveIntEnv(env.LIVE_SMS_TEST_MAX_TOTAL, DEFAULT_LIVE_TEST_MAX_TOTAL);
    const preprodMaxTotal = optionalPositiveIntEnv(env.PREPRODUCTION_SMS_MAX_TOTAL);

    let reservation;
    try {
      reservation = await securityStore.reserveSlot({
        webhookId,
        phone: normalizedPhone,
        provider: caps.provider,
        mode: caps.mode,
        simulated: caps.simulated,
        cooldownSeconds,
        maxPerPhoneHour,
        maxPerPhoneDay,
        maxDailyGlobal,
        isLiveTestMode,
        liveTestMaxTotal,
        preprodMaxTotal,
        nowMs,
      });
    } catch (err) {
      // Fail closed cleanly if persistent Postgres security store is unreachable
      logger.error(
        {
          phone: maskPhone(normalizedPhone),
          err: err instanceof Error ? err.message : "store_error",
        },
        "Persistent SMS security store unavailable; failing closed",
      );
      res.status(503).json({
        error: { http_code: 503, message: "SMS security controls unavailable; request rejected" },
      });
      return;
    }

    if (!reservation.allowed) {
      if (reservation.retryAfterSec > 0) {
        res.setHeader("Retry-After", String(reservation.retryAfterSec));
      }
      logger.warn(
        {
          phone: maskPhone(normalizedPhone),
          webhookId,
          decision: reservation.decision,
          httpStatus: reservation.httpStatus,
        },
        "SMS hook rejected by persistent replay/rate-limit guard",
      );
      res.status(reservation.httpStatus).json({
        error: {
          http_code: reservation.httpStatus,
          message: reservation.reason || "SMS request blocked by rate or replay controls",
        },
      });
      return;
    }

    if (caps.mode === "local_test") {
      await securityStore
        .finalizeEvent({
          webhookId,
          decision: "local_test",
          creditConsumed: false,
          httpStatus: 200,
        })
        .catch(() => undefined);

      logger.info(
        { phone: maskPhone(normalizedPhone), provider: "local_test", status: "local_test" },
        "Local offline SMS hook accepted (OTP suppressed from logs)",
      );
      res.status(200).json({});
      return;
    }

    // Strict single-attempt dispatch via selected provider (ZERO automatic retries or paid fallback)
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

    // Conservatively count ambiguous timeouts toward live credit consumption so retries never bypass budget
    const creditConsumed = !caps.simulated && (result.ok || result.status === "timeout");

    await securityStore
      .finalizeEvent({
        webhookId,
        decision: result.status,
        creditConsumed,
        providerMessageId: result.messageId,
        httpStatus: result.httpStatus ?? (result.ok ? 200 : 502),
      })
      .catch((err) => {
        logger.error(
          { webhookId, err: err instanceof Error ? err.message : "finalize_error" },
          "Failed to finalize persistent SMS webhook event status",
        );
      });

    if (!result.ok) {
      const status = result.httpStatus ?? 502;
      const sanitizedProviderError = result.errorMessage
        ? result.errorMessage.replace(/Bearer\s+\S+/gi, "Bearer [REDACTED]").slice(0, 200)
        : undefined;
      logger.error(
        {
          phone: maskPhone(normalizedPhone),
          provider: result.provider,
          deliveryStatus: result.status,
          simulated: result.simulated,
          upstreamStatus: status,
          providerHttpStatus: result.upstreamStatusCode,
          providerError: sanitizedProviderError,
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
        mode: caps.mode,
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
