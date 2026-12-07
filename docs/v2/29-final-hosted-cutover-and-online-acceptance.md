# FleetWala V2 — Final Hosted Cutover & Online Acceptance Report

**Report Date:** 2026-12-07  
**Deployment Scope:** Controlled Private Pre-Production (`fleetwala-v2-delivery-rebuild` / `fleetwala-v2.0.0-rc3` @ `97da653`)

---

## 1. Executive Summary & Verdicts

| Milestone / Gate | Status | Summary |
|---|---|---|
| **Frontend Deployment (`https://fleetwala.app`)** | **LIVE (`PASS`)** | Vercel `fleetwala1` Production branch updated to `fleetwala-v2-delivery-rebuild`; commit `97da653` deployed (`3BNyccjGDjeSSEvDfJgRjbUg1tfE`, Ready); `VITE_API_BASE_URL`, `VITE_API_URL`, `VITE_ENABLE_LIVE`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY` verified active. |
| **Backend Deployment (`https://api.fleetwala.app`)** | **LIVE (`PARTIAL — 3 SECRETS NEEDED FOR SMS`)** | Render `fleetwala` (`srv-dc42ltt9el5s73a24400`, `dep-dcapidk0916s73d1ra40`) live on commit `97da653`; `GET /api/healthz` returns `{"status":"ok","release":"fleetwala-v2","commit":"97da653"}` and `GET /api/auth/capabilities` returns `{"phoneAuthEnabled":false,"mode":"disabled",...}`. Remaining 4 secret/recipient env vars (`DATABASE_URL`, `CONNECTOTP_SECRET_KEY`, `SUPABASE_AUTH_SMS_HOOK_SECRET`, `PREPRODUCTION_ALLOWED_PHONES`) await unavoidable owner/browser secret transfer (see Section 6). |
| **Hosted Supabase (`jigbzsaaowtyaqhreplg`)** | **LIVE (`001`–`034`, `restricted_mode=true`)** | Migrations `028`–`034` applied cleanly; approved mock cleanup complete; all genuine business/hiring/audit data preserved; `billing_settings.enabled = false`; `anon` REST (`401`) & `anon` RPC (`0` rows) lockdown active; post-`034` Security Advisor verified clean. |
| **ConnectOTP & SMS Budget Controls** | **GUARDED (`0` LIVE CREDITS SPENT)** | `"live fleetwala"` (`sk_live_...TFQU`) exists; **19 trial OTPs remaining**. Render configured with `SMS_PROVIDER=connectotp`, `CONNECTOTP_MODE=live`, `ALLOW_SIMULATED_SMS_TEST_MODE=false`, `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`, `LOCAL_TEST_SMS_ENABLED=false`, `PREPRODUCTION_SMS_ALLOWLIST_ONLY=true`, `SMS_RESEND_COOLDOWN_SECONDS=30`, `MAX_SMS_PER_PHONE_PER_HOUR=5`, `MAX_SMS_PER_PHONE_PER_DAY=10`, `MAX_SMS_PER_DAY=10`, `PREPRODUCTION_SMS_MAX_TOTAL=12`, and `ENABLE_PHONE_AUTH=false`. |
| **Online Mobile OTP Readiness** | **BLOCKED (AWAITING 4 SECRETS + PHONE TOGGLE)** | Supabase Send SMS Hook URL (`https://api.fleetwala.app/api/auth/sms-hook`) saved; `Phone` provider safely disabled until Render secrets and `preproduction_allowlist` tester enrollment finish. |
| **Controlled Private Pre-Production** | **PARTIAL / CONDITIONAL GO** | Core V2 platform (`97da653`), DB isolation (`031`–`034`), cleanup, and security gates are live and verified; **only** secret/allowlist completion + 1 manual owner SMS OTP test remain before full live SMS acceptance. |
| **Public Commercial Production** | **NO-GO** | Intentionally blocked: custom transactional SMTP is disabled, ConnectOTP remains on 19-credit trial without paid credit pack / sender header SLA, legal/entity disclosures await completion, and `restricted_mode = true` must stay enabled. |

---

## 2. Database Status, Mock Cleanup & Genuine Data Preservation (`jigbzsaaowtyaqhreplg`)

- **Migrations Applied (`001`–`034`):** `028`, `029`, `030`, `031`, `032`, `033` applied via `supabase db push`, plus `034_revoke_anon_trigger_and_admin_execute.sql` (`REVOKE EXECUTE` from `PUBLIC, anon` on `admin_resolve_report`, `enforce_worker_mobile_and_privacy_guard`, and `on_auth_user_phone_updated`).
- **Pre-Cutover Backup & Rehearsal:** Stored outside Git at `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\pre-cutover\` (`schema.sql` `308,411` bytes, `data.sql` `298,465` bytes); full restoration + `028`–`033` upgrade verified in isolated `rehearsal_v2`.
- **Targeted Mock-Data Cleanup Executed (Admin JWT `4346529e-a380-47ea-a0b1-f4890000bfb8`):**
  - **Removed:** `4` unconfirmed synthetic staging `auth.users` (`11111111...`..`44444444...` on `@fleetwala.internal`/`@fleetwala.test`), `1` orphaned `public.user_accounts` (`11111111...`), and `20` stale `public.notifications` linked to those synthetic IDs / previously deleted synthetic jobs.
  - **Audit Log & Genuine Records Preserved (Verified Post-Cleanup):**
    - `auth.users`: `7` genuine Gmail accounts (`0` confirmed phones yet; `meta_phone=false`, `meta_mobile=false`)
    - `public.user_accounts`: `7` | `public.admin_principals`: `1` (`4346529e-...`)
    - `public.workers`: `3` (all Delhi NCR, `has_phone_e164=false`)
    - `public.employers`: `1` (`flipkart`, `verified`) | `public.jobs`: `1` (`delivery hiring for delhi ncr`, `published`)
    - `public.job_applications`: `2` | `public.conversations`: `2` | `public.messages`: `6` | `public.candidate_invitations`: `4`
    - `public.notifications`: `24` | `public.audit_log`: `44` (`9` synthetic-actor rows preserved with `actor_id = NULL` and original ID stored in `details.removed_synthetic_actor_id`)
    - `public.billing_settings`: `enabled = false`

---

## 3. Authentication & Mandatory Mobile Verification Status

- **Google OAuth:** **PASS** (`external.google = true`; Site URL `https://fleetwala.app`; Redirect URLs `https://fleetwala.app/**`, `https://www.fleetwala.app/**`, `http://localhost:3000/**`; live `GET /auth/v1/authorize?provider=google` returns HTTP `302` to `accounts.google.com` with `client_id` configured and `redirect_to=https://fleetwala.app/auth/callback`).
- **Email Authentication:** **PASS (Rate-Limited Built-In Mail)** (`external.email = true`, `Confirm email` enabled; `Custom SMTP` disabled).
- **Mandatory Worker & Employer Mobile Verification (`031` / `032`):** **ENFORCED IN DB & UI** (`/verify-mobile` live HTTP `200`; live `jigbzsaaowtyaqhreplg` rolled-back transaction verified `has_verified_mobile(...) = false` rejects `set_worker_discoverability(true)` and `apply_to_job(...)` with `42501`; full live OTP linking awaits SMS activation).
- **Phone OTP (`ENABLE_PHONE_AUTH=false`):** Cleanly paused (`https://fleetwala.app/login` hides OTP form and shows `"Mobile OTP is not active right now. Please sign in with Google or Email."`).

---

## 4. Security Verification Evidence

| Check | Status | Observed Result |
|---|---|---|
| Render `GET /api/healthz` | **PASS** | `200 {"status":"ok","release":"fleetwala-v2","commit":"97da653"}` |
| Render `GET /api/auth/capabilities` | **PASS** | `200 {"phoneAuthEnabled":false,"mode":"disabled","provider":"connectotp","simulated":false,"otpLength":6,"resendCooldownSeconds":30}` |
| Unsigned `POST /api/auth/sms-hook` | **PASS** | `401` rejected |
| Anonymous REST table access (`jobs`, `workers`, `employers`, `job_applications`, `preproduction_allowlist`, `preproduction_access_settings`) | **PASS** | `401` blocked on all 6 tables |
| Anonymous RPC (`get_public_published_jobs`, `get_public_published_jobs_v2`) | **PASS** | `200 []` (`0` rows returned while `restricted_mode = true`) |
| Direct DB `is_sms_phone_allowlisted` privilege check (`--read-only` / non-service role) | **PASS** | `42501: permission denied for function is_sms_phone_allowlisted` |
| Hosted Rolled-Back DB E2E Check (`031`–`033`) | **PASS (`HOSTED_ROLLBACK_E2E_VERIFICATION_PASS`)** | Verified `is_sms_phone_allowlisted('+919876500099')` = `restricted:true, allowed:false`; `reserve_sms_otp_slot` `409 duplicate_webhook` replay block; multi-day cumulative cap `429 preprod_total_quota_exhausted`; unapproved user `5733aa5f-...` sees `0` jobs & `is_preproduction_authorized() = false`; admin `4346529e-...` sees `1` genuine job (`delivery hiring for delhi ncr`); unverified worker `set_worker_discoverability(true)` & `apply_to_job` throw `42501`; clean `ROLLBACK` (`sms_events_left=0`, `allowlist_left=0`) |
| Supabase Security Advisor (`supabase db advisors --type security` post-`034`) | **PASS** | Only intentional `get_public_published_jobs` / `get_public_published_jobs_v2` (both gated to `0` rows when `restricted_mode = true`) + `auth_leaked_password_protection` warning remain for `anon` |

---

## 5. Online Functional Verification Status

- **Verified Live (`https://fleetwala.app`):**
  - Desktop (`1280x800`) & Mobile (`390x844`) responsive homepage (`HTTP 200`, `0` white screens, `0` console/5xx/CORS errors, `0` horizontal overflow).
  - Pre-production empty/restricted job listing (`0` jobs shown to anonymous visitor; zero synthetic/mock demo cards).
  - SPA deep links `/login`, `/jobs`, `/verify-mobile`, `/privacy`, `/support` all load cleanly (`HTTP 200`, `5222` bytes).
- **Verified via Rolled-Back Hosted SQL + Automated Suites (`132/132` frontend/RLS PASS, `7/8` API SMS PASS + `1` skipped local-PG-down after restart, `40/40` SPA routes):**
  - `3595cdb6-...` job read, `031` verified mobile guardrails, `032` RLS/RPC isolation, `033` cumulative cap, payment disablement (`false`).
- **Not Yet Run Online Against Real Session:** Authenticated browser walkthrough (Google login, Email login, live ConnectOTP OTP receipt & linking, worker/employer onboarding, job post, application, interview, chat, notification, admin dashboard, logout) — blocked solely by missing secrets below.

---

## 6. Exact Remaining Blockers & Minimum Required Owner Actions

### Verified Technical Blockers
1. **Browser Automation Quota Exhausted (`browser` Flash Model `429`) & Session Sign-Out After Restart:** Invoking the `browser` automation subagent (which defaults to `flash`) failed with `RESOURCE_EXHAUSTED (code 429): Individual quota reached ... Resets in 3h58m29s`, and the Antigravity restart signed out ConnectOTP (`https://app.connectotp.com/sign-in` active tab). Under agent rules, switching the browser subagent to a different model (`inherit` / `pro`) requires explicit owner authorization rather than automatic fallback.
2. **Masked Existing Credentials + Unavailable Approved Mobile Number:** Audited `.env.local`, `artifacts/api-server/.env.local`, `artifacts/fleetwala/.env.local`, `D:\Downloads\Fleet-Wala-Builder\env-backup\*`, `pre-cutover/data.sql`, and live `jigbzsaaowtyaqhreplg` `auth.users`/`workers`:
   - **ConnectOTP Live Key (`sk_live_...TFQU`)**: Permanently masked in ConnectOTP UI (`copyable: false`); `.env.local` contains `sk_test_...`. *(Rotation authorized, blocked only by Blocker #1 above.)*
   - **Supabase `DATABASE_URL` password**: Masked as `[YOUR-DATABASE-PASSWORD]` in Supabase Connect; not stored locally. *(Resetting is safe with zero existing service impact, blocked only by Blocker #1 above.)*
   - **Approved Tester Mobile Number**: `# LIVE_SMS_TEST_ALLOWED_PHONE` in `.env.local` is empty and `0` `+91` numbers exist in hosted `auth.users`/`workers`. Cannot be recovered until ConnectOTP Sent Logs (`1 Sent · 1 Delivered`) are readable again or provided securely by the owner.

### Minimum Action Needed From Owner
*(Choose whichever is easiest — no code or SQL authoring needed.)*

1. **Let Me Finish Automatically in Browser:**
   - Sign back into ConnectOTP (`https://app.connectotp.com/sign-in`) — and verify Supabase (`jigbzsaaowtyaqhreplg`), Render (`dashboard.render.com`), and Vercel (`vercel.com`) remain signed in.
   - Reply confirming:
     - **"Retry browser using your current model (`pro` / `inherit`)"** (to bypass the 4h Flash `429` cooldown), and
     - **Your approved `+91` mobile number** *(only if ConnectOTP Sent Logs mask the recipient number; omit if you prefer to paste it yourself)*.
2. **Or Quick 4-Field Render Paste + Supabase Table Entry Directly:**
   - **Render (`fleetwala` → Environment):** Paste `DATABASE_URL` (`postgresql://postgres.jigbzsaaowtyaqhreplg:<DB_PASSWORD>@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres`), `CONNECTOTP_SECRET_KEY` (`sk_live_...`), `SUPABASE_AUTH_SMS_HOOK_SECRET` (from Supabase **Auth → Hooks → Send SMS Hook → Reveal**), and `PREPRODUCTION_ALLOWED_PHONES` (`+91XXXXXXXXXX`).
   - **Supabase (`Table Editor → preproduction_allowlist → Insert row` & `Auth → Providers → Phone`):** Enroll your `+91` mobile (`is_active = true`, `role_hint = reviewer`), change Render `ENABLE_PHONE_AUTH=true`, toggle Supabase **Phone** `ON`, and verify 1 live OTP login on `https://fleetwala.app/login` (`18` trial OTPs remaining).
