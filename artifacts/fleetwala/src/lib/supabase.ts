import { useEffect, useState } from 'react';
import { liveGate } from './rules';
import { createClient, type Session, type SupabaseClient, type User } from '@supabase/supabase-js';

// Isomorphic environment resolution safe for both browser (Vite import.meta.env) and Node.js test runners (process.env)
const getEnvVar = (name: 'VITE_SUPABASE_URL' | 'VITE_SUPABASE_PUBLISHABLE_KEY' | 'VITE_ENABLE_LIVE' | 'BASE_URL'): string | undefined => {
  try {
    if (typeof import.meta !== 'undefined' && import.meta.env) {
      const val = import.meta.env[name];
      if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    }
  } catch {}
  try {
    if (typeof process !== 'undefined' && process.env) {
      const val = process.env[name];
      if (typeof val === 'string' && val.trim().length > 0) return val.trim();
    }
  } catch {}
  return undefined;
};

// Direct literals ensure Vite's AST static replacement plugin can substitute values in client builds
const rawUrl =
  (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_URL : undefined) ||
  getEnvVar('VITE_SUPABASE_URL');

const rawKey =
  (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY : undefined) ||
  getEnvVar('VITE_SUPABASE_PUBLISHABLE_KEY');

const rawLive =
  (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_ENABLE_LIVE : undefined) ||
  getEnvVar('VITE_ENABLE_LIVE');

const rawIsolatedOnly =
  (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.VITE_ISOLATED_LOCAL_ONLY : undefined) ||
  (typeof process !== 'undefined' && process.env ? process.env.VITE_ISOLATED_LOCAL_ONLY : undefined);

const isDevBuild = Boolean(typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV);

const url = rawUrl;
const key = rawKey;

const isolatedViolation =
  isDevBuild &&
  rawIsolatedOnly === 'true' &&
  (!url ||
    url.includes('jigbzsaaowtyaqhreplg') ||
    (!url.startsWith('http://127.0.0.1') && !url.startsWith('http://localhost')));

if (isolatedViolation) {
  throw new Error(
    `[ISOLATION GUARD] Refusing to connect dev environment to non-local Supabase URL (${url || 'unset'}) while VITE_ISOLATED_LOCAL_ONLY=true.`
  );
}

export const supabaseConfigured = Boolean(!isolatedViolation && url && key && !url.includes('YOUR-STAGING-PROJECT'));
export const liveRequested = rawLive === 'true';
/** Live mode only when explicitly enabled AND Supabase is configured. */
export const liveMode = liveRequested && supabaseConfigured;
/** Live portal data gate: fail-closed if requested without credentials. */
export const gate = liveGate({ enableFlag: liveRequested, supabaseConfigured });
/** Release safety gate: production builds must never fall back silently to non-live mode. */
const isProdBuild = (() => {
  try {
    return Boolean(typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.PROD);
  } catch {
    return false;
  }
})();
export const releaseMisconfigured = isProdBuild && (!liveRequested || !supabaseConfigured);

let client: SupabaseClient | null = null;
export function getSupabase(): SupabaseClient | null {
  if (!supabaseConfigured || !url || !key) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: {
        persistSession: true,
        detectSessionInUrl: true,
        autoRefreshToken: true,
        flowType: 'pkce',
      },
    });
  }
  return client;
}

export type AuthResult = { ok: true; user?: User; session?: Session } | { ok: false; error: string };
const notConfigured: AuthResult = {
  ok: false,
  error: 'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.',
};

function resolveAuthUiLang(explicitLang?: 'en' | 'hi'): 'en' | 'hi' {
  if (explicitLang === 'en' || explicitLang === 'hi') return explicitLang;
  try {
    if (typeof window !== 'undefined' && window.localStorage.getItem('fleetwala.lang.v2') === 'hi') {
      return 'hi';
    }
  } catch {}
  return 'en';
}

/**
 * Maps Supabase GoTrue raw error codes and messages into human-friendly, actionable feedback.
 * Prevents raw hook codes ("Unexpected status code returned from hook: 502/403") from reaching users.
 */
export function formatAuthError(
  error: { code?: string; message: string; status?: number } | string | null | undefined,
  explicitLang?: 'en' | 'hi',
): string {
  const uiLang = resolveAuthUiLang(explicitLang);
  if (!error) {
    return uiLang === 'hi'
      ? 'कुछ तकनीकी समस्या हुई। कृपया पुनः प्रयास करें।'
      : 'An unexpected error occurred. Please try again.';
  }
  const rawMsg = typeof error === 'string' ? error : error.message || '';
  const code = (typeof error === 'object' && error?.code ? error.code : '').toLowerCase();
  const status = typeof error === 'object' && error?.status ? error.status : 0;
  const lowerMsg = rawMsg.toLowerCase();

  // Pre-production tester allowlist rejection (hook 403)
  if (
    lowerMsg.includes('returned from hook: 403') ||
    lowerMsg.includes('hook: 403') ||
    lowerMsg.includes('approved tester') ||
    lowerMsg.includes('pre-production sms otp') ||
    lowerMsg.includes('controlled live sms testing')
  ) {
    return uiLang === 'hi'
      ? 'यह मोबाइल नंबर अभी प्री-प्रोडक्शन टेस्टिंग के लिए स्वीकृत नहीं है। कृपया अपना स्वीकृत मोबाइल नंबर उपयोग करें या Google अथवा ईमेल से साइन इन करें।'
      : 'This mobile number is not approved for pre-production testing yet. Please use your approved tester number or sign in with Google or Email.';
  }

  // SMS OTP resend cooldown
  if (
    code === 'over_sms_send_rate_limit' ||
    lowerMsg.includes('sms rate limit') ||
    lowerMsg.includes('wait before requesting another verification code') ||
    lowerMsg.includes('cooldown') ||
    (lowerMsg.includes('security purposes') && lowerMsg.includes('seconds'))
  ) {
    return uiLang === 'hi'
      ? 'कृपया नया OTP कोड मांगने से पहले 30 सेकंड प्रतीक्षा करें।'
      : 'Please wait 30 seconds before requesting another OTP code.';
  }

  // SMS OTP hourly / daily / cumulative quota limit (hook 429)
  if (
    lowerMsg.includes('returned from hook: 429') ||
    lowerMsg.includes('hook: 429') ||
    lowerMsg.includes('hourly otp limit') ||
    lowerMsg.includes('daily otp limit') ||
    lowerMsg.includes('budget') ||
    lowerMsg.includes('quota')
  ) {
    return uiLang === 'hi'
      ? 'OTP अनुरोध सीमा अभी समाप्त हो गई है। कृपया कुछ समय बाद पुनः प्रयास करें या Google अथवा ईमेल से साइन इन करें।'
      : 'OTP request limit reached for now. Please try again later or sign in with Google or Email.';
  }

  // Invalid Indian mobile number (hook 400 / GoTrue phone validation)
  if (
    lowerMsg.includes('returned from hook: 400') ||
    lowerMsg.includes('hook: 400') ||
    lowerMsg.includes('valid indian mobile') ||
    lowerMsg.includes('invalid phone') ||
    lowerMsg.includes('phone_not_allowed') ||
    lowerMsg.includes('unable to validate phone')
  ) {
    return uiLang === 'hi'
      ? 'कृपया 6, 7, 8 या 9 से शुरू होने वाला मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
      : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.';
  }

  // Network / timeout error while calling Auth or Hook
  if (
    lowerMsg.includes('failed to fetch') ||
    lowerMsg.includes('networkerror') ||
    lowerMsg.includes('network request failed') ||
    lowerMsg.includes('fetch failed') ||
    lowerMsg.includes('load failed') ||
    lowerMsg.includes('econnrefused') ||
    lowerMsg.includes('timed out')
  ) {
    return uiLang === 'hi'
      ? 'OTP सेवा से जुड़ने में नेटवर्क त्रुटि हुई। कृपया अपना इंटरनेट कनेक्शन जांचें और पुनः प्रयास करें।'
      : 'Network error while contacting the OTP service. Check your connection and try again.';
  }

  // SMS provider disabled or upstream hook send failure (502 / 503 / 504 / 500 or raw GoTrue hook error)
  if (
    code === 'sms_send_failed' ||
    code === 'otp_disabled' ||
    code === 'phone_provider_disabled' ||
    lowerMsg.includes('sms_send_failed') ||
    lowerMsg.includes('phone logins are disabled') ||
    lowerMsg.includes('returned from hook') ||
    lowerMsg.includes('upstream sms delivery') ||
    lowerMsg.includes('security controls unavailable')
  ) {
    return uiLang === 'hi'
      ? 'SMS डिलीवरी अभी अस्थायी रूप से उपलब्ध नहीं है। कृपया कुछ मिनट बाद पुनः प्रयास करें या Google अथवा ईमेल से साइन इन करें।'
      : 'SMS delivery is temporarily unavailable right now. Please try again in a few minutes or sign in with Google or Email.';
  }

  // Rate limiting (HTTP 429 / over_email_send_rate_limit)
  if (
    code === 'over_email_send_rate_limit' ||
    lowerMsg.includes('over_email_send_rate_limit') ||
    lowerMsg.includes('email rate limit') ||
    lowerMsg.includes('rate limit exceeded') ||
    status === 429
  ) {
    return 'Email confirmation rate limit reached (Supabase default permits 3–4 confirmation emails per hour). Please wait a few minutes before trying again, or configure Custom SMTP in your Supabase project dashboard.';
  }

  // OAuth provider not enabled
  if (
    code === 'provider_disabled' ||
    lowerMsg.includes('provider is not enabled') ||
    lowerMsg.includes('unsupported provider')
  ) {
    return 'This sign-in provider is not yet enabled in your Supabase project. Please use email registration or configure credentials in the Supabase dashboard.';
  }

  // Expired or invalid OTP
  if (
    code === 'otp_expired' ||
    lowerMsg.includes('token has expired') ||
    lowerMsg.includes('otp has expired')
  ) {
    return 'This OTP has expired. Please request a new 6-digit code.';
  }

  if (
    lowerMsg.includes('invalid otp') ||
    lowerMsg.includes('token is invalid') ||
    (lowerMsg.includes('token') && lowerMsg.includes('invalid'))
  ) {
    return 'Invalid 6-digit OTP. Please check the code and try again.';
  }

  if (code === 'phone_exists' || lowerMsg.includes('phone number already')) {
    return 'This mobile number is already linked to another FleetWala account. Sign in with that mobile number directly or verify a different number. Existing accounts are never merged automatically.';
  }

  if (lowerMsg.includes('verified indian mobile number required')) {
    return 'Please verify your 10-digit Indian mobile number via SMS OTP before performing this hiring action.';
  }

  if (lowerMsg.includes('pre-production access is currently restricted')) {
    return 'Pre-production access is currently restricted to approved reviewers.';
  }

  // User already exists
  if (
    lowerMsg.includes('user already registered') ||
    code === 'user_already_exists'
  ) {
    return 'An account with this email address already exists. Please sign in instead.';
  }

  // Invalid login credentials
  if (
    lowerMsg.includes('invalid login credentials') ||
    code === 'invalid_credentials'
  ) {
    return 'Invalid email or password. Please verify your credentials and try again.';
  }

  // Email not confirmed
  if (
    lowerMsg.includes('email not confirmed') ||
    code === 'email_not_confirmed'
  ) {
    return 'Please confirm your email address before signing in. Check your inbox and spam folder for the activation link.';
  }

  // Email format rejected by GoTrue
  if (
    code === 'email_address_invalid' ||
    (lowerMsg.includes('email address') && lowerMsg.includes('invalid'))
  ) {
    return 'Please enter a valid, deliverable email address (standard domain required).';
  }

  return rawMsg || 'Authentication request failed. Please try again.';
}

export { INDIAN_MOBILE, normalizeIndianPhone } from './rules';
import { normalizeIndianPhone } from './rules';

/** Get the configured redirect origin for OAuth and email confirmations */
export function getRedirectUrl(path: string = '/'): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const rawBase =
    (typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env.BASE_URL : undefined) ||
    getEnvVar('BASE_URL') ||
    '/';
  const base = rawBase.replace(/\/$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${base}${cleanPath}`;
}

/** Email + Password Sign In */
export async function signInWithEmail(email: string, password: string): Promise<AuthResult> {
  const c = getSupabase();
  if (!c) return notConfigured;
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) return { ok: false, error: formatAuthError(error) };
  return { ok: true, user: data.user, session: data.session };
}

/** Email + Password Registration with user metadata (role & name) */
export async function signUpWithEmail(
  email: string,
  password: string,
  role: 'worker' | 'employer',
  fullName?: string
): Promise<AuthResult> {
  const c = getSupabase();
  if (!c) return notConfigured;
  const redirect = getRedirectUrl(role === 'employer' ? '/employer' : '/');
  const { data, error } = await c.auth.signUp({
    email,
    password,
    options: {
      data: {
        role,
        full_name: fullName?.trim() || (role === 'worker' ? 'Worker' : 'Employer'),
      },
      emailRedirectTo: redirect,
    },
  });
  if (error) return { ok: false, error: formatAuthError(error) };
  return { ok: true, user: data.user ?? undefined, session: data.session ?? undefined };
}

/** Password Reset Request via Email */
export async function resetPasswordForEmail(email: string): Promise<AuthResult> {
  const c = getSupabase();
  if (!c) return notConfigured;
  const redirect = getRedirectUrl('/login?reset=true');
  const { error } = await c.auth.resetPasswordForEmail(email, {
    redirectTo: redirect,
  });
  if (error) return { ok: false, error: formatAuthError(error) };
  return { ok: true };
}

/** Update user password (used after password reset recovery) */
export async function updateUserPassword(newPassword: string): Promise<AuthResult> {
  const c = getSupabase();
  if (!c) return notConfigured;
  const { data, error } = await c.auth.updateUser({ password: newPassword });
  if (error) return { ok: false, error: formatAuthError(error) };
  return { ok: true, user: data.user };
}

/** OAuth Sign In via Google or GitHub */
export async function signInWithOAuth(provider: 'google' | 'github', targetRole: 'worker' | 'employer' = 'worker'): Promise<AuthResult> {
  const c = getSupabase();
  if (!c) return notConfigured;
  const redirect = getRedirectUrl(targetRole === 'employer' ? '/employer' : '/');
  const { error } = await c.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: redirect,
      queryParams: {
        access_type: 'offline',
        prompt: 'consent',
      },
    },
  });
  if (error) return { ok: false, error: formatAuthError(error) };
  return { ok: true };
}

export type AuthCapabilities = {
  phoneAuthEnabled: boolean;
  mode: 'connectotp_test' | 'connectotp_live_test' | 'connectotp_live' | 'msg91_hook' | 'local_test' | 'disabled';
  provider?: 'connectotp' | 'msg91' | 'local_test';
  simulated?: boolean;
  otpLength: number;
  resendCooldownSeconds: number;
};

const DEFAULT_DISABLED_CAPABILITIES: AuthCapabilities = {
  phoneAuthEnabled: false,
  mode: 'disabled',
  otpLength: 6,
  resendCooldownSeconds: 30,
};

function resolveApiBaseUrl(): string {
  const metaEnv = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : undefined;
  const procEnv = typeof process !== 'undefined' && process.env ? process.env : undefined;
  const configured = (
    (metaEnv?.VITE_API_BASE_URL as string | undefined) ||
    (metaEnv?.VITE_API_URL as string | undefined) ||
    procEnv?.VITE_API_BASE_URL ||
    procEnv?.VITE_API_URL
  )?.trim();
  if (configured) return configured.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location.hostname.endsWith('fleetwala.app')) {
    return 'https://api.fleetwala.app';
  }
  return '';
}

export async function fetchAuthCapabilities(): Promise<AuthCapabilities> {
  try {
    const base = resolveApiBaseUrl();
    const res = await fetch(`${base}/api/auth/capabilities`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return DEFAULT_DISABLED_CAPABILITIES;
    const data = (await res.json()) as Partial<AuthCapabilities>;
    const allowedModes: AuthCapabilities['mode'][] = [
      'connectotp_test',
      'connectotp_live_test',
      'connectotp_live',
      'msg91_hook',
      'local_test',
      'disabled',
    ];
    return {
      phoneAuthEnabled: Boolean(data.phoneAuthEnabled),
      mode: allowedModes.includes(data.mode as AuthCapabilities['mode'])
        ? (data.mode as AuthCapabilities['mode'])
        : 'disabled',
      provider: data.provider,
      simulated: Boolean(data.simulated),
      otpLength: typeof data.otpLength === 'number' && data.otpLength > 0 ? data.otpLength : 6,
      resendCooldownSeconds:
        typeof data.resendCooldownSeconds === 'number' && data.resendCooldownSeconds > 0
          ? data.resendCooldownSeconds
          : 30,
    };
  } catch {
    return DEFAULT_DISABLED_CAPABILITIES;
  }
}

/**
 * Mobile Phone OTP via Supabase Auth (`send_sms` Hook -> server SMS provider adapter).
 */
export async function sendPhoneOtp(
  phone: string,
  role?: 'worker' | 'employer',
  lang?: 'en' | 'hi',
): Promise<AuthResult> {
  const uiLang = resolveAuthUiLang(lang);
  const c = getSupabase();
  if (!c) return notConfigured;
  const e164 = normalizeIndianPhone(phone);
  if (!e164) {
    return {
      ok: false,
      error:
        uiLang === 'hi'
          ? 'कृपया 6, 7, 8 या 9 से शुरू होने वाला मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
          : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.',
    };
  }
  const { error } = await c.auth.signInWithOtp({
    phone: e164,
    options: {
      channel: 'sms',
      shouldCreateUser: true,
      data: role ? { role } : undefined,
    },
  });
  return error ? { ok: false, error: formatAuthError(error, uiLang) } : { ok: true };
}

export async function verifyPhoneOtp(phone: string, token: string, lang?: 'en' | 'hi'): Promise<AuthResult> {
  const uiLang = resolveAuthUiLang(lang);
  const c = getSupabase();
  if (!c) return notConfigured;
  const e164 = normalizeIndianPhone(phone);
  if (!e164) {
    return {
      ok: false,
      error:
        uiLang === 'hi'
          ? 'कृपया मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
          : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.',
    };
  }
  const cleanToken = token.replace(/\D/g, '');
  if (!/^\d{6}$/.test(cleanToken)) {
    return {
      ok: false,
      error: uiLang === 'hi' ? 'SMS में प्राप्त 6 अंकों का OTP दर्ज करें।' : 'Enter the 6-digit code sent by SMS.',
    };
  }
  const { data, error } = await c.auth.verifyOtp({
    phone: e164,
    token: cleanToken,
    type: 'sms',
  });
  if (error) return { ok: false, error: formatAuthError(error, uiLang) };
  return { ok: true, user: data.user ?? undefined, session: data.session ?? undefined };
}

/**
 * Link and verify an Indian mobile number on an already signed-in account
 * (e.g. a user who signed in with Google or Email first).
 */
export async function requestPhoneLinkOtp(phone: string, lang?: 'en' | 'hi'): Promise<AuthResult> {
  const uiLang = resolveAuthUiLang(lang);
  const c = getSupabase();
  if (!c) return notConfigured;
  const e164 = normalizeIndianPhone(phone);
  if (!e164) {
    return {
      ok: false,
      error:
        uiLang === 'hi'
          ? 'कृपया 6, 7, 8 या 9 से शुरू होने वाला मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
          : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.',
    };
  }
  const { error } = await c.auth.updateUser({ phone: e164 });
  return error ? { ok: false, error: formatAuthError(error, uiLang) } : { ok: true };
}

export async function verifyPhoneLinkOtp(phone: string, token: string, lang?: 'en' | 'hi'): Promise<AuthResult> {
  const uiLang = resolveAuthUiLang(lang);
  const c = getSupabase();
  if (!c) return notConfigured;
  const e164 = normalizeIndianPhone(phone);
  if (!e164) {
    return {
      ok: false,
      error:
        uiLang === 'hi'
          ? 'कृपया मान्य 10 अंकों का भारतीय मोबाइल नंबर दर्ज करें।'
          : 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8 or 9.',
    };
  }
  const cleanToken = token.replace(/\D/g, '');
  if (!/^\d{6}$/.test(cleanToken)) {
    return {
      ok: false,
      error: uiLang === 'hi' ? 'SMS में प्राप्त 6 अंकों का OTP दर्ज करें।' : 'Enter the 6-digit code sent by SMS.',
    };
  }
  const { data, error } = await c.auth.verifyOtp({
    phone: e164,
    token: cleanToken,
    type: 'phone_change',
  });
  if (error) return { ok: false, error: formatAuthError(error, uiLang) };
  return { ok: true, user: data.user ?? undefined, session: data.session ?? undefined };
}

/** Email Magic Link fallback */
export async function sendEmailMagicLink(email: string): Promise<AuthResult> {
  const c = getSupabase();
  if (!c) return notConfigured;
  const redirect = getRedirectUrl('/employer');
  const { error } = await c.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
  return error ? { ok: false, error: formatAuthError(error) } : { ok: true };
}

/** Sign Out */
export async function signOut(): Promise<AuthResult> {
  const c = getSupabase();
  if (!c) return notConfigured;
  const { error } = await c.auth.signOut();
  return error ? { ok: false, error: error.message } : { ok: true };
}

export type AuthStatus = 'initializing' | 'authenticated' | 'unauthenticated' | 'error';

/** Session Hook with resilient state machine & bounded timeout */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<AuthStatus>(supabaseConfigured ? 'initializing' : 'unauthenticated');
  const [ready, setReady] = useState(!supabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const c = getSupabase();
    if (!c) {
      setReady(true);
      setStatus('unauthenticated');
      return;
    }

    let isMounted = true;

    // Timeout guard: never hang on infinite loading screen
    const timeoutTimer = setTimeout(() => {
      if (isMounted) {
        setReady(true);
        setStatus('unauthenticated');
      }
    }, 4000);

    c.auth.getSession()
      .then(({ data, error }) => {
        if (!isMounted) return;
        clearTimeout(timeoutTimer);
        if (error) {
          console.warn('[Auth] getSession returned error:', error.message);
          setAuthError(error.message);
          setSession(null);
          setStatus('error');
        } else {
          setSession(data.session);
          setStatus(data.session ? 'authenticated' : 'unauthenticated');
        }
        setReady(true);
      })
      .catch((err) => {
        if (!isMounted) return;
        clearTimeout(timeoutTimer);
        console.warn('[Auth] getSession threw exception:', err);
        setAuthError(err instanceof Error ? err.message : String(err));
        setSession(null);
        setStatus('unauthenticated');
        setReady(true);
      });

    const { data: authSub } = c.auth.onAuthStateChange((_e, s) => {
      if (!isMounted) return;
      setSession(s);
      setStatus(s ? 'authenticated' : 'unauthenticated');
      setReady(true);
    });

    return () => {
      isMounted = false;
      clearTimeout(timeoutTimer);
      authSub?.subscription?.unsubscribe();
    };
  }, []);

  return { session, ready, status, authError, user: session?.user ?? null };
}
