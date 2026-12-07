# FleetWala V2 — Final Hosted Cutover & Online Acceptance Report

**Report Date:** 2026-12-07  
**Deployment Scope:** Controlled Private Pre-Production (`fleetwala-v2-delivery-rebuild` / `fleetwala-v2.0.0-rc3`, synced through `034` & live `502`/`403` SMS remediation `301aad0`)

---

## 1. Executive Summary & Verdicts

| Milestone / Gate | Status | Verified Online Result |
|---|---|---|
| **Frontend Deployment (`https://fleetwala.app`)** | **LIVE (`PASS`)** | Vercel `fleetwala1` Production branch tracking `fleetwala-v2-delivery-rebuild`; verified Ready on code commit `301aad0` (`GJA44feKuL1Yr3JjXdjjwroUp7rz` / `GJA44feKu`, `1m 3s`); localized hook errors (`EN`/`HI`) verified present in live bundle (`index-Ci0tboy_.js`); `40/40` SPA routes + `8/8` assets + `4/4` exclusions PASS. |
| **Backend Deployment (`https://api.fleetwala.app`)** | **LIVE (`PASS — connectotp_live`)** | Render `fleetwala` (`srv-dc42ltt9el5s73a24400`, `dep-dcb7qa7iu5ks7386oodg`) live on `fleetwala-v2-delivery-rebuild` (`301aad0`, `1m 8s`); `GET /api/healthz` returns `200 {"status":"ok","release":"fleetwala-v2","commit":"301aad0"}` and `GET /api/auth/capabilities` returns `200 {"phoneAuthEnabled":true,"mode":"connectotp_live","provider":"connectotp","simulated":false,"otpLength":6,"resendCooldownSeconds":30}`. |
| **Hosted Supabase (`jigbzsaaowtyaqhreplg`)** | **LIVE (`001`–`034`, `restricted_mode=true`)** | Migrations `028`–`034` applied cleanly; approved mock cleanup complete; all genuine business/hiring/audit data preserved (`auth_users=7`, `workers=3`, `employers=1`, `jobs=1`, `audit_log=45`); `billing_settings.enabled = false`; Session Pooler `DATABASE_URL` connected; Send SMS Hook active; Phone, Google, and Email providers enabled. |
| **ConnectOTP Production Config** | **ACTIVE (`19` TRIAL OTPs LEFT)** | Cleaned UI copy-paste artifact (`CopyDone`) from Render `CONNECTOTP_SECRET_KEY` (restored valid `51`-char `sk_live_…0hvw` without rotating keys; stale keys remain revoked). Render enforces `SMS_PROVIDER=connectotp`, `CONNECTOTP_MODE=live`, `ALLOW_SIMULATED_SMS_TEST_MODE=false`, `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`, `LOCAL_TEST_SMS_ENABLED=false`, `PREPRODUCTION_SMS_ALLOWLIST_ONLY=true`, `PREPRODUCTION_ALLOWED_PHONES` (approved `+91XXXXXX3186`, `13` chars), `SMS_RESEND_COOLDOWN_SECONDS=30`, `MAX_SMS_PER_PHONE_PER_HOUR=5`, `MAX_SMS_PER_PHONE_PER_DAY=10`, `MAX_SMS_PER_DAY=10`, and `PREPRODUCTION_SMS_MAX_TOTAL=12`. **`0` live SMS credits spent during deployment or remediation (`19` trial OTPs remaining; `sms_live_test_quota.total_dispatched = 1 / 12`).** |
| **Online Mobile OTP Readiness** | **PASS (READY FOR OWNER 1-OTP TEST)** | Zero-credit live E2E probe via `POST /auth/v1/otp` (`+91XXXXXX0099`) confirmed Supabase -> HTTPS Send SMS Hook -> Render HMAC -> live Postgres `DATABASE_URL` -> HTTP `403` reject (`0` credits spent). `/login` renders the live Mobile OTP (`Get OTP`) flow alongside Google, GitHub, and Email with localized English/Hindi hook error messages. |
| **Controlled Private Pre-Production** | **GO** | Full private pre-production deployment is configured, secured, and verified online; only the owner's personal single-OTP delivery confirmation on `+91XXXXXX3186` and authenticated UI walkthrough remain. |
| **Public Commercial Production** | **NO-GO** | Intentionally locked (`restricted_mode = true`, `billing_settings.enabled = false`): custom transactional SMTP is disabled, ConnectOTP remains on 19-credit trial without paid credit pack / sender header SLA, and legal/entity disclosures await completion. |

---

## 1A. Live ConnectOTP `502` & `403` Incident Root Cause & Remediation (`301aad0`)

| Incident Event (IST / UTC) | Forensic Root Cause Observed in Logs | Remediation Applied & Verified |
|---|---|---|
| **`502` (`14:33:22 IST` / `2026-12-07T09:03:22Z`, `request_id: 01a24fbe-4ac4-7b37-a5c8-f37a59d8263a`, `+91XXXXXX3186`)** | Render `CONNECTOTP_SECRET_KEY` length was `59` characters and literally ended with `…0hvwCopyDone` because ConnectOTP's UI `Copy` + `Done` button text had been captured when copying the `51`-char `sk_live_…0hvw` key. ConnectOTP rejected authorization upstream before metering (`Last used: —`, `0` credits consumed, `19` intact); `sms_webhook_events` (`043bbdfc-5f8c-433b-9b2e-094ce1290bb3`) recorded `decision="rejected", http_status=502, credit_consumed=false`. | Stripped trailing `CopyDone` directly in Render `CONNECTOTP_SECRET_KEY` (verified `sk_live_` + length `51` + `…0hvw`), redeployed cleanly (`dep-dcb7qa7iu5ks7386oodg`), hardened `validateConnectOtpKeyForEnv()` in `artifacts/api-server/src/lib/sms-provider.ts` to reject `CopyDone`/`DoneCopy` suffixes and malformed keys, and logged sanitized `providerHttpStatus` + bearer-redacted error details in `artifacts/api-server/src/routes/sms-hook.ts`. |
| **`403` (`14:33:51 IST` / `2026-12-07T09:03:51Z`, `request_id: 01a24fbe-bea0-7dcc-b174-3f6f97718b7f`, `+91XXXXXX6035`)** | Both Supabase Auth logs (`actor_username: "91XXXXXX6035"`) and Render runtime logs (`"Blocked SMS OTP dispatch for non-allowlisted mobile in pre-production restricted mode"`, HTTP `403`) confirmed the second attempt submitted an unapproved number ending in `6035`, rather than approved `+91XXXXXX3186`. | Preserved strict allowlist enforcement (confirmed `PREPRODUCTION_ALLOWED_PHONES` `13` chars `+91XXXXXX3186` and `public.preproduction_allowlist` active row `a3c7e969-829d-4b97-be24-5b541012c504`), and updated `formatAuthError()` + `i18n.tsx` (`artifacts/fleetwala/src/lib/supabase.ts`, `mobile-otp-form.tsx`) so GoTrue hook errors (`403`, `429`, `400`, `502`/hook failures, network timeouts) display actionable English and Hindi UI guidance instead of raw `"Unexpected status code returned from hook: ..."` strings. |

---

## 2. Database Status, Mock Cleanup & Genuine Data Preservation (`jigbzsaaowtyaqhreplg`)

- **Migrations Applied (`001`–`034`):** `028`, `029`, `030`, `031`, `032`, `033`, and `034_revoke_anon_trigger_and_admin_execute.sql` applied cleanly (`anon` `EXECUTE` revoked from `admin_resolve_report`, `enforce_worker_mobile_and_privacy_guard`, and `on_auth_user_phone_updated`).
- **Pre-Cutover Backup & Rehearsal:** Stored outside Git at `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\pre-cutover\` (`schema.sql` `308,411` bytes, `data.sql` `298,465` bytes); full restoration + `028`–`033` upgrade verified in isolated `rehearsal_v2`.
- **Database Credentials Synced:** Verified zero services used prior DB password before resetting `postgres` password (`24-char` alphanumeric) and storing the IPv4 Session Pooler `DATABASE_URL` (`aws-1-ap-northeast-1.pooler.supabase.com:5432`) masked on Render.
- **Pre-Production Allowlist & Lock:** `restricted_mode = true` (`updated_by = 4346529e-a380-47ea-a0b1-f4890000bfb8`); approved tester mobile `+91XXXXXX3186` (`13` chars, `is_active = true`, `role_hint = reviewer`, `a3c7e969-829d-4b97-be24-5b541012c504`) enrolled in `public.preproduction_allowlist`; `sms_daily_budget.total_count = 1`, `sms_live_test_quota.total_dispatched = 1 / 12` (`11` remaining under cap).
- **Targeted Mock-Data Cleanup & Preserved Genuine Counts:**
  - **Removed:** `4` unconfirmed synthetic staging `auth.users` (`11111111...`..`44444444...` on `@fleetwala.internal`/`@fleetwala.test`), `1` orphaned `public.user_accounts` (`11111111...`), and `20` stale `public.notifications` linked to synthetic IDs / already-deleted staging jobs.
  - **Preserved (`jigbzsaaowtyaqhreplg` Verified Live):** `auth.users = 7`, `user_accounts = 7`, `admin_principals = 1` (`4346529e-...`), `workers = 3`, `employers = 1` (`flipkart`, verified), `jobs = 1` (`delivery hiring for delhi ncr`, published), `job_applications = 2`, `conversations = 2`, `messages = 6`, `candidate_invitations = 4`, `notifications = 24`, `audit_log = 45` (`9` synthetic-actor rows preserved cleanly with `actor_id = NULL` and original ID stored in `details.removed_synthetic_actor_id`), `billing_settings.enabled = false`.

---

## 3. Authentication & Mandatory Mobile Verification Status

- **Google OAuth:** **PASS** (`external.google = true`, Client ID populated, Client Secret masked; Site URL `https://fleetwala.app`; Redirect URLs `https://fleetwala.app/**`, `https://www.fleetwala.app/**`, `http://localhost:3000/**`; live `GET /auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Ffleetwala.app%2Fauth%2Fcallback` returns HTTP `302` to `accounts.google.com`).
- **Email Authentication:** **PASS (Rate-Limited Built-In Mail)** (`external.email = true`, `Confirm email` enabled; `Custom SMTP` disabled).
- **Phone Authentication (ConnectOTP Live Hook):** **ACTIVE (`phone: true`)** — Supabase `Send SMS Hook` (`https://api.fleetwala.app/api/auth/sms-hook`) active with matching `SUPABASE_AUTH_SMS_HOOK_SECRET`; `Test Phone Numbers and OTPs` confirmed empty (no fixed OTP bypass); `Enable phone confirmations` ON (`6-digit`, `60s`).
- **Mandatory Worker & Employer Mobile Verification (`031` / `032`):** **ENFORCED IN DB & UI** (`/verify-mobile` live HTTP `200`; live `jigbzsaaowtyaqhreplg` rolled-back check verified `has_verified_mobile(...) = false` rejects `set_worker_discoverability(true)` and `apply_to_job(...)` with `42501`).

---

## 4. Security Verification Evidence

| Check | Status | Observed Result |
|---|---|---|
| Render `GET /api/healthz` | **PASS** | `200 {"status":"ok","release":"fleetwala-v2","commit":"301aad0"}` |
| Render `GET /api/auth/capabilities` | **PASS** | `200 {"phoneAuthEnabled":true,"mode":"connectotp_live","provider":"connectotp","simulated":false,"otpLength":6,"resendCooldownSeconds":30}` |
| End-to-End Unapproved Mobile SMS Rejection (`POST /auth/v1/otp` `+91XXXXXX0099`) | **PASS** | Post-remediation live probe returned `500 {"code":500,"error_code":"unexpected_failure","msg":"Unexpected status code returned from hook: 403","error_id":"01a24fde-1ad8-7d06-8089-4e96d16a7bc5"}` — Supabase GoTrue fired Send SMS Hook -> Render verified HMAC + queried live `DATABASE_URL` Postgres allowlist -> rejected unapproved mobile with `403`; **`0` ConnectOTP credits spent (`19` left)**; `auth.users` remained `7` (`0` test phone rows) |
| Unsigned `POST /api/auth/sms-hook` | **PASS** | `401` (`"Rejected unverified Supabase Send SMS Hook request"`) |
| Anonymous REST & RPC Isolation | **PASS** | `anon` REST query to `/rest/v1/jobs?select=id` returned `401`; `/rest/v1/rpc/get_public_published_jobs_v2` returned `[]` (`0` rows under `restricted_mode = true`) |
| Hosted Rolled-Back DB E2E Check (`031`–`033`) | **PASS** | `HOSTED_ROLLBACK_E2E_VERIFICATION_PASS` (replay `409`, multi-day cumulative cap `429`, `42501` unverified mobile enforcement, admin `1` genuine job visible, unapproved `0` rows) |
| Supabase Security Advisor (`supabase db advisors --type security` post-`034`) | **PASS** | Only intentional `get_public_published_jobs` / `get_public_published_jobs_v2` (`0` rows under `restricted_mode = true`) + `auth_leaked_password_protection` warning remain for `anon` |

---

## 5. Online Functional Verification Status

- **Verified Live Online (`https://fleetwala.app` Desktop `1280x800` & Live HTTP/Route Probes):**
  - `test:routes --base-url https://fleetwala.app` verified **`40/40` SPA Routes PASS**, **`8/8` Static Assets PASS**, and **`4/4` Missing Asset / API Exclusions PASS** (`HTTP 404`), including `/`, `/login`, `/verify-mobile`, `/jobs`, `/privacy`, and `/support`.
  - `/login` renders active Mobile OTP (`Continue with Mobile Number`, `+91`, `Get OTP`), Google, GitHub, and Email login cleanly at `1280x800` in both English and Hindi (`हिन्दी` <-> `EN`), calling `GET https://api.fleetwala.app/api/auth/capabilities` (`200 connectotp_live`), with deployed bundle (`index-Ci0tboy_.js`) serving localized hook error formatting and zero console/network errors.
- **Automated Regression Baseline (`301aad0`):** `@workspace/fleetwala` `typecheck` + `132/132` tests (`0` skipped); `@workspace/api-server` `typecheck` + `8/9` PASS (`1` skipped: Test #4 local PostgreSQL migration `030` unreachable while Docker Desktop stopped; live Postgres verified read-only directly on `jigbzsaaowtyaqhreplg`); live `test:routes` `40/40` SPA routes PASS.
- **Remaining Owner Action (Requires Personal Mobile Receipt):** Trigger **1 live OTP test** on `https://fleetwala.app/login` (or link mobile at `/verify-mobile` after Google login) using your approved mobile **`+91XXXXXX3186`** (not an unapproved number), confirm actual SMS delivery (`19` trial OTPs currently available -> `18` after 1 SMS; `11/12` cumulative pre-production cap headroom left), and complete a quick authenticated walkthrough across Worker, Employer, and Admin views.
