import crypto from "node:crypto";
import { Router, type IRouter, type Request, type Response } from "express";
import { logger } from "../lib/logger";

const router: IRouter = Router();

const INDIAN_E164_RX = /^\+91[6-9]\d{9}$/;
const HOOK_MAX_AGE_SECONDS = 300;
const RESEND_COOLDOWN_MS = 30_000;
const PHONE_HOURLY_WINDOW_MS = 60 * 60 * 1000;
const MAX_SMS_PER_PHONE_PER_HOUR = Number(process.env.MAX_SMS_PER_PHONE_PER_HOUR) || 5;
const MAX_SMS_PER_DAY = Number(process.env.MAX_SMS_PER_DAY) || 500;

interface PhoneThrottleEntry {
  lastSentAt: number;
  timestamps: number[];
}

const phoneLimits = new Map<string, PhoneThrottleEntry>();
let dailyCounter = { day: new Date().toISOString().slice(0, 10), count: 0 };

function maskPhone(e164: string): string {
  if (e164.length < 6) return "***";
  return `${e164.slice(0, 3)}XXXXXX${e164.slice(-4)}`;
}

export function isMsg91Configured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.MSG91_AUTH_KEY?.trim() &&
      env.MSG91_TEMPLATE_ID?.trim() &&
      env.MSG91_SENDER_ID?.trim() &&
      env.SUPABASE_AUTH_SMS_HOOK_SECRET?.trim(),
  );
}

export function resolveAuthCapabilities(env: NodeJS.ProcessEnv = process.env) {
  const msg91Ready = isMsg91Configured(env);
  const localTestReady =
    env.NODE_ENV !== "production" && env.LOCAL_TEST_SMS_ENABLED === "true";
  const flagEnabled = env.ENABLE_PHONE_AUTH === "true";
  const phoneAuthEnabled = flagEnabled && (msg91Ready || localTestReady);

  return {
    phoneAuthEnabled,
    mode: !phoneAuthEnabled ? "disabled" : msg91Ready ? "msg91" : "local_test",
    otpLength: 6,
    resendCooldownSeconds: 30,
  } as const;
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

function checkAndRecordSmsRateLimit(e164: string, now = Date.now()): { ok: true } | { ok: false; retryAfterSec: number; reason: string } {
  const today = new Date(now).toISOString().slice(0, 10);
  if (dailyCounter.day !== today) {
    dailyCounter = { day: today, count: 0 };
  }
  if (dailyCounter.count >= MAX_SMS_PER_DAY) {
    return { ok: false, retryAfterSec: 3600, reason: "Daily SMS protection cap reached" };
  }

  const entry = phoneLimits.get(e164) ?? { lastSentAt: 0, timestamps: [] };
  if (entry.lastSentAt > 0 && now - entry.lastSentAt < RESEND_COOLDOWN_MS) {
    const retryAfterSec = Math.ceil((RESEND_COOLDOWN_MS - (now - entry.lastSentAt)) / 1000);
    return { ok: false, retryAfterSec, reason: "Please wait before requesting another OTP" };
  }

  const recent = entry.timestamps.filter((t) => now - t < PHONE_HOURLY_WINDOW_MS);
  if (recent.length >= MAX_SMS_PER_PHONE_PER_HOUR) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(60, Math.ceil((PHONE_HOURLY_WINDOW_MS - (now - oldest)) / 1000));
    return { ok: false, retryAfterSec, reason: "Hourly OTP limit reached for this number" };
  }

  recent.push(now);
  phoneLimits.set(e164, { lastSentAt: now, timestamps: recent });
  dailyCounter.count += 1;
  return { ok: true };
}

router.get("/auth/capabilities", (_req: Request, res: Response) => {
  res.json(resolveAuthCapabilities());
});

router.post("/auth/sms-hook", async (req: Request, res: Response) => {
  const hookSecret = process.env.SUPABASE_AUTH_SMS_HOOK_SECRET?.trim();
  const rawBody = (req as Request & { rawBody?: string }).rawBody ?? JSON.stringify(req.body ?? {});

  const verified = verifyStandardWebhookSignature({
    rawBody,
    webhookId: req.header("webhook-id"),
    webhookTimestamp: req.header("webhook-timestamp"),
    webhookSignature: req.header("webhook-signature"),
    secret: hookSecret,
  });

  if (!verified) {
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

  const limit = checkAndRecordSmsRateLimit(normalizedPhone);
  if (!limit.ok) {
    logger.warn({ phone: maskPhone(normalizedPhone), reason: limit.reason }, "SMS hook rate limit triggered");
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    res.status(429).json({ error: { http_code: 429, message: limit.reason } });
    return;
  }

  const caps = resolveAuthCapabilities();
  if (!caps.phoneAuthEnabled) {
    res.status(503).json({ error: { http_code: 503, message: "SMS provider not enabled" } });
    return;
  }

  if (caps.mode === "local_test") {
    logger.info({ phone: maskPhone(normalizedPhone), mode: "local_test" }, "Local test SMS hook accepted (OTP suppressed from logs)");
    res.status(200).json({});
    return;
  }

  // Dispatch via MSG91 DLT Flow API without ever logging OTP or authkey
  const authKey = process.env.MSG91_AUTH_KEY!.trim();
  const templateId = process.env.MSG91_TEMPLATE_ID!.trim();
  const senderId = process.env.MSG91_SENDER_ID!.trim();
  const otpVarName = process.env.MSG91_OTP_VAR?.trim() || "otp";

  try {
    const mobileDigits = normalizedPhone.replace(/^\+/, "");
    const payload = {
      template_id: templateId,
      sender: senderId,
      short_url: "0",
      recipients: [
        {
          mobiles: mobileDigits,
          [otpVarName]: otp,
        },
      ],
    };

    const msg91Resp = await fetch("https://control.msg91.com/api/v5/flow/", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authkey: authKey,
      },
      body: JSON.stringify(payload),
    });

    if (!msg91Resp.ok) {
      logger.error({ phone: maskPhone(normalizedPhone), status: msg91Resp.status }, "MSG91 SMS dispatch returned non-2xx");
      res.status(502).json({ error: { http_code: 502, message: "Upstream SMS delivery failed" } });
      return;
    }

    logger.info({ phone: maskPhone(normalizedPhone), provider: "msg91" }, "MSG91 OTP dispatch accepted");
    res.status(200).json({});
  } catch (err) {
    logger.error({ phone: maskPhone(normalizedPhone), err: err instanceof Error ? err.message : "unknown" }, "MSG91 request failed");
    res.status(502).json({ error: { http_code: 502, message: "SMS provider connection failed" } });
  }
});

export default router;
