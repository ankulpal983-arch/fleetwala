# FleetWala 2.0 — Security, Privacy & Compliance Check

## 1. Authentication, Authorization & RLS Boundaries
- **Role Resolution**: Roles resolve server-side via PostgreSQL (`admin_principals`, `employer_memberships`, `worker_profiles`). Client code never elevates privileges.
- **Employer Multi-Tenant Isolation**: Organization jobs, applicants, private `application_notes`, and `interviews` validate `employer_memberships` ownership in database RLS and `SECURITY DEFINER` RPCs (verified via local PostgreSQL 18 and `rls-negative.test.ts`).
- **Worker Privacy & Discovery**:
  - `worker_profiles.discoverable` defaults to `false`.
  - Employer Candidate Discovery displays cryptographic `FW-*` codes, locality, experience, vehicle, and boolean driving licence eligibility — never personal phone numbers, emails, or Aadhaar numbers.
  - Direct Call/WhatsApp buttons in Employer Messages remain locked (`billing_settings.enabled = false`).

## 2. DPDP Act 2023 & Worker Protections
- **Zero Aadhaar / Government ID Collection**: Onboarding and profile forms collect zero Aadhaar/PAN numbers or ID document uploads.
- **Atomic Daily Application Limit**: Workers are limited to 20 active applications per IST calendar day cleanly.
- **Data Rights (`/settings`)**: Workers can toggle discoverability anytime, log DPDP `data_export` requests, and submit `account_deletion` erasure requests (`submitLiveWorkerAccountRequest`).
- **Prohibited Fee & Scam Enforcement**: Client validation (`detectSuspiciousListingClaims`), PostgreSQL `028` auto-flag triggers, worker 1-tap `Report job` / `Report chat` actions (`submitLiveSafetyReport`), and Admin `/admin/reports` escalation triage protect workers against upfront registration fee demands.

## 3. PWA Cache & Bundle Hygiene
- Production bundles in `artifacts/fleetwala/dist/public/assets/*.js` scanned clean (0 secret/service-role key matches).
- `public/sw.js` caches only public static/shell assets network-first, bypassing `/api`, `/admin`, `/employer`, `/auth/`, `/onboarding/`, `/messages`, `/notifications`, `/applications`, `/interviews`, `/profile`, `/settings`, and `supabase.co`.
- `logout()` (`src/lib/auth-context.tsx`) clears React Query cache (`queryClient.clear()`), dispatches `CLEAR_CACHES` to any active Service Worker, and purges `window.caches`.
