# FleetWala V2 — Final Release Candidate Report (`fleetwala-v2.0.0-rc1`)

**Branch:** `fleetwala-v2-delivery-rebuild`  
**Local Release Tag:** `fleetwala-v2.0.0-rc1`  
**Local Runtime State:** Active cleanly on `http://localhost:3000`, `http://localhost:5000` (`connectotp_test`, simulated), and `http://127.0.0.1:54321`

---

## 1. Summary of Completed Work

1. **Simulated Test Mode Restored Immediately:** Switched `artifacts/api-server/.env.local` back to `CONNECTOTP_MODE=test` (`sk_test_...`, `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`, `ALLOW_SIMULATED_SMS_TEST_MODE=true`), removed duplicate live credential line and test phone restriction, verified `/api/auth/capabilities` returns `mode: "connectotp_test"` & `simulated: true`. Zero live trial SMS credits consumed.
2. **Mandatory Verified Indian Mobile Enforcement:** Implemented Migration `031_mandatory_verified_mobile_and_release_hardening.sql` (plus local mirror `20260101000031_...sql`), authoritative `auth.users.phone_confirmed_at` helpers, trigger-based `workers.phone_e164` sync, direct-REST anti-bypass enforcement, dedicated bilingual `/verify-mobile` page, conflict protection without account merging, and UI gates across Worker & Employer workflows while preserving existing account access, history reading, profile editing, privacy, and support.
3. **Mock/Synthetic Data Purge & Real-Data Audit:** Added fail-closed production env checks, eliminated hardcoded pilot IDs and HTTP `406` single-row errors, fixed `/admin/*` sub-route access hooks, backed up local Postgres (`1,583,714` bytes), removed all synthetic seed records & E2E artifacts (`0` synthetic jobs remain), and verified clean empty states visually.
4. **Pre-Production Access Control Ready:** Added `preproduction_access_settings` (`restricted_mode = false` by default), `preproduction_allowlist`, `RESTRICTIVE` RLS write policies, and audited Admin RPCs verified in full E2E testing.
5. **Verification Passed:** Lockfile `pnpm install --frozen-lockfile`, backend `typecheck` + `6/6` tests + `build`, frontend `typecheck` + `131/131` tests + `build`, `40/40` SPA routes + `8/8` assets + `4/4` 404 exclusions, `17/17` headless browser checks, 25-step E2E & anti-bypass suite, and 9-viewport (`320px–1920px`) browser QA including `/admin` & `/admin/employers`.

---

## 2. Release Blockers & Pending Owner Items Before Public Launch

The following items require explicit owner completion or third-party account action before opening to the general public (none are fabricated in code or docs):

1. **Legal Entity, Registered Address & Grievance Officer Details:** Pending owner completion on Terms/Privacy disclosures (as explicitly noted on `/legal/*`, `/privacy`, `/terms`).
2. **Production Domain & Hosting Activation:** Explicit owner authorization required to push/merge `fleetwala-v2-delivery-rebuild` into `real-preproduction-conversion`, deploy Vercel & Render, and execute pre-production/production database migrations (`028`–`031`).
3. **ConnectOTP Production Scale & DLT Verification:** Confirm current ConnectOTP live balance, sender/DLT requirements for high-volume India SMS traffic, and update `MAX_SMS_PER_DAY` before lifting `20/day` initial safety cap.
4. **Custom Transactional SMTP & OAuth Origin Review:** Configure production SMTP in Supabase Auth for email confirmation capacity and verify `https://fleetwala.app/auth/callback` redirect URLs in Google OAuth / Supabase.
5. **Billing Activation (`public.billing_settings.enabled = false`):** Intentionally disabled (`99` INR posting / `10` INR unlock stored server-side only); remains blocked until payment gateway KYC and signed webhook verification are implemented separately.
6. **Pre-Production Gate Activation:** When deploying first to online pre-production, enable `admin_set_preproduction_mode(true)` and add reviewer allowlist entries prior to broader rollout.
