export type SmsProviderId = "connectotp" | "msg91" | "local_test";

export type SmsDispatchStatus =
  | "accepted"
  | "queued"
  | "delivered"
  | "simulated"
  | "local_test"
  | "rejected"
  | "timeout"
  | "error";

export interface SmsDispatchResult {
  ok: boolean;
  provider: SmsProviderId;
  status: SmsDispatchStatus;
  simulated: boolean;
  messageId?: string;
  httpStatus?: number;
  upstreamStatusCode?: number;
  errorMessage?: string;
}

export interface ConnectOtpPayload {
  phone: string;
  code: string;
  valid_minutes: number;
}

export type FetchLike = typeof fetch;

export const CONNECTOTP_ENDPOINT = "https://api.connectotp.com/v1/otp";
export const DEFAULT_CONNECTOTP_VALID_MINUTES = 10;
export const DEFAULT_PROVIDER_TIMEOUT_MS = 8000;
const SINGLE_INDIAN_E164_RX = /^\+91[6-9]\d{9}$/;
const VALID_CONNECTOTP_KEY_FORMAT_RX = /^sk_(?:test|live)_[A-Za-z0-9_-]{8,}$/;
const UI_PASTE_ARTIFACT_SUFFIX_RX = /(?:CopyDone|DoneCopy)$/i;

export function isConnectOtpTestKey(secretKey?: string | null): boolean {
  return Boolean(secretKey && secretKey.trim().startsWith("sk_test_"));
}

export function isConnectOtpLiveKey(secretKey?: string | null): boolean {
  return Boolean(secretKey && secretKey.trim().startsWith("sk_live_"));
}

export function isHostedSupabaseUrl(supabaseUrl?: string | null): boolean {
  if (!supabaseUrl) return false;
  const trimmed = supabaseUrl.trim().toLowerCase();
  if (!trimmed) return false;
  return (
    trimmed.includes("jigbzsaaowtyaqhreplg") ||
    trimmed.includes(".supabase.co") ||
    trimmed.includes(".supabase.in")
  );
}

export function resolveSelectedSmsProvider(env: NodeJS.ProcessEnv = process.env): SmsProviderId {
  const raw = env.SMS_PROVIDER?.trim().toLowerCase();
  if (raw === "msg91") return "msg91";
  if (raw === "local_test") return "local_test";
  if (raw === "connectotp") return "connectotp";
  // Default preferred provider is connectotp when explicitly enabled or unconfigured
  return "connectotp";
}

export function validateConnectOtpKeyForEnv(
  env: NodeJS.ProcessEnv = process.env,
): { ok: true; mode: "test" | "live" | "live_test"; key: string; allowedPhone?: string } | { ok: false; reason: string } {
  const key = env.CONNECTOTP_SECRET_KEY?.trim() || "";
  if (!key) {
    return { ok: false, reason: "CONNECTOTP_SECRET_KEY is not configured" };
  }

  const isProd = env.NODE_ENV === "production";
  const isTestKey = isConnectOtpTestKey(key);
  const isLiveKey = isConnectOtpLiveKey(key);
  const configuredMode = env.CONNECTOTP_MODE?.trim().toLowerCase();

  if (!isTestKey && !isLiveKey) {
    return { ok: false, reason: "CONNECTOTP_SECRET_KEY must start with sk_test_ or sk_live_" };
  }

  if (!VALID_CONNECTOTP_KEY_FORMAT_RX.test(key) || UI_PASTE_ARTIFACT_SUFFIX_RX.test(key)) {
    return {
      ok: false,
      reason: "CONNECTOTP_SECRET_KEY format is invalid (contains trailing UI copy artifact or unexpected characters)",
    };
  }

  if (isTestKey) {
    if (isProd) {
      return { ok: false, reason: "ConnectOTP sk_test_ keys are rejected in production" };
    }
    if (isHostedSupabaseUrl(env.SUPABASE_URL)) {
      return { ok: false, reason: "ConnectOTP sk_test_ keys cannot be used with hosted Supabase" };
    }
    if (configuredMode === "live" || configuredMode === "live_test") {
      return { ok: false, reason: `CONNECTOTP_MODE=${configuredMode} cannot be used with an sk_test_ key` };
    }
    if (env.ALLOW_SIMULATED_SMS_TEST_MODE !== "true" && configuredMode !== "test") {
      return { ok: false, reason: "Simulated ConnectOTP test mode requires explicit test-mode opt-in" };
    }
    return { ok: true, mode: "test", key };
  }

  // Live key (sk_live_...)
  if (configuredMode === "test") {
    return { ok: false, reason: "CONNECTOTP_MODE=test cannot be combined with an sk_live_ key" };
  }

  if (configuredMode === "live_test" || env.ENABLE_CONTROLLED_LIVE_SMS_TEST === "true") {
    if (isProd) {
      return { ok: false, reason: "Controlled local live SMS testing mode cannot operate in production" };
    }
    if (isHostedSupabaseUrl(env.SUPABASE_URL)) {
      return { ok: false, reason: "Controlled local live SMS testing mode can only run against local Supabase" };
    }
    if (env.ENABLE_CONTROLLED_LIVE_SMS_TEST !== "true" || configuredMode !== "live_test") {
      return { ok: false, reason: "Controlled live SMS testing requires both CONNECTOTP_MODE=live_test and ENABLE_CONTROLLED_LIVE_SMS_TEST=true" };
    }
    const allowedPhone = env.LIVE_SMS_TEST_ALLOWED_PHONE?.trim() || "";
    if (!SINGLE_INDIAN_E164_RX.test(allowedPhone)) {
      return { ok: false, reason: "Controlled live SMS testing requires exactly one valid E.164 LIVE_SMS_TEST_ALLOWED_PHONE (+91...)" };
    }
    return { ok: true, mode: "live_test", key, allowedPhone };
  }

  if (!isProd) {
    return {
      ok: false,
      reason: "ConnectOTP sk_live_ keys are blocked in local development unless explicitly authorized via controlled live_test mode",
    };
  }

  if (env.ALLOW_SIMULATED_SMS_TEST_MODE === "true") {
    return { ok: false, reason: "ALLOW_SIMULATED_SMS_TEST_MODE must be false in production live mode" };
  }

  return { ok: true, mode: "live", key };
}

function resolveValidMinutes(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number(env.CONNECTOTP_VALID_MINUTES);
  if (Number.isInteger(parsed) && parsed >= 1 && parsed <= 60) {
    return parsed;
  }
  return DEFAULT_CONNECTOTP_VALID_MINUTES;
}

function resolveTimeoutMs(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number(env.SMS_PROVIDER_TIMEOUT_MS);
  if (Number.isInteger(parsed) && parsed >= 500 && parsed <= 30_000) {
    return parsed;
  }
  return DEFAULT_PROVIDER_TIMEOUT_MS;
}

function mapConnectOtpStatus(rawStatus: unknown, simulated: boolean): SmsDispatchStatus {
  if (simulated) return "simulated";
  const normalized = typeof rawStatus === "string" ? rawStatus.trim().toLowerCase() : "";
  if (normalized === "delivered") return "delivered";
  if (normalized === "queued") return "queued";
  return "accepted";
}

export async function dispatchViaConnectOtp(opts: {
  phone: string;
  otp: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
}): Promise<SmsDispatchResult> {
  const env = opts.env ?? process.env;
  const validation = validateConnectOtpKeyForEnv(env);
  if (!validation.ok) {
    return {
      ok: false,
      provider: "connectotp",
      status: "rejected",
      simulated: false,
      httpStatus: 503,
      errorMessage: validation.reason,
    };
  }

  const fetchFn = opts.fetchImpl ?? fetch;
  const timeoutMs = resolveTimeoutMs(env);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const payload: ConnectOtpPayload = {
    phone: opts.phone,
    code: opts.otp,
    valid_minutes: resolveValidMinutes(env),
  };

  try {
    const response = await fetchFn(CONNECTOTP_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${validation.key}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let parsed: Record<string, unknown> | null = null;
    try {
      const text = await response.text();
      if (text) {
        parsed = JSON.parse(text) as Record<string, unknown>;
      }
    } catch {
      parsed = null;
    }

    if (!response.ok) {
      const upstreamMsg =
        typeof parsed?.message === "string"
          ? parsed.message
          : typeof parsed?.error === "string"
            ? parsed.error
            : `ConnectOTP returned HTTP ${response.status}`;

      return {
        ok: false,
        provider: "connectotp",
        status: "rejected",
        simulated: validation.mode === "test",
        httpStatus: response.status === 429 ? 429 : 502,
        upstreamStatusCode: response.status,
        errorMessage: upstreamMsg,
      };
    }

    const simulated = Boolean(parsed?.simulated) || validation.mode === "test";
    const status = mapConnectOtpStatus(parsed?.status, simulated);
    const messageId = typeof parsed?.id === "string" ? parsed.id : undefined;

    return {
      ok: true,
      provider: "connectotp",
      status,
      simulated,
      messageId,
      httpStatus: response.status,
      upstreamStatusCode: response.status,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      provider: "connectotp",
      status: isAbort ? "timeout" : "error",
      simulated: validation.mode === "test",
      httpStatus: isAbort ? 504 : 502,
      errorMessage: isAbort ? "ConnectOTP request timed out" : "ConnectOTP network failure",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export function isMsg91Configured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(
    env.MSG91_AUTH_KEY?.trim() &&
      env.MSG91_TEMPLATE_ID?.trim() &&
      env.MSG91_SENDER_ID?.trim() &&
      env.SUPABASE_AUTH_SMS_HOOK_SECRET?.trim(),
  );
}

export async function dispatchViaMsg91(opts: {
  phone: string;
  otp: string;
  env?: NodeJS.ProcessEnv;
  fetchImpl?: FetchLike;
}): Promise<SmsDispatchResult> {
  const env = opts.env ?? process.env;
  if (!isMsg91Configured(env)) {
    return {
      ok: false,
      provider: "msg91",
      status: "rejected",
      simulated: false,
      httpStatus: 503,
      errorMessage: "MSG91 provider credentials are not configured",
    };
  }

  const fetchFn = opts.fetchImpl ?? fetch;
  const timeoutMs = resolveTimeoutMs(env);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const authKey = env.MSG91_AUTH_KEY!.trim();
  const templateId = env.MSG91_TEMPLATE_ID!.trim();
  const senderId = env.MSG91_SENDER_ID!.trim();
  const otpVarName = env.MSG91_OTP_VAR?.trim() || "otp";
  const mobileDigits = opts.phone.replace(/^\+/, "");

  try {
    const response = await fetchFn("https://control.msg91.com/api/v5/flow/", {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        authkey: authKey,
      },
      body: JSON.stringify({
        template_id: templateId,
        sender: senderId,
        short_url: "0",
        recipients: [{ mobiles: mobileDigits, [otpVarName]: opts.otp }],
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return {
        ok: false,
        provider: "msg91",
        status: "rejected",
        simulated: false,
        httpStatus: response.status === 429 ? 429 : 502,
        errorMessage: `MSG91 returned HTTP ${response.status}`,
      };
    }

    return {
      ok: true,
      provider: "msg91",
      status: "accepted",
      simulated: false,
      httpStatus: response.status,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      provider: "msg91",
      status: isAbort ? "timeout" : "error",
      simulated: false,
      httpStatus: isAbort ? 504 : 502,
      errorMessage: isAbort ? "MSG91 request timed out" : "MSG91 network failure",
    };
  } finally {
    clearTimeout(timeoutId);
  }
}
