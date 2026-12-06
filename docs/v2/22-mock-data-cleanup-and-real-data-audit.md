# FleetWala V2 — Mock Data Cleanup & Real-Data Audit

**Status:** Cleaned & Verified Locally  
**Pre-Cleanup Backup:** `C:\Users\ankul\.gemini\antigravity\brain\1f38b1fa-6ee7-4b6f-8086-2679505c5eb1\scratch\local_v2_pre_cleanup_backup.sql` (1,583,714 bytes)

---

## 1. Frontend Real-Data Hardening

- **Fail-Closed Production Live Gate:** Added `releaseMisconfigured` (`import.meta.env.PROD && (!liveRequested || !supabaseConfigured)`) in `artifacts/fleetwala/src/lib/supabase.ts` wired into `App.tsx`, guaranteeing built release bundles render `<LiveSetup />` rather than falling back silently to offline stores if environment variables are misconfigured.
- **Public Job Feed Error Surface:** Updated `getLiveJobs()` in `artifacts/fleetwala/src/lib/repo.ts` to throw on PostgREST query error rather than masking DB/network failures as an empty list, enabling explicit `ErrorState` retry banners.
- **Eliminated Hardcoded Pilot Identifiers & HTTP 406 Errors:**
  - Removed `PILOT_EMPLOYER_ID` (`'emp-ghartak'`) imports and references from `artifacts/fleetwala/src/pages/employer.tsx`.
  - Replaced remaining non-delivery sample strings (`cold-room picker`, `Hub sorter`, `Night hub supervisor`) inside `artifacts/fleetwala/src/lib/fixtures.ts` (`makeSeed()` kept solely for deterministic unit tests; `PilotProvider` initializes `makeEmptyState()` with zero fake jobs/employers).
  - Updated `getLiveWorkerProfile()` in `repo.ts` from `.single()` to `.maybeSingle()` so Admin/Employer/un-onboarded users no longer trigger PostgREST HTTP `406` responses.
  - Fixed `useAdminAccess()` in `admin.tsx` to read synchronous `useAuth()` readiness/role state, eliminating false `"Administrator Access Denied"` renders on `/admin/employers`, `/admin/jobs`, `/admin/reports`, `/admin/audit`, and `/admin/support`.

---

## 2. Isolated Local Database Inventory & Surgical Cleanup

Before cleanup, the isolated local database (`127.0.0.1:54322`) held 9 auth accounts (`5` from `seed_local_v2.mjs`, `1` simulated OTP QA account, and owner manual accounts), 13 seeded jobs, 6 test applications, 2 seeded employers (`MetroDispatch Local Logistics Pvt Ltd`, `CityCrate Express Local`), and sample reports/tickets.

After creating a full `pg_dump` backup, synthetic local seed records, QA test rows, and disposable E2E verification rows were removed cleanly while preserving schema, RLS policies, functions, `billing_settings`, `admin_principals`, and owner-created accounts:

| Table | Before Cleanup | After Cleanup (Clean Local Review State) |
|---|---|---|
| `public.jobs` | 13 | **0** |
| `public.job_applications` | 6 | **0** |
| `public.interviews` | 1 | **0** |
| `public.conversations` | 1 | **0** |
| `public.candidate_invitations` | 1 | **0** |
| `public.user_reports` | 1 | **0** |
| `public.support_tickets` | 1 | **0** |
| `public.employers` | 3 (2 seed + 1 owner test org) | **1** (owner test org, `0` jobs) |
| `public.workers` | 4 (2 seed + 1 QA OTP + 1 owner) | **1** (owner profile, unverified `phone_e164` cleared to `NULL`) |
| `public.admin_principals` | 1 | **1** (`admin.local@fleetwala.test`) |
| `public.billing_settings` | 1 (`enabled = false`) | **1** (`enabled = false`, `99` / `10` INR) |

Live browser verification after cleanup confirmed clean empty states on `/` (`"No delivery jobs available right now"` / `View all (0)`), `/admin` (`Awaiting review: 0`, `Open tickets: 0`), and `/admin/jobs` (`Pending (0)`, `Flagged (0)`, `Approved (0)`).
