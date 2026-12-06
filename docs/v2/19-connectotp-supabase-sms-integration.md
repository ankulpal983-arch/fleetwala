# FleetWala V2 — ConnectOTP & Supabase Send SMS Hook Integration Report

**Integration Status:** `PARTIAL` (Code, security controls, local Supabase hook wiring, and adapter/security test suites are complete and verified; live simulated ConnectOTP Test Key verification is pending manual insertion of `CONNECTOTP_SECRET_KEY=sk_test_...` into the untracked local env file `artifacts/api-server/.env.local` so zero secrets are handled in chat and zero trial credits are touched.)

---

## 1. Official API Compatibility

Verified against official ConnectOTP documentation (`https://connectotp.com/`, `/guides/send-otp-nodejs`, `/features/test-mode`, `/features/no-dlt-setup`) and Supabase Auth Send SMS Hook documentation (`https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook`):

- **ConnectOTP Endpoint:** `POST https://api.connectotp.com/v1/otp`
- **Authentication:** `Authorization: Bearer <CONNECTOTP_SECRET_KEY>` (`sk_test_...` in simulated dev, `sk_live_...` in production)
- **Request JSON Payload:**
  ```json
  {
    "phone": "+919876543210",
    "code": "482913",
    "valid_minutes": 10
  }
  ```
- **Role Separation:** Supabase GoTrue generates, hashes, expires, and verifies every OTP code via `signInWithOtp` / `verifyOtp`. ConnectOTP acts purely as the SMS delivery transport invoked inside the verified backend `POST /api/auth/sms-hook` handler.
- **No Cross-Provider Fallback:** When `SMS_PROVIDER=connectotp` (preferred), failures from ConnectOTP return an error to Supabase Auth and **never** fall back to MSG91.
- **ConnectOTP No-DLT / Managed DLT Terms:**
  - ConnectOTP routes live Indian OTP traffic through pre-registered shared DLT sender headers (`CNCTOT`, appearing as `AD-CNCTOT`) and approved templates on a prepaid credit model (~₹0.27/SMS + 18% GST, 12-month credit validity, built-in 5 codes/number/hr fraud guard; optional transition to a custom brand header later for enterprise plans).
  - **Production Suitability Assessment:** Simulated `sk_test_...` delivery verifies HTTP contract and dashboard logging only; it does **not** verify carrier DLT delivery SLA, shared header trust perception (`AD-CNCTOT` vs `FLTWLA`), or production throughput. Confirm custom sender header / SLA requirements before upgrading to a paid production credit pack.

---

## 2. Files Changed

- [artifacts/api-server/src/lib/sms-provider.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/lib/sms-provider.ts) — ConnectOTP HTTP adapter (`POST https://api.connectotp.com/v1/otp`, 8s timeout, status discrimination `accepted`/`queued`/`delivered`/`simulated`), `sk_test_`/`sk_live_` environment guards, and optional disabled MSG91 adapter.
- [artifacts/api-server/src/routes/sms-hook.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/routes/sms-hook.ts) — Refactored `createSmsHookRouter` preserving Standard Webhooks HMAC-SHA256 verification on exact raw body, adding webhook replay prevention (`409` on duplicate `webhook-id` within 5-minute window), 30s resend cooldown, hourly per-number & daily global caps, and fail-closed `GET /api/auth/capabilities`.
- [artifacts/api-server/src/routes/sms-hook.test.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/src/routes/sms-hook.test.ts) — Automated adapter, security, key-protection, replay, rate-limit, and timeout test suite.
- [artifacts/api-server/package.json](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/package.json) — Added `test` script.
- [artifacts/api-server/.env.example](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/api-server/.env.example) & [.env.example](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/.env.example) — Backend-only placeholder configuration names (zero secrets).
- [artifacts/fleetwala/src/lib/supabase.ts](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/supabase.ts) — Added `connectotp_test` and `connectotp_live` capability modes alongside `msg91_hook`, `local_test`, and `disabled`.
- Local-only untracked runtime config updated (not committed):
  - `artifacts/api-server/.env.local` (`SMS_PROVIDER=connectotp`, `CONNECTOTP_MODE=test`, `ALLOW_SIMULATED_SMS_TEST_MODE=true`, `LOCAL_TEST_SMS_ENABLED=false`)
  - `D:\Downloads\Fleet-Wala-Builder\local-supabase\supabase\config.jsonc` (removed fixed `test_otp` entries so fresh GoTrue OTPs always flow through `http://host.docker.internal:5000/api/auth/sms-hook`).

---

## 3. Exact Backend Environment Variables (Backend Only — Never `VITE_*`)

| Variable | Local Isolated Dev | Production (Render) |
|---|---|---|
| `ENABLE_PHONE_AUTH` | `true` | `true` (only when ready to launch) |
| `SMS_PROVIDER` | `connectotp` | `connectotp` |
| `CONNECTOTP_MODE` | `test` | `live` |
| `ALLOW_SIMULATED_SMS_TEST_MODE` | `true` | `false` |
| `CONNECTOTP_SECRET_KEY` | `sk_test_...` | `sk_live_...` |
| `CONNECTOTP_VALID_MINUTES` | `10` | `10` |
| `SUPABASE_AUTH_SMS_HOOK_SECRET` | Dev `v1,whsec_...` | Production Hosted Hook `v1,whsec_...` |
| `LOCAL_TEST_SMS_ENABLED` | `false` | `false` (strictly rejected in prod) |
| `MAX_SMS_PER_PHONE_PER_HOUR` | `5` | `5` |
| `MAX_SMS_PER_DAY` | `500` | Explicit approved daily cap |
| `SMS_PROVIDER_TIMEOUT_MS` | `8000` | `8000` |

---

## 4. Owner Instructions for Adding the Simulated Test Key Securely

1. Open the untracked file `D:\Downloads\Fleet-Wala-Builder\Fleet-Wala-Builder\artifacts\api-server\.env.local`.
2. Uncomment and set your ConnectOTP simulated Test Key (must begin with `sk_test_`, **never** `sk_live_`):
   ```env
   CONNECTOTP_SECRET_KEY=sk_test_your_test_key_here
   ```
3. Save the file and restart the local API server (`artifacts/api-server`), or ask the assistant `"Restart api-server and verify ConnectOTP OTP E2E"` after saving (do **not** paste the key into chat).
4. Verify `GET http://localhost:5000/api/auth/capabilities` returns:
   `{"phoneAuthEnabled":true,"mode":"connectotp_test","provider":"connectotp","simulated":true,"otpLength":6,"resendCooldownSeconds":30}`
5. Test on `http://localhost:3000/login`: enter an isolated `+91` test number -> click **Get OTP** -> read the simulated OTP code from your ConnectOTP Test Logs dashboard -> enter it in FleetWala -> confirm sign-in completes cleanly with **0 live trial credits spent**.

---

## 5. Simulated OTP Delivery Result

- **Adapter HTTP Mock & Contract Verification:** **PASS** (4/4 assertions in `sms-hook.test.ts` verified exact `POST https://api.connectotp.com/v1/otp`, Bearer header, `{ phone, code, valid_minutes: 10 }`, status handling `simulated`/`queued`/`delivered`, `401`/`429` error propagation, and `504` timeout).
- **Live ConnectOTP Cloud Test Logs Verification:** **PENDING OWNER TEST KEY** (`CONNECTOTP_SECRET_KEY` is intentionally unset in `artifacts/api-server/.env.local`; when GoTrue invoked `http://host.docker.internal:5000/api/auth/sms-hook` locally, the backend failed closed with HTTP `503` without fabricating a delivery response).

---

## 6. Supabase Authentication & Docker Networking Verification

- **Docker-to-Host Networking Verified:** Triggering `POST http://127.0.0.1:54321/auth/v1/otp` caused container `supabase_auth_local-supabase` (`172.18.0.1`) to invoke `http://host.docker.internal:5000/api/auth/sms-hook` with a signed Standard Webhooks payload (`"action":"run_hook"`), which passed HMAC verification on `api-server` and returned HTTP `503` (`CONNECTOTP_SECRET_KEY` missing).
- Fixed `test_otp` entries were removed from `local-supabase/supabase/config.jsonc` so local GoTrue cannot bypass the signed ConnectOTP hook.

---

## 7. Security Test Results (`@workspace/api-server`)

- `sk_test_` rejected in `NODE_ENV=production` and against hosted `.supabase.co` URLs: **PASS**
- `sk_live_` rejected in non-production unless `ALLOW_LIVE_SMS_IN_DEV=true` (protects the 20 trial credits): **PASS**
- `LOCAL_TEST_SMS_ENABLED=true` ignored/disabled in production: **PASS**
- Standard Webhooks HMAC-SHA256 verification on exact `rawBody` (unsigned -> `401`, stale `>300s` -> `401`, tampered body -> `false`): **PASS**
- Duplicate `webhook-id` replay protection (`409 Conflict`, zero double-dispatch): **PASS**
- 30s resend cooldown (`429` + `Retry-After`), hourly per-number cap (`429`), daily global cap (`429`): **PASS**
- Invalid phone format rejected (`400`), upstream provider error/timeout never masked as `200`, zero MSG91 fallback: **PASS**
- Secret scan across `artifacts/fleetwala/src/` and `.env.example` files: **0 exposed secrets**.

---

## 8. Regression Test Results

- `corepack pnpm install --frozen-lockfile`: **PASS** (all 9 workspace projects, pnpm v10.34.9)
- `@workspace/api-server typecheck` & `build`: **PASS**
- `@workspace/api-server test` (`sms-hook.test.ts`): **4/4 PASS**
- `@workspace/fleetwala typecheck`: **PASS**
- `@workspace/fleetwala test`: **125/125 PASS, 0 failed, 0 skipped**
- `@workspace/fleetwala build`: **PASS**
- `test:routes -- --serve-dist`: **39/39 SPA routes, 8/8 static assets, 4/4 exclusions PASS**
- `test:browser`: **16/16 routes PASS**

---

## 9. Latest Local Git Commit

Recorded on branch `fleetwala-v2-delivery-rebuild` immediately after creation of this document (verified locally; not pushed to GitHub).

---

## 10. Remaining Production Blockers & Rollout Procedure

1. **Multi-Instance Rate-Limit & Replay Persistence (Release Blocker):** Currently `phoneLimits`, `dailyCounter`, and `seenWebhookIds` in `artifacts/api-server/src/routes/sms-hook.ts` live in process memory. Across Render restarts or horizontal scaling (>1 instance), cooldowns/hourly/daily budgets and webhook replay tracking reset or diverge. Back these with Redis or a dedicated Postgres table/RPC before high-traffic production launch.
2. **Owner Simulated E2E Test Key Check:** Configure `CONNECTOTP_SECRET_KEY=sk_test_...` in `artifacts/api-server/.env.local` and run one genuine simulated OTP flow via `http://localhost:3000/login` + ConnectOTP Test Logs dashboard.
3. **Production DLT & Trial Credit Guardrails:**
   - Do **not** deploy `sk_test_...` to Render (`api.fleetwala.app`).
   - Confirm whether shared ConnectOTP sender header (`CNCTOT` / `AD-CNCTOT`) meets FleetWala trust/compliance requirements before activating paid volume.
   - Set Render env vars (`ENABLE_PHONE_AUTH=true`, `SMS_PROVIDER=connectotp`, `CONNECTOTP_MODE=live`, `ALLOW_SIMULATED_SMS_TEST_MODE=false`, `CONNECTOTP_SECRET_KEY=sk_live_...`, `SUPABASE_AUTH_SMS_HOOK_SECRET=v1,whsec_...`, `MAX_SMS_PER_DAY=100` initial cap while validating 20 trial credits).
   - Enable `send_sms` HTTP hook in hosted Supabase (`https://api.fleetwala.app/api/auth/sms-hook`) with matching secret only after owner approval.
   - **Emergency Rollback Procedure:** Set `ENABLE_PHONE_AUTH=false` on Render (immediate UI disable via `/api/auth/capabilities` while keeping Google OAuth & Email active) and toggle off the `send_sms` hook in Supabase Dashboard.
