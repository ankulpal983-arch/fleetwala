# FleetWala V2 — Final Hosted Cutover & Online Acceptance Report

**Report Date:** 2026-12-07  
**Deployment Scope:** Controlled Private Pre-Production (`fleetwala-v2-delivery-rebuild` / `fleetwala-v2.0.0-rc3`, synced through `034` & final verification)

---

## 1. Executive Summary & Verdicts

| Milestone / Gate | Status | Verified Online Result |
|---|---|---|
| **Frontend Deployment (`https://fleetwala.app`)** | **LIVE (`PASS`)** | Vercel `fleetwala1` Production branch tracking `fleetwala-v2-delivery-rebuild`; deployed (`dpl_DycsRhvnWdYdHH44hJrh7Wn2ZkFg` @ `9e250bb`, Ready); `VITE_API_BASE_URL`, `VITE_API_URL`, `VITE_ENABLE_LIVE`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY` verified active. |
| **Backend Deployment (`https://api.fleetwala.app`)** | **LIVE (`PASS — connectotp_live`)** | Render `fleetwala` (`srv-dc42ltt9el5s73a24400`, `dep-dcb74ah7lnhs73dr4rkg`) live on `fleetwala-v2-delivery-rebuild`; `GET /api/healthz` returns `{"status":"ok","release":"fleetwala-v2","commit":"9e250bb"}` and `GET /api/auth/capabilities` returns `{"phoneAuthEnabled":true,"mode":"connectotp_live","provider":"connectotp","simulated":false,"otpLength":6,"resendCooldownSeconds":30}`. |
| **Hosted Supabase (`jigbzsaaowtyaqhreplg`)** | **LIVE (`001`–`034`, `restricted_mode=true`)** | Migrations `028`–`034` applied cleanly; approved mock cleanup complete; all genuine business/hiring/audit data preserved; `billing_settings.enabled = false`; Session Pooler `DATABASE_URL` connected; Send SMS Hook active; Phone, Google, and Email providers enabled. |
| **ConnectOTP Production Config** | **ACTIVE (`19` TRIAL OTPs LEFT)** | Replaced masked key (`live fleetwala`, `…0hvw` active; stale rotating keys revoked; `sk_test_...` test key untouched). Render enforces `SMS_PROVIDER=connectotp`, `CONNECTOTP_MODE=live`, `ALLOW_SIMULATED_SMS_TEST_MODE=false`, `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`, `LOCAL_TEST_SMS_ENABLED=false`, `PREPRODUCTION_SMS_ALLOWLIST_ONLY=true`, `PREPRODUCTION_ALLOWED_PHONES` (approved `+91XXXXXX3186`), `SMS_RESEND_COOLDOWN_SECONDS=30`, `MAX_SMS_PER_PHONE_PER_HOUR=5`, `MAX_SMS_PER_PHONE_PER_DAY=10`, `MAX_SMS_PER_DAY=10`, and `PREPRODUCTION_SMS_MAX_TOTAL=12`. **`0` live SMS credits spent during deployment.** |
| **Online Mobile OTP Readiness** | **PASS (READY FOR OWNER 1-OTP TEST)** | Zero-credit live E2E probe via `POST /auth/v1/otp` (`+91XXXXXX0099`) confirmed Supabase -> HTTPS Send SMS Hook -> Render HMAC -> live Postgres `DATABASE_URL` -> HTTP `403` reject (`0` credits spent). `/login` renders the live Mobile OTP (`Get OTP`) flow alongside Google, GitHub, and Email. |
| **Controlled Private Pre-Production** | **GO** | Full private pre-production deployment is configured, secured, and verified online; only the owner's personal single-OTP delivery confirmation on `+91XXXXXX3186` and authenticated UI walkthrough remain. |
| **Public Commercial Production** | **NO-GO** | Intentionally locked (`restricted_mode = true`, `billing_settings.enabled = false`): custom transactional SMTP is disabled, ConnectOTP remains on 19-credit trial without paid credit pack / sender header SLA, and legal/entity disclosures await completion. |

---

## 2. Database Status, Mock Cleanup & Genuine Data Preservation (`jigbzsaaowtyaqhreplg`)

- **Migrations Applied (`001`–`034`):** `028`, `029`, `030`, `031`, `032`, `033`, and `034_revoke_anon_trigger_and_admin_execute.sql` applied cleanly (`anon` `EXECUTE` revoked from `admin_resolve_report`, `enforce_worker_mobile_and_privacy_guard`, and `on_auth_user_phone_updated`).
- **Pre-Cutover Backup & Rehearsal:** Stored outside Git at `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\pre-cutover\` (`schema.sql` `308,411` bytes, `data.sql` `298,465` bytes); full restoration + `028`–`033` upgrade verified in isolated `rehearsal_v2`.
- **Database Credentials Synced:** Verified zero services used prior DB password before resetting `postgres` password (`24-char` alphanumeric) and storing the IPv4 Session Pooler `DATABASE_URL` (`aws-1-ap-northeast-1.pooler.supabase.com:5432`) masked on Render.
- **Pre-Production Allowlist & Lock:** `restricted_mode = true` (`updated_by = 4346529e-a380-47ea-a0b1-f4890000bfb8`); approved tester mobile `+91XXXXXX3186` enrolled via `admin_upsert_preproduction_allowlist(...)`; `is_sms_phone_allowlisted` verified `restricted:true, allowed:true` for approved mobile vs `restricted:true, allowed:false` for unapproved mobile.
- **Targeted Mock-Data Cleanup & Preserved Genuine Counts:**
  - **Removed:** `4` unconfirmed synthetic staging `auth.users` (`11111111...`..`44444444...` on `@fleetwala.internal`/`@fleetwala.test`), `1` orphaned `public.user_accounts` (`11111111...`), and `20` stale `public.notifications` linked to synthetic IDs / already-deleted staging jobs.
  - **Preserved (`jigbzsaaowtyaqhreplg` Verified Live):** `auth.users = 7`, `user_accounts = 7`, `admin_principals = 1` (`4346529e-...`), `workers = 3`, `employers = 1` (`flipkart`, verified), `jobs = 1` (`delivery hiring for delhi ncr`, published), `job_applications = 2`, `conversations = 2`, `messages = 6`, `candidate_invitations = 4`, `notifications = 24`, `audit_log = 44` (`9` synthetic-actor rows preserved cleanly with `actor_id = NULL` and original ID stored in `details.removed_synthetic_actor_id`), `billing_settings.enabled = false`.

---

## 3. Authentication & Mandatory Mobile Verification Status

- **Google OAuth:** **PASS** (`external.google = true`, Client ID populated, Client Secret masked; Site URL `https://fleetwala.app`; Redirect URLs `https://fleetwala.app/**`, `https://www.fleetwala.app/**`, `http://localhost:3000/**`; live `GET /auth/v1/authorize?provider=google` returns HTTP `302` to `accounts.google.com` with `redirect_to=https://fleetwala.app/auth/callback`).
- **Email Authentication:** **PASS (Rate-Limited Built-In Mail)** (`external.email = true`, `Confirm email` enabled; `Custom SMTP` disabled).
- **Phone Authentication (ConnectOTP Live Hook):** **ACTIVE (`phone: true`)** — Supabase `Send SMS Hook` (`https://api.fleetwala.app/api/auth/sms-hook`) active with matching `SUPABASE_AUTH_SMS_HOOK_SECRET`; `Test Phone Numbers and OTPs` confirmed empty (no fixed OTP bypass); `Enable phone confirmations` ON (`6-digit`, `60s`).
- **Mandatory Worker & Employer Mobile Verification (`031` / `032`):** **ENFORCED IN DB & UI** (`/verify-mobile` live HTTP `200`; live `jigbzsaaowtyaqhreplg` rolled-back check verified `has_verified_mobile(...) = false` rejects `set_worker_discoverability(true)` and `apply_to_job(...)` with `42501`).

---

## 4. Security Verification Evidence

| Check | Status | Observed Result |
|---|---|---|
| Render `GET /api/healthz` | **PASS** | `200 {"status":"ok","release":"fleetwala-v2","commit":"9e250bb"}` |
| Render `GET /api/auth/capabilities` | **PASS** | `200 {"phoneAuthEnabled":true,"mode":"connectotp_live","provider":"connectotp","simulated":false,"otpLength":6,"resendCooldownSeconds":30}` |
| End-to-End Unapproved Mobile SMS Rejection (`POST /auth/v1/otp` `+91XXXXXX0099`) | **PASS** | Supabase GoTrue fired Send SMS Hook -> Render verified HMAC + queried live `DATABASE_URL` Postgres -> Render logged `"Blocked SMS OTP dispatch for non-allowlisted mobile in pre-production restricted mode"` (`403`, `513ms`), returning `Unexpected status code returned from hook: 403`; **`0` ConnectOTP credits spent (`19` left)**; `auth.users` remained `7` (`0` test phone rows) |
| Unsigned `POST /api/auth/sms-hook` | **PASS** | `401` (`"Rejected unverified Supabase Send SMS Hook request"` logged on Render) |
| Anonymous REST & RPC Isolation | **PASS** | `anon` REST queries to `jobs`, `workers`, `employers`, `job_applications`, `preproduction_allowlist`, `preproduction_access_settings` returned `401`; `get_public_published_jobs_v2` returned `[]` (`0` rows) |
| Hosted Rolled-Back DB E2E Check (`031`–`033`) | **PASS** | `HOSTED_ROLLBACK_E2E_VERIFICATION_PASS` (replay `409`, multi-day cumulative cap `429`, `42501` unverified mobile enforcement, admin `1` genuine job visible, unapproved `0` rows) |
| Supabase Security Advisor (`supabase db advisors --type security` post-`034`) | **PASS** | Only intentional `get_public_published_jobs` / `get_public_published_jobs_v2` (`0` rows under `restricted_mode = true`) + `auth_leaked_password_protection` warning remain for `anon` |

---

## 5. Online Functional Verification Status

- **Verified Live Online (`https://fleetwala.app` Desktop `1280x800` & Mobile `390x844`):**
  - `/` renders cleanly with HTTP `200`, `0` console errors, `0` white screens, `0` horizontal overflow (`htmlWidth=1265` on desktop; `375` on mobile), and `0` mock/synthetic jobs (`No delivery jobs available right now`).
  - `/login` renders active Mobile OTP (`Continue with Mobile Number`, `+91`, `Get OTP`), Google, GitHub, and Email login cleanly, calling `GET https://api.fleetwala.app/api/auth/capabilities` (`200 connectotp_live`).
  - `/verify-mobile`, `/jobs`, `/privacy`, `/support` all load with HTTP `200`, `0` 404/5xx/CORS failures, and `0` overflow.
- **Automated Regression Baseline (`9e250bb`):** `@workspace/fleetwala` `typecheck` + `132/132` tests (`0` skipped), `@workspace/api-server` `typecheck` + `7/8` PASS (`1` local-PG skipped while Docker Desktop stopped; live Postgres verified directly on `jigbzsaaowtyaqhreplg`), `test:routes` `40/40` SPA routes PASS.
- **Remaining Owner Action (Requires Personal Mobile Receipt):** Trigger **1 live OTP test** on `https://fleetwala.app/login` (or link mobile at `/verify-mobile` after Google login) using approved mobile `+91XXXXXX3186`, confirm actual SMS delivery (`18` trial OTPs left in ConnectOTP), and complete a quick authenticated walkthrough across Worker, Employer, and Admin views.
