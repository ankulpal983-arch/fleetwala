# FleetWala V2 — Hosted Environment, Authentication & Owner Cutover Configuration

This document specifies exact environment variables, OAuth/SMTP/Hook settings, and the ordered **Owner Manual Cutover Checklist** for bringing FleetWala V2 online in **private pre-production mode** without exposing public signup/SMS credits or losing V1 data.

---

## 1. Platform Environment Configuration Reference

### 1.1 Vercel (`fleetwala.app` — Frontend Vite SPA)
Verified in [vercel.json](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/vercel.json) and [supabase.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/supabase.ts):
- **Framework / Build Commands:**
  - Install: `corepack pnpm install --frozen-lockfile`
  - Build: `pnpm --filter @workspace/fleetwala run build`
  - Output: `artifacts/fleetwala/dist/public`
- **Required Environment Variables (Vercel Project Settings -> Environment Variables):**
  - `VITE_ENABLE_LIVE=true` *(Required — production builds fail closed to `<LiveSetup />` if false/unset)*
  - `VITE_SUPABASE_URL=https://jigbzsaaowtyaqhreplg.supabase.co` *(or dedicated staging project URL if Option B below is chosen)*
  - `VITE_SUPABASE_PUBLISHABLE_KEY=<project_anon_publishable_key>`
  - `VITE_API_BASE_URL=https://api.fleetwala.app` *(Ensures both `fleetwala.app` and `*.vercel.app` preview URLs resolve `/api/auth/capabilities` cleanly)*
  - **CRITICAL:** Never define `VITE_ISOLATED_LOCAL_ONLY=true` in Vercel, and never place `CONNECTOTP_SECRET_KEY`, `DATABASE_URL`, or webhook secrets in any `VITE_*` variable.

### 1.2 Render (`api.fleetwala.app` — Express 5 API Server)
Verified in [render.yaml](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/render.yaml), [app.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/app.ts), [sms-provider.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/lib/sms-provider.ts), [sms-hook.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/routes/sms-hook.ts), and [sms-security-store.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/lib/sms-security-store.ts):
- **Build & Start Commands:**
  - Build: `corepack enable && corepack pnpm install --frozen-lockfile && corepack pnpm --filter @workspace/api-server run build`
  - Start: `corepack pnpm --filter @workspace/api-server run start`
  - Health Check: `/api/healthz`
- **Required Environment Variables (Render Secret Environment):**
  - `NODE_VERSION=22.22.2`
  - `NODE_ENV=production`
  - `PORT=5000`
  - `CORS_ORIGIN=https://fleetwala.app,https://www.fleetwala.app` *(If testing on a Vercel Preview `https://<preview>.vercel.app`, append it comma-separated because [app.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/app.ts) enforces an exact origin match)*
  - `SUPABASE_URL=https://jigbzsaaowtyaqhreplg.supabase.co`
  - `DATABASE_URL=<hosted_postgres_connection_string_with_ssl>` *(Required — [sms-security-store.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/lib/sms-security-store.ts) uses PostgreSQL for atomic rate limits, replay checks, and `is_sms_phone_allowlisted`; if unreachable, SMS hook fails closed with `503`)*
  - `ENABLE_PHONE_AUTH=true`
  - `SMS_PROVIDER=connectotp`
  - `CONNECTOTP_MODE=live` *(Never `sk_test_` and never `live_test` in production; enforced by [sms-provider.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/lib/sms-provider.ts))*
  - `CONNECTOTP_SECRET_KEY=sk_live_<owner_live_key>`
  - `ALLOW_SIMULATED_SMS_TEST_MODE=false`
  - `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`
  - `LOCAL_TEST_SMS_ENABLED=false`
  - `CONNECTOTP_VALID_MINUTES=10`
  - `SUPABASE_AUTH_SMS_HOOK_SECRET=v1,whsec_<exact_secret_from_supabase_send_sms_hook>`
  - `PREPRODUCTION_SMS_ALLOWLIST_ONLY=true`
  - `PREPRODUCTION_ALLOWED_PHONES=+91<owner_authorized_10digit_mobile>` *(Defense-in-depth at Express layer alongside Migration `032` Postgres `is_sms_phone_allowlisted`)*
  - `SMS_RESEND_COOLDOWN_SECONDS=30`
  - `MAX_SMS_PER_PHONE_PER_HOUR=5`
  - `MAX_SMS_PER_PHONE_PER_DAY=10`
  - `MAX_SMS_PER_DAY=20` *(Conservative initial cap matching trial credit balance; raise only after upgrading ConnectOTP balance)*
  - `SMS_PROVIDER_TIMEOUT_MS=8000`

### 1.3 Hosted Supabase Auth, Redirects, Google OAuth & Custom SMTP
1. **Authentication -> URL Configuration:**
   - **Site URL:** `https://fleetwala.app`
   - **Redirect URLs:**
     - `https://fleetwala.app/auth/callback`
     - `https://www.fleetwala.app/auth/callback`
     - *(If preview testing)* `https://*.vercel.app/auth/callback`
     - *(Keep local dev)* `http://localhost:3000/auth/callback`
2. **Authentication -> Providers -> Phone:**
   - Set **Enable Phone provider** = `ON` (only **after** Render API + Send SMS Hook + `PREPRODUCTION_SMS_ALLOWLIST_ONLY=true` are active).
3. **Authentication -> Hooks -> Send SMS Hook:**
   - Enable `HTTP` hook pointing to `https://api.fleetwala.app/api/auth/sms-hook`
   - Copy generated `v1,whsec_...` secret directly into Render `SUPABASE_AUTH_SMS_HOOK_SECRET`.
4. **Authentication -> Providers -> Google (Already Active — Keep Intact):**
   - Preserve existing Google OAuth Client ID & Secret in Google Cloud Console (`https://jigbzsaaowtyaqhreplg.supabase.co/auth/v1/callback`). No DNS change required.
5. **Authentication -> SMTP Settings (Before General Beta/Launch):**
   - Configure custom transactional SMTP (Resend/Postmark/SES) instead of Supabase's default 3–4 email/hr built-in rate limit; until enabled, restrict email testing to allowlisted testers.

---

## 2. Consolidated Owner Manual Execution Checklist (Exact Safe Order)

> Execute in this exact sequence so live V1 is never half-migrated, zero unauthorized users access data, and zero live SMS credits are wasted.

*(Optional Isolation Choice: If you want public V1 on `https://fleetwala.app` to remain untouched for open traffic while testing V2 privately, apply Steps 2–3 to a separate Supabase project such as resuming `erokaspdlezixiqnlhav` or creating a new staging project + Render staging service + Vercel Preview on `fleetwala-v2-delivery-rebuild`. Otherwise, follow the direct cutover below to convert `fleetwala.app` + `jigbzsaaowtyaqhreplg` into **private V2 pre-production**.)*

1. **Step 1 — Verify GitHub Release State (`Repository`):**
   - Confirm `origin/fleetwala-v2-delivery-rebuild` is pushed at the latest hardening commit and tag. Leave `main` untouched until final V2 production launch sign-off.
2. **Step 2 — Deploy Render Backend (`api.fleetwala.app`):**
   - Switch Render branch for `fleetwala-api` to `fleetwala-v2-delivery-rebuild`.
   - Set all env vars in Section 1.2 (`CONNECTOTP_MODE=live`, `CONNECTOTP_SECRET_KEY=sk_live_...`, `DATABASE_URL`, `PREPRODUCTION_SMS_ALLOWLIST_ONLY=true`, `PREPRODUCTION_ALLOWED_PHONES=+91...`).
   - Trigger deploy and verify `GET https://api.fleetwala.app/api/healthz` -> `200` and `GET https://api.fleetwala.app/api/auth/capabilities` -> `{"phoneAuthEnabled":true,"mode":"connectotp_live","provider":"connectotp","simulated":false,"otpLength":6,"resendCooldownSeconds":30}`.
3. **Step 3 — Apply V2 Migrations & Lock Pre-Production Access (`Supabase SQL / CLI`):**
   - Run migrations `028` -> `029` -> `030` -> `031` -> `032` in exact order on `jigbzsaaowtyaqhreplg` (using `npx supabase db push` or Supabase Dashboard SQL Editor if `auth.users` trigger ownership requires dashboard SQL).
   - **Immediately** activate restricted pre-production mode & allowlist owner/reviewer accounts:
     ```sql
     select public.admin_set_preproduction_mode(true, 'Controlled online V2 pre-production');
     select public.admin_upsert_preproduction_allowlist(
       p_email := '<OWNER_REVIEWER_EMAIL>',
       p_phone := '+91<OWNER_10_DIGIT_MOBILE>',
       p_role_hint := 'reviewer',
       p_note := 'Owner pre-production tester'
     );
     ```
   - Verify `select * from public.is_sms_phone_allowlisted('+91<UNAPPROVED_TEST_NUMBER>');` returns `(restricted=true, allowed=false)`.
4. **Step 4 — Wire Supabase Send SMS Hook & Auth (`Supabase Dashboard`):**
   - Enable **Send SMS Hook** -> `https://api.fleetwala.app/api/auth/sms-hook` and paste exact secret into Render `SUPABASE_AUTH_SMS_HOOK_SECRET` (redeploy Render if changed).
   - Enable **Phone** provider in Supabase Auth Providers and verify Site URL / Redirect URLs (Section 1.3).
5. **Step 5 — Switch Vercel Frontend (`fleetwala.app`):**
   - Update Vercel project branch to `fleetwala-v2-delivery-rebuild` (or verify Vercel Preview deployment first) and confirm Section 1.1 env vars (`VITE_ENABLE_LIVE=true`, `VITE_API_BASE_URL=https://api.fleetwala.app`).
   - Trigger deployment.
6. **Step 6 — Execute Live Pre-Production Acceptance Verification (Max 1–2 Live SMS Credits):**
   - Open `https://fleetwala.app/` in an incognito window: verify restricted discovery (`0` public jobs) and sign-in gate.
   - Sign in as an **unapproved** test email -> verify `<PreproductionRestricted />` (`Access restricted to approved testers`) displays cleanly with Sign Out button and network requests return `0` rows / `42501`.
   - Test OTP request with a **non-allowlisted** mobile number -> confirm `403` / rejection and **0** ConnectOTP credits deducted.
   - Sign in with owner's **allowlisted** mobile via ConnectOTP Live OTP (`+91...`) -> confirm genuine SMS receipt, session verification (`get_my_verification_status().phone_verified = true`), worker/employer flow & existing V1 job (`delivery hiring for delhi ncr`) remain intact.
   - Confirm ConnectOTP remaining credit balance.
