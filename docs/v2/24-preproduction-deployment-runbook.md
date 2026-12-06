# FleetWala V2 — Controlled Pre-Production Deployment Runbook

**Current Status:** Prepared locally as `fleetwala-v2.0.0-rc1` on `fleetwala-v2-delivery-rebuild`. **Do NOT deploy automatically without explicit owner approval.**

---

## 1. Supabase Environment Separation Strategy

1. **Hosted Staging / Pre-Production (`jigbzsaaowtyaqhreplg`):**
   - Treat existing project `jigbzsaaowtyaqhreplg` strictly as the **hosted pre-production/staging environment** — never as the final public production database if clean separation is desired.
   - Before deploying V2 to `jigbzsaaowtyaqhreplg`:
     1. Take a full `pg_dump` backup.
     2. Inspect existing rows in `employers`, `jobs`, `workers`, and `auth.users` and archive/remove any historic staging test fixtures.
     3. Apply incremental V2 migrations **in exact order**: `028` -> `029` -> `030` -> `031`.
     4. Enable controlled reviewer access in SQL:
        ```sql
        select public.admin_set_preproduction_mode(true, 'Controlled online pre-production launch');
        select public.admin_upsert_preproduction_allowlist(p_email := '<OWNER_REVIEWER_EMAIL>', p_role_hint := 'reviewer', p_note := 'Owner reviewer');
        ```
2. **Dedicated Clean-Room Public Production Supabase (Recommended at Public Launch):**
   - Provision a fresh project (e.g. Mumbai `ap-south-1`).
   - Run `supabase/production/001_production_baseline_schema.sql` followed cleanly by `028` -> `029` -> `030` -> `031`.
   - Note: never run `supabase/migrations/001..026` verbatim on a fresh project (see `supabase/production/README.md`).

---

## 2. Backend (`api.fleetwala.app` on Render) Required Environment

Configure in Render secret store (never commit `.env.local` or keys):

- `NODE_ENV=production`
- `PORT=5000`
- `CORS_ORIGIN=https://fleetwala.app,https://www.fleetwala.app`
- `ENABLE_PHONE_AUTH=true`
- `SMS_PROVIDER=connectotp`
- `CONNECTOTP_MODE=live`
- `CONNECTOTP_SECRET_KEY=sk_live_...` *(never `sk_test_` in production; blocked server-side)*
- `ALLOW_SIMULATED_SMS_TEST_MODE=false`
- `ENABLE_CONTROLLED_LIVE_SMS_TEST=false`
- `LOCAL_TEST_SMS_ENABLED=false`
- `SUPABASE_URL=https://<target-project>.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY=<service-role-secret>`
- `SUPABASE_AUTH_SMS_HOOK_SECRET=v1,whsec_<matching-supabase-hook-secret>`
- Rate limit settings: `SMS_RESEND_COOLDOWN_SECONDS=30`, `MAX_SMS_PER_PHONE_PER_HOUR=5`, `MAX_SMS_PER_PHONE_PER_DAY=10`, `MAX_SMS_PER_DAY=20` *(raise only when production SMS budget & credits permit)*.

---

## 3. Supabase Auth (`send_sms` Hook & OAuth)

1. Configure **Authentication -> Hooks -> Send SMS Hook** (`HTTP`) pointing to `https://api.fleetwala.app/api/auth/sms-hook` with the exact `v1,whsec_...` secret.
2. Confirm redirect URLs include `https://fleetwala.app/auth/callback` and `https://www.fleetwala.app/auth/callback`.
3. Configure custom transactional SMTP before opening Email signup to real users (to avoid Supabase's default ~3–4/hr email rate limit).

---

## 4. Frontend (`fleetwala.app` on Vercel) Required Environment

- `VITE_ENABLE_LIVE=true` *(note: production builds fail closed to `<LiveSetup />` if unset or missing Supabase config)*
- `VITE_SUPABASE_URL=https://<target-project>.supabase.co`
- `VITE_SUPABASE_PUBLISHABLE_KEY=<target-publishable-key>`
- `VITE_API_URL=https://api.fleetwala.app`

---

## 5. Rollback Procedure

1. If pre-production lock or regression needs instant containment:
   - Toggle `select public.admin_set_preproduction_mode(true, 'Emergency lockdown');` or revert `ENABLE_PHONE_AUTH=false` on Render `/auth/capabilities` (mobile OTP UI degrades safely to Google/Email without crashing).
   - Restore pre-deployment `pg_dump` snapshot if schema rollback is required.
   - Roll back Vercel/Render to prior known-good deployment commit (`real-preproduction-conversion`).
