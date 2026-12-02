# FleetWala 2.0 — Isolated Local Review Environment Report

## 1. Local Service Status & Verified URLs

| Service | Status | Verified URL / Port | Purpose |
| :--- | :--- | :--- | :--- |
| **Frontend (Vite React 19)** | PASS (Running) | `http://localhost:3000` | Worker, Employer, Admin & Public UI (`VITE_ISOLATED_LOCAL_ONLY=true`) |
| **Backend API (Express 5)** | PASS (Running) | `http://localhost:5000/api/healthz` | Health & API gateway (proxied via `/api/*`) |
| **Docker Desktop Engine** | PASS (Running) | Engine `29.8.0` (`desktop-linux` WSL 2) | Container host for local Supabase stack |
| **Local Supabase API Gateway (Kong)** | PASS (Running) | `http://127.0.0.1:54321` | Auth (GoTrue), PostgREST (`/rest/v1`), Storage, Realtime |
| **Local Supabase Postgres DB** | PASS (Running) | `postgresql://postgres:postgres@127.0.0.1:54322/postgres` | Baseline `001` + V2 migration `028` applied |
| **Supabase Studio** | PASS (Running) | `http://127.0.0.1:54323` | Visual DB table, RLS, Auth & SQL inspector |
| **Local Email Testing (Mailpit)** | PASS (Running) | `http://127.0.0.1:54324` | Local transactional email capture UI |
| **Standalone WSL PostgreSQL 18** | PASS (Earlier DB Verification) | `127.0.0.1:5433` (`fleetwala_v2_local`) | Offline PostgreSQL check DB (superseded by full Supabase stack on `54322`) |

---

## 2. Database & Migration 028 Verification (`127.0.0.1:54322`)
- Initialized in dedicated CLI workdir `D:\Downloads\Fleet-Wala-Builder\local-supabase` using **only**:
  - `20260101000001_production_baseline_schema.sql` (from `supabase/production/001_production_baseline_schema.sql`)
  - `20260101000028_v2_delivery_hiring_platform.sql` (from `supabase/migrations/028_v2_delivery_hiring_platform.sql`)
- Verified database checks:
  - **Public tables:** 33 (`PASS`)
  - **Tables with RLS enabled:** 33 / 33 (`PASS`)
  - **RLS policies across `public` + `storage`:** 46 (`PASS`)
  - **Auth signup trigger (`fleetwala_auth_user_created`):** Active (`PASS`)
  - **Private Storage bucket (`worker-private-documents`):** Created (`PASS`)
  - **Billing gate (`billing_settings.enabled = false`):** Confirmed disabled (`PASS`)
  - **Empty-state RPC check before seeding (`get_public_published_jobs_v2()`):** Returned 0 rows without error (`PASS`)
  - **Hosted Supabase (`jigbzsaaowtyaqhreplg`):** Untouched; migration `028` was **NOT** applied remotely (`PASS`).

---

## 3. Authentication & Network Isolation Verification
- **Dev-only isolation guard added** in `artifacts/fleetwala/src/lib/supabase.ts` (`VITE_ISOLATED_LOCAL_ONLY=true`): In Vite `DEV` mode, refuses to initialize any Supabase client targeting `jigbzsaaowtyaqhreplg.supabase.co` or any non-local host.
- **Previous hosted `.env.local` backup** stored safely outside Git under `D:\Downloads\Fleet-Wala-Builder\env-backup\`.
- **Headless Chrome E2E Network Audit** (`scratch/e2e_v2_isolated_verify.cjs`):
  - **Requests to `https://jigbzsaaowtyaqhreplg.supabase.co`:** `0` (`PASS`)
  - **Requests to local Supabase (`http://127.0.0.1:54321`):** `484` (`PASS`)
  - **Local Supabase 5xx errors:** `0` (`PASS`)
  - **Uncaught JS exceptions:** `0` (`PASS`)
- **Automated Test Suite (`corepack pnpm --filter @workspace/fleetwala run test`):** `105 / 105 PASS` after final code edits (`0` failed, `0` skipped).
- **Auth & Safety Boundaries Preserved:** Local email/password authentication active; Google OAuth left unconfigured locally (production OAuth untouched); MSG91 SMS OTP deferred; fake OTP absent; billing payments disabled (`enabled = false`).

---

## 4. Real Database End-to-End Workflow Results
All three role workflows executed against `http://localhost:3000` -> `http://127.0.0.1:54321` with real PostgreSQL writes verified across page reloads:
- **Worker Workflow (`worker.local@fleetwala.test`) — PASS:**
  - Email/password login -> `/worker` & `/` dashboard -> `/jobs` (confirmed Delhi NCR default locality match + All India filter) -> Applied to `Pharmacy & Medicine Delivery Partner` -> Accepted scheduled interview on `/interviews` (persisted as `accepted` across reload) -> Sent real chat message on `/messages` -> Verified `/settings` DPDP controls.
- **Employer Workflow (`employer.local@fleetwala.test`) — PASS:**
  - Verified org login (`MetroDispatch Local Logistics Pvt Ltd`) -> `/employer` dashboard -> Created & saved draft delivery job via 7-step wizard template -> `/employer/applicants` shortlisted applicant and progressed `selected -> hired -> joined` -> `/employer/candidates` verified anonymised `FW-*` discovery privacy guard -> Sent persisted chat reply on `/employer/messages`.
- **Admin Workflow (`admin.local@fleetwala.test`) — PASS:**
  - Allowlisted `admin_principals` login -> `/admin` overview -> Verified pending employer `CityCrate Express Local` on `/admin/employers` -> Inspected auto-flagged deposit listing and approved pending listing on `/admin/jobs` -> Verified open `fee_asked` safety report on `/admin/reports` (`user_reports` + `admin_resolve_report`), support ticket on `/admin/support`, and live audit events on `/admin/audit`.

---

## 5. Remaining Blockers / Notes for Owner Review
- **Production Entity Placeholders:** `[OWNER ACTION REQUIRED]` corporate legal entity fields in `artifacts/fleetwala/src/pages/legal.tsx` remain intentional placeholders until public launch.
- **Local OAuth / Payments / SMS:** Google OAuth, Razorpay/Cashfree, and MSG91 OTP are intentionally disabled in the isolated local environment; use the email/password accounts below for immediate review.
- **Keep Docker Desktop Running:** Local Supabase (`127.0.0.1:54321..54324`) runs inside Docker Desktop (`desktop-linux` WSL 2); stopping Docker Desktop stops the local Supabase containers.

---

## 6. Owner Local Login Credentials & Restart Guide

### Isolated Local Test Accounts (Fictional Dev-Only Identities)
- **Worker Account (Primary — Vikram, Delhi NCR → Dwarka, Discoverability OFF):**
  - Email: `worker.local@fleetwala.test`
  - Password: `LocalWorker#2026`
- **Second Worker (Isolation / Discovery ON — Meera, Mumbai → Andheri East):**
  - Email: `worker2.local@fleetwala.test`
  - Password: `LocalWorker2#2026`
- **Employer Account (Primary Verified — MetroDispatch Local Logistics Pvt Ltd):**
  - Email: `employer.local@fleetwala.test`
  - Password: `LocalEmployer#2026`
- **Second Employer (Unverified Pending KYC — CityCrate Express Local):**
  - Email: `employer2.local@fleetwala.test`
  - Password: `LocalEmployer2#2026`
- **Admin Account (Allowlisted in `public.admin_principals`):**
  - Email: `admin.local@fleetwala.test`
  - Password: `LocalAdmin#2026`

### Single Startup Script (After Reboot or Clean Restart)
Run in PowerShell:
```powershell
D:\Downloads\Fleet-Wala-Builder\start-local-v2.ps1
```
This script ensures Docker Desktop is running, starts the isolated local Supabase stack (`D:\Downloads\Fleet-Wala-Builder\local-supabase`), applies the idempotent local seed (`seed_local_v2.mjs`), and starts both Backend (`:5000`) and Frontend (`:3000`).
