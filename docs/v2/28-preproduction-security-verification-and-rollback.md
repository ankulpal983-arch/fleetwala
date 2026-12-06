# FleetWala V2 — Pre-Production Security Verification, Audit Matrix & Rollback Plan

**Latest Local Code & Rehearsal Verification Baseline:** Verified on branch `fleetwala-v2-delivery-rebuild` with Migration `032`, backend SMS allowlist enforcement (`sms-hook.ts` + `sms-security-store.ts`), and frontend `<PreproductionRestricted />` (`App.tsx` + `public.tsx`).

---

## 1. Multi-Layer Pre-Production Isolation Architecture

When `public.preproduction_access_settings.restricted_mode = true`:

| Layer | Enforcement Mechanism | Unapproved / Anonymous Behavior | Verified Evidence |
|---|---|---|---|
| **Database RLS (`031` + `032`)** | `AS RESTRICTIVE FOR ALL TO anon, authenticated USING (public.is_preproduction_authorized()) WITH CHECK (public.is_preproduction_authorized())` across all 30 hiring, profile, employer, application, chat, invitation, notification, support, and billing tables | Zero readable rows (`0` rows) & zero writes even if direct REST query targets PostgREST | Rehearsal on `rehearsal_v2`: `0` rows returned for `anon` and unapproved user `5733aa5f-...` |
| **Database RPCs (`031` + `032`)** | `is_preproduction_authorized()` & `require_preproduction_access()` enforced in `get_public_published_jobs`, `get_public_published_jobs_v2`, `discover_workers`, `discover_candidates`, `get_current_employer_org`, `get_employer_applicants`, `get_worker_applications`, `get_user_conversations`, `get_worker_candidate_invitations`, `get_employer_candidate_invitations`, `manage_employer_team_member`, `mark_notification_read`, `mark_all_notifications_read`, `report_entity`, `update_interview_outcome`, `set_application_status`, and all `031` write RPCs | Public RPCs return `0` rows; authenticated data/mutation RPCs raise `42501` (`Pre-production access is currently restricted to approved reviewers.`) | Rehearsal on `rehearsal_v2`: `ANON_V1_RPC=0`, `ANON_V2_RPC=0`, `get_worker_applications()` raised `42501`; admin `4346529e-...` & allowlisted tester saw `1` job |
| **SMS OTP Hook (`032` + `sms-hook.ts`)** | `public.is_sms_phone_allowlisted(text)` (granted only to `postgres, service_role`) + `PREPRODUCTION_SMS_ALLOWLIST_ONLY` / `PREPRODUCTION_ALLOWED_PHONES` executed **before** `reserveSlot()` and ConnectOTP HTTP dispatch; DB unreachable fails closed (`503`) | Returns HTTP `403` (`503` if DB down), **0** ConnectOTP requests, **0** live SMS credits consumed | `sms-hook.test.ts` Test #7 (`403` blocked + `0` upstream calls, `503` fail-closed) + `rehearsal_v2` `is_sms_phone_allowlisted` (`t|f` vs `t|t`) |
| **Frontend Router ([App.tsx](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/App.tsx))** | When `authReady && session && !roleStatus.isAdmin && !roleStatus.preproductionAuthorized`, renders `<PreproductionRestricted />` (`screen-preprod-restricted`) across app routes (allowing `/support`, `/privacy`, `/terms`, `/auth/callback`) with Sign Out action | Blocks accidental workspace UI render and clarifies private testing mode with working Sign Out | `tsc` + `vite build` + `mandatory-mobile-and-release.test.ts` Test #7 |
| **Verified Mobile Mandate (`031` + `032`)** | `has_verified_mobile(auth.uid())` required before worker discoverability opt-in, applying (`apply_to_job`, `apply_to_job_v2`), responding to invites/interviews, employer registration/team updates, job submission/state changes, scheduling/updating interviews, status changes (`set_application_status`, `set_application_status_v2`), chat creation, or messaging; `workers.phone_e164` synced strictly from `auth.users.phone_confirmed_at` | Unverified mobile actions fail with `42501` at DB layer and route users to `/verify-mobile` | Verified across `031` + `032` + `mandatory-mobile-and-release.test.ts` |
| **Billing Lock** | `billing_settings.enabled = false` preserved across `028`–`032`; payment tables gated under restrictive RLS | Free pre-production mode preserved | Verified in `rehearsal_v2`: `billing_settings.enabled = f` |

---

## 2. Automated Verification Matrix

| Suite | Command | Status | Scope / Coverage |
|---|---|---|---|
| **API Server Typecheck** | `corepack pnpm --filter @workspace/api-server run typecheck` | PASS | Zero TS errors |
| **API Server Security & ConnectOTP Tests** | `corepack pnpm --filter @workspace/api-server run test` | PASS (`7/7`, `0` skipped) | Key guards (`sk_test_`/`live_test`/prod), HMAC signatures, replay (`409`), PG persistence & 5-way concurrency, hourly/daily/global rate caps, timeout no-retry + DB outage fail-closed (`503`), and pre-production SMS allowlist (`403` + fail-closed `503`) |
| **API Server Bundle** | `corepack pnpm --filter @workspace/api-server run build` | PASS | `dist/index.mjs` bundled cleanly |
| **Frontend Typecheck** | `corepack pnpm --filter @workspace/fleetwala run typecheck` | PASS | Zero TS errors |
| **Frontend & RLS Regression Suite** | `corepack pnpm --filter @workspace/fleetwala run test` | PASS (`132/132` across `5` suites, `0` skipped) | Delivery domain/matching rules, employer & chat RLS negatives, runtime white-screen regression, `031` & `032` mobile/isolation checks |
| **Frontend Production Build** | `corepack pnpm --filter @workspace/fleetwala run build` | PASS | Built `dist/public` cleanly |
| **Vercel SPA Route Simulation** | `corepack pnpm --filter @workspace/fleetwala run test:routes -- --serve-dist` | PASS (`40/40` SPA, `8/8` assets, `4/4` exclusions) | Validates `/verify-mobile`, `/jobs/:id`, `/employer/*`, `/admin/*` fallback & 404 exclusions |
| **Browser Smoke E2E** | `corepack pnpm --filter @workspace/fleetwala run test:browser` | PASS (`17/17`) | Headless Chromium verification across public, auth, onboarding, worker, employer, admin, legal routes |
| **Secret Scan** | `git grep` secret pattern scan on tracked repository files | PASS (`0` real secrets) | Confirms zero `sk_live_`, `sk_test_`, service-role keys, or live webhook secrets committed |
| **Hosted Migration Rehearsal** | `rehearsal_v2` restore + `028`–`032` + SQL assertions | PASS | Verified on exact hosted snapshot (`schema.sql` + `data.sql` from `jigbzsaaowtyaqhreplg`) |
| **Hosted Cutover Execution** | Render / Vercel / Supabase Dashboard / ConnectOTP Live Test | **BLOCKED (Owner Dashboard Required)** | Awaiting owner execution of consolidated checklist in [27-hosted-environment-and-authentication-configuration.md](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/docs/v2/27-hosted-environment-and-authentication-configuration.md) |

---

## 3. Rollback & Incident Containment Plan

### Scenario A — Emergency Lockdown (Keep Site Online to Admins/Reviewers Only)
Run in Supabase SQL Editor and/or Render:
```sql
select public.admin_set_preproduction_mode(true, 'Emergency lockdown');
```
And on Render, keep `PREPRODUCTION_SMS_ALLOWLIST_ONLY=true` (or set `ENABLE_PHONE_AUTH=false` to immediately disable all outgoing SMS OTP dispatches without breaking Google/Email login).

### Scenario B — Roll Back Application Code to V1 (`real-preproduction-conversion`)
1. In **Vercel**: re-promote the previous `real-preproduction-conversion` (`3c2ddbe`) deployment (or reset project branch to `real-preproduction-conversion`).
2. In **Render**: redeploy `real-preproduction-conversion` (`3c2ddbe`).
3. In **Supabase Auth**: disable the `Phone` provider toggle and remove/disable the `Send SMS` hook so V1 behavior resumes immediately.

### Scenario C — Roll Back Database to Pre-V2 Snapshot (If Needed After Cutover)
The complete pre-cutover snapshot was verified via local clean restore (`rehearsal_v2`, exit `0`) and resides outside Git at:
- `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\schema.sql`
- `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\data.sql`
- `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\roles.sql`
*(Take a fresh delta backup right before restoring if any new V2 test data was written after cutover.)*

---

## 4. Final GO / NO-GO Verdicts

- **Public Launch:** **NO-GO** (by authorization — unrestricted public traffic, payments, custom SMTP volume scale, and commercial launch are explicitly out of scope).
- **Autonomous Blind Mutation of Currently Live V1 DB (`jigbzsaaowtyaqhreplg`) Alone:** **NO-GO** (`031` mobile verification gate requires coordinated V2 Render/Vercel/Send-SMS-Hook deployment).
- **Repository, Migrations (`028`–`032`), Hardening & Release Branch (`fleetwala-v2-delivery-rebuild`):** **GO** — ready for coordinated owner cutover per [27-hosted-environment-and-authentication-configuration.md](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/docs/v2/27-hosted-environment-and-authentication-configuration.md).
