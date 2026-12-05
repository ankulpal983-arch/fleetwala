# FleetWala V2 — Mobile Authentication & MSG91 Integration

## 1. Architecture Summary

Supabase Auth does not ship a native MSG91 SMS provider (`twilio`, `twilio_verify`, `messagebird`, `textlocal`, and `vonage` are the only built-in SMS drivers). FleetWala therefore integrates MSG91 through the **official Supabase Auth `send_sms` Hook**:

1. **Server Capability Flag (`GET /api/auth/capabilities`):**
   - Implemented in `artifacts/api-server/src/routes/sms-hook.ts` (`resolveAuthCapabilities`).
   - Returns `{ phoneAuthEnabled, mode, otpLength: 6, resendCooldownSeconds: 30 }`.
   - `mode` is `"msg91_hook"` when `ENABLE_PHONE_AUTH=true` and `MSG91_AUTH_KEY`, `MSG91_TEMPLATE_ID`, and `SUPABASE_AUTH_SMS_HOOK_SECRET` are configured; `"local_test"` in non-production when `LOCAL_TEST_SMS_ENABLED=true`; and `"disabled"` otherwise (fail-closed).
2. **Webhook Endpoint (`POST /api/auth/sms-hook`):**
   - Exact raw body preserved via `express.json({ limit: "100kb", verify })` in `artifacts/api-server/src/app.ts`.
   - Verifies Standard Webhooks HMAC-SHA256 signature (`webhook-id`, `webhook-timestamp`, `webhook-signature` `v1,<base64>`) against `SUPABASE_AUTH_SMS_HOOK_SECRET` with a 5-minute replay tolerance window.
   - Enforces Indian E.164 mobile format (`+91[6-9]\d{9}`), 30-second resend cooldown, 5 OTP requests/hour per phone, and 500 SMS/day global cost cap.
   - Never logs OTP values or full webhook secrets.
   - Dispatches via MSG91 Flow API (`https://control.msg91.com/api/v5/flow/`) using `MSG91_AUTH_KEY` and `MSG91_TEMPLATE_ID` (backend-only environment variables; zero `VITE_*` exposure).
3. **Frontend OTP UX:**
   - Reusable `MobileOtpForm` (`artifacts/fleetwala/src/components/mobile-otp-form.tsx`) supports `signin`, `signup` (carrying `worker` / `employer` role metadata), and `link` (`updateUser({ phone })` + `verifyOtp({ type: 'phone_change' })`).
   - Used in `LoginPage` (`artifacts/fleetwala/src/pages/auth/login.tsx`), `SignupPage` (`artifacts/fleetwala/src/pages/auth/signup.tsx`), and `SettingsPage` (`artifacts/fleetwala/src/pages/worker-more.tsx`).
   - Uses `InputOTP` (`autoComplete="one-time-code"`, paste support, auto-submit on 6 digits), 30s resend timer, change-number reset, and `formatAuthError` SMS mappings in `artifacts/fleetwala/src/lib/supabase.ts`.
   - Open-redirect protection (`sanitizeNextPath` in `artifacts/fleetwala/src/lib/rules.ts`) applied across `login.tsx`, `signup.tsx`, and `callback.tsx`.

## 2. Isolated Local Testing Setup

- `local-supabase/supabase/config.jsonc` configures `auth.sms.enabled: true`, `enable_confirmations: true`, `max_frequency: "30s"`, `hook.send_sms`, and `test_otp` test numbers (`919999000001` -> `123456`, `919999000002` -> `654321`, `919999000003` -> `112233`).
- `artifacts/api-server/.env.local` enables `ENABLE_PHONE_AUTH=true` and `LOCAL_TEST_SMS_ENABLED=true` locally without incurring SMS costs or touching hosted Supabase.
