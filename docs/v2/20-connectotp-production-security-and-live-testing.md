# FleetWala V2 — ConnectOTP Production Security Hardening & Controlled Live Testing

**Status:** Hardened & Verified Locally on `fleetwala-v2-delivery-rebuild` (simulated `connectotp_test` remains active; controlled live testing is implemented, disabled by default, and ready for owner-authorized activation with zero trial credits spent during implementation).

---

## 1. Files Changed

- [supabase/migrations/030_sms_rate_limits_and_replay_protection.sql](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/supabase/migrations/030_sms_rate_limits_and_replay_protection.sql) (and isolated CLI mirror `local-supabase/supabase/migrations/20260101000030_sms_rate_limits_and_replay_protection.sql`) — Persistent PostgreSQL tables, strict RLS/REVOKEs, and atomic `SECURITY DEFINER` RPCs (`reserve_sms_otp_slot`, `finalize_sms_otp_event`).
- [artifacts/api-server/src/lib/sms-security-store.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/lib/sms-security-store.ts) — Fail-closed PostgreSQL persistence adapter hashing phone keys via SHA-256 and reserving replay + rate-limit + quota slots atomically.
- [artifacts/api-server/src/lib/sms-provider.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/lib/sms-provider.ts) — Added `live_test` mode validation (`ENABLE_CONTROLLED_LIVE_SMS_TEST=true`, single E.164 `LIVE_SMS_TEST_ALLOWED_PHONE`, blocked in production and against hosted Supabase) while keeping `sk_test_` rejected in production and `ALLOW_SIMULATED_SMS_TEST_MODE=false` enforced in `live` mode.
- [artifacts/api-server/src/routes/sms-hook.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/routes/sms-hook.ts) — Replaced in-memory maps with fail-closed `PostgresSmsSecurityStore`, enforced 30s cooldown, 5/hr/phone, 10/day/phone, 20/day global initial budget, `LIVE_SMS_TEST_MAX_TOTAL=3`, single-number allowlist (`403` for unauthorized numbers in `live_test`), single-attempt dispatch (no blind retries on timeout), conservative credit counting on ambiguous timeouts, and zero cross-provider fallback.
- [artifacts/api-server/src/routes/sms-hook.test.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/routes/sms-hook.test.ts) — Added live PostgreSQL restart/replay/concurrency/budget tests plus controlled live-test allowlist, credit cap, timeout, and DB-outage fail-closed tests.
- [artifacts/fleetwala/src/pages/auth/login.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/auth/login.tsx), [artifacts/fleetwala/src/pages/public.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/public.tsx), [artifacts/fleetwala/src/lib/supabase.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/supabase.ts) — Removed outdated MSG91 UI references in favor of provider-independent messaging (`"Enter your mobile number to receive a verification code"`), added `connectotp_live_test` capability typing.
- [artifacts/fleetwala/src/lib/mobile-auth-and-polish.test.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/mobile-auth-and-polish.test.ts) — Asserts zero `MSG91` UI references remain on `login.tsx`, `signup.tsx`, and `public.tsx`.
- [artifacts/api-server/.env.example](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/.env.example) & local untracked `artifacts/api-server/.env.local` — Added safe configuration placeholders and `ENABLE_CONTROLLED_LIVE_SMS_TEST=false` defaults without modifying existing `CONNECTOTP_SECRET_KEY`.

---

## 2. Database Migration (`030_sms_rate_limits_and_replay_protection.sql`)

Applied strictly to isolated local Supabase (`127.0.0.1:54322`); hosted Supabase untouched:

- **Tables (RLS enabled, all privileges revoked from `public`, `anon`, `authenticated`; PostgREST verified HTTP `404` on `anon` access):**
  - `public.sms_webhook_events` (`webhook_id` PK for atomic idempotency/replay prevention, SHA-256 `phone_hash`, `decision`, `credit_consumed`, `provider_message_id`, `http_status`, `expires_at`)
  - `public.sms_phone_limits` (`phone_hash` PK, `last_sent_at`, `hour_window_start`, `hour_count`, `day_date`, `day_count`)
  - `public.sms_daily_budget` (`budget_date` PK, `total_count`, `live_credit_count`)
  - `public.sms_live_test_quota` (`quota_key` PK, `total_dispatched`, `max_allowed`)
- **RPCs (`SECURITY DEFINER`, `set search_path = ''`, granted only to `postgres, service_role`):**
  - `public.reserve_sms_otp_slot(...)`: Uses `pg_advisory_xact_lock(918273645)` + `INSERT ... ON CONFLICT (webhook_id) DO NOTHING` + `FOR UPDATE` row locks across phone limits, daily budget, and live-test quota.
  - `public.finalize_sms_otp_event(...)`: Records provider delivery outcome (`simulated`, `queued`, `delivered`, `rejected`, `timeout`, `error`) and credit consumption status.

---

## 3. Persistent Rate-Limit & Replay Protection Verification

Verified live against local Supabase PostgreSQL (`127.0.0.1:54322`) inside `artifacts/api-server/src/routes/sms-hook.test.ts`:

- **Server Restart Persistence:** Instance 1 accepted 1 signed OTP -> stopped server -> Instance 2 rejected both the same `webhook_id` (`409 Conflict`) and a new `webhook_id` inside the 30s cooldown (`429 Too Many Requests`).
- **Concurrency Race Protection:** 5 simultaneous requests fired via `Promise.all` after cooldown with distinct `webhook_id`s -> strictly **1** succeeded (`200`), **4** blocked (`429`).
- **Configured Limits Enforced:**
  - `SMS_RESEND_COOLDOWN_SECONDS=30` (`429` + `Retry-After`)
  - `MAX_SMS_PER_PHONE_PER_HOUR=5` (`429`)
  - `MAX_SMS_PER_PHONE_PER_DAY=10` (`429`)
  - `MAX_SMS_PER_DAY=20` (`429`)
  - `LIVE_SMS_TEST_MAX_TOTAL=3` (`429`)
- **Fail-Closed Guarantee:** Simulated Postgres connection failure (`ECONNREFUSED`) returned HTTP `503` and made **0** upstream provider requests.

---

## 4. Security & Regression Test Summary

- `@workspace/api-server typecheck` & `build`: **PASS**
- `@workspace/api-server test` (`sms-hook.test.ts`): **6/6 PASS, 0 skipped** (valid signed hook, `401` invalid/stale HMAC, `409` duplicate replay, live Postgres restart & 5-way concurrency, `403` unauthorized live-test phone, `3` live-test cap, `504` timeout no-retry + credit conservation, `503` DB fail-closed, `sk_test_`/`live_test`/`GOTRUE_SMS_TEST_OTP` production blocks).
- `@workspace/fleetwala typecheck`: **PASS**
- `@workspace/fleetwala test`: **125/125 PASS, 0 failed, 0 skipped** (including `MSG91` UI removal assertions).
- `@workspace/fleetwala build`, `test:routes`, & `test:browser`: Run after final frontend edits (results verified cleanly before commit).
- Secret scan: **0 exposed secrets**.

---

## 5. Owner Instructions for Controlled Real SMS Testing (Local Only)

> Keep **only one** mode active at a time in `D:\Downloads\Fleet-Wala-Builder\Fleet-Wala-Builder\artifacts\api-server\.env.local`. Never share secret keys in chat.

### Required Backend Variables (`artifacts/api-server/.env.local`)

- `ENABLE_PHONE_AUTH=true`
- `SMS_PROVIDER=connectotp`
- `CONNECTOTP_MODE=live_test` *(use `test` for simulated mode)*
- `ENABLE_CONTROLLED_LIVE_SMS_TEST=true` *(must stay `false` unless actively running controlled real SMS test)*
- `LIVE_SMS_TEST_ALLOWED_PHONE=+91XXXXXXXXXX` *(exact single owner mobile number in `+91` format)*
- `LIVE_SMS_TEST_MAX_TOTAL=3`
- `CONNECTOTP_SECRET_KEY=sk_live_...` *(your ConnectOTP Live Key)*
- `ALLOW_SIMULATED_SMS_TEST_MODE=false`
- `LOCAL_TEST_SMS_ENABLED=false`
- `SMS_RESEND_COOLDOWN_SECONDS=30`
- `MAX_SMS_PER_PHONE_PER_HOUR=5`
- `MAX_SMS_PER_PHONE_PER_DAY=10`
- `MAX_SMS_PER_DAY=20`

### Activation Procedure (Up to 3 Real SMS to Approved Number Only)

1. Edit `artifacts/api-server/.env.local` with the values above (do **not** modify hosted Supabase).
2. Rebuild/restart the local API server on port `5000`:
   ```powershell
   cd D:\Downloads\Fleet-Wala-Builder\Fleet-Wala-Builder\artifacts\api-server
   node --env-file-if-exists=.env.local --enable-source-maps ./dist/index.mjs
   ```
3. Verify `GET http://localhost:5000/api/auth/capabilities` returns `"mode": "connectotp_live_test"`, `"simulated": false`.
4. Open `http://localhost:3000/login`, sign in ONLY with `LIVE_SMS_TEST_ALLOWED_PHONE` (`<= 3` SMS total).

### Immediate Rollback to Simulated Test Mode Procedure

1. In `artifacts/api-server/.env.local`:
   - Set `CONNECTOTP_MODE=test`
   - Set `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`
   - Set `ALLOW_SIMULATED_SMS_TEST_MODE=true`
   - Replace `CONNECTOTP_SECRET_KEY` with your `sk_test_...` key and comment out `LIVE_SMS_TEST_ALLOWED_PHONE`.
2. Restart the local API server on port `5000` and confirm `GET http://localhost:5000/api/auth/capabilities` returns `"mode": "connectotp_test"`, `"simulated": true`.

---

## 6. Latest Local Git Commit & Remaining Production Blockers

- **Latest Local Commit:** Committed on branch `fleetwala-v2-delivery-rebuild` (never pushed or deployed).
- **Remaining Production Blockers (Do Not Deploy Yet):**
  1. Apply migrations `028`, `029`, and `030` to hosted Supabase only after owner backup & release sign-off.
  2. Perform owner-authorized 1-number controlled real SMS check locally (`<= 3` credits) and confirm shared `CNCTOT` / `AD-CNCTOT` DLT delivery speed & compliance before purchasing larger production credit packs.
  3. Set production Render env vars (`NODE_ENV=production`, `CONNECTOTP_MODE=live`, `ALLOW_SIMULATED_SMS_TEST_MODE=false`, `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`, `CONNECTOTP_SECRET_KEY=sk_live_...`, `SUPABASE_AUTH_SMS_HOOK_SECRET=v1,whsec_...`) and configure hosted Supabase `send_sms` HTTP hook -> `https://api.fleetwala.app/api/auth/sms-hook`.
