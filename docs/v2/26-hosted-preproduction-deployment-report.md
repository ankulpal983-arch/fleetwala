# FleetWala V2 — Hosted Pre-Production Deployment Report

**Release Branch:** `fleetwala-v2-delivery-rebuild`  
**Baseline Release Candidate:** `fleetwala-v2.0.0-rc1` (`3bc4cb0`) + Pre-Production Isolation Hardening (`032`)  
**Existing Live V1 Branch (Preserved Untouched):** `real-preproduction-conversion` (`3c2ddbe`)  
**Hosted Project Audited:** `jigbzsaaowtyaqhreplg` (`ap-northeast-1`, Postgres `17.12.0.000`, `ACTIVE_HEALTHY`)

---

## 1. Executive Deployment Summary & Live Cutover Safety Decision

All code, database migrations (`028`–`032`), API security guards, UI pre-production gate (`<PreproductionRestricted />`), full hosted database backup, isolated restoration rehearsal (`rehearsal_v2`), build, route, browser, and automated security suites completed cleanly **without modifying or breaking the currently live V1 production site (`https://fleetwala.app` / `https://api.fleetwala.app`)**.

**Why Hosted Services Were Prepared & Rehearsed Rather Than Unilaterally Cut Over:**
1. **Tool/Credential Boundaries:** On this machine, Vercel CLI is logged out (`> Logged out`), no Render CLI/API credential is present, and hosted secrets (ConnectOTP `sk_live_...`, hosted `DATABASE_URL` password, Supabase `send_sms` Hook `v1,whsec_...` secret, custom SMTP credentials, and Google OAuth client secret) are configured only in the owner's remote dashboards.
2. **Database-App Lockstep Safety Finding:** Rehearsal proved that Migration `031` enforces `has_verified_mobile()` on hiring mutations (`apply_to_job`, `submit_job`, `save_worker_profile`, etc.) while **all 11 existing accounts on `jigbzsaaowtyaqhreplg` currently have `phone_confirmed_at = NULL`**, and the currently live V1 site (`3c2ddbe`) has **neither** `/verify-mobile` nor `/api/auth/capabilities` (currently returning `404` on `https://api.fleetwala.app/api/auth/capabilities`). Pushing `031` onto `jigbzsaaowtyaqhreplg` *before* updating Render and Vercel together would break hiring actions on live V1 `fleetwala.app`.
3. **Result:** The hosted database snapshot was dumped locally outside Git, restored into an isolated local Postgres database (`rehearsal_v2`), migrated cleanly through `028`–`032`, verified under `restricted_mode = true`, and documented into one exact sequential **Owner Cutover Checklist** (see [27-hosted-environment-and-authentication-configuration.md](file:///D:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/docs/v2/27-hosted-environment-and-authentication-configuration.md)).

---

## 2. Live Infrastructure Baseline (Verified Read-Only)

| Surface | Target | Observed Baseline State | Verdict |
|---|---|---|---|
| **GitHub `main`** | `origin/main` | `661484b0f562a192f65f2a204c9970cd24287baf` | Preserved untouched |
| **GitHub Live V1** | `origin/real-preproduction-conversion` | `3c2ddbeb5dc8d18ce37a28cb70ea91d7a8a7a8e7` | Preserved untouched |
| **GitHub V2** | `origin/fleetwala-v2-delivery-rebuild` | Pushed with V2 + `032` security hardening | Updated cleanly |
| **Frontend Live** | `https://fleetwala.app/` | HTTP `200` (`4218` bytes, serving V1) | Live V1 undisturbed |
| **Backend Live** | `https://api.fleetwala.app/api/healthz` | HTTP `200` `{"status":"ok"}` (after Render free-tier cold wake) | Live V1 healthy |
| **Backend Capabilities** | `https://api.fleetwala.app/api/auth/capabilities` | HTTP `404` (V1 lacks ConnectOTP hook routes) | Expected pre-cutover |
| **Hosted Auth Settings** | `https://jigbzsaaowtyaqhreplg.supabase.co/auth/v1/settings` | `google: true`, `email: true`, `phone: false`, `disable_signup: false` | Phone off until V2 cutover |
| **Hosted Migrations** | `supabase migration list` | `001` through `027` applied cleanly | Ready for `028`–`032` |
| **Secondary Project** | `erokaspdlezixiqnlhav` (`DekiveryHire`) | `INACTIVE` (`ap-southeast-2`) | Available if isolated staging DB desired |

---

## 3. Full Hosted Backup & Isolated Migration Rehearsal

### 3.1 Full Hosted Snapshot Backup (Stored Outside Git)
Created via authenticated Supabase CLI against `jigbzsaaowtyaqhreplg` (`Postgres 17.12`):
- `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\schema.sql` (`308,411` bytes — schemas `public, auth, storage`)
- `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\data.sql` (`298,465` bytes — schemas `public, auth, storage, supabase_migrations`)
- `D:\Downloads\Fleet-Wala-Builder\hosted-backups\jigbzsaaowtyaqhreplg\roles.sql` (`297` bytes)

### 3.2 Hosted Data Inventory & Classification (`rehearsal_v2`, Read-Only Masked Audit)

| Table | Row Count | Classification & Integrity Findings | Action |
|---|---|---|---|
| `auth.users` | `11` | **7 genuine Gmail accounts** (including 1 admin `4346529e-...`) + **4 legacy staging fixtures** (`11111111...`–`44444444...` on `@fleetwala.internal`/`@fleetwala.test`, unconfirmed) | All preserved safely (`0` confirmed phones yet) |
| `public.user_accounts` | `8` | 7 active accounts + admin linkage | Preserved |
| `public.admin_principals` | `1` | Active administrator (`4346529e-...`) | Preserved |
| `public.workers` | `3` | Genuine tester worker profiles (`Ank***` x2, `Dee***`, all Delhi NCR) | Preserved; `phone_e164` normalized safely |
| `public.employers` | `1` | Genuine V1 verified employer (`af42f70c-...`, `flipkart`, `verified`) | Preserved |
| `public.employer_memberships` | `1` | Active owner membership for `flipkart` | Preserved |
| `public.jobs` | `1` | Genuine published V1 job (`3595cdb6-...`: `delivery hiring for delhi ncr`, `Delhi NCR`) | Preserved |
| `public.job_applications` | `2` | Genuine application rows | Preserved |
| `public.conversations` / `messages` | `2` / `6` | Genuine V1 hiring chat history | Preserved |
| `public.candidate_invitations` | `4` | Genuine invitation history | Preserved |
| `public.notifications` / `audit_log` | `44` / `43` | Genuine operational logs/notifications | Preserved |
| `public.billing_settings` | `1` | `enabled = false` (free mode preserved) | Preserved (`enabled = false`) |
| `storage.buckets` / `objects` | `1` / `0` | Private `worker-private-documents` (`public = false`) | Preserved |
| `supabase_migrations.schema_migrations` | `27` | Exact baseline `001`–`027` | Matches repo `001`–`027` |

### 3.3 Incremental V2 Migration Rehearsal (`028` -> `032` on `rehearsal_v2`)
Restored `schema.sql` + `data.sql` into isolated Docker database `rehearsal_v2` (`ON_ERROR_STOP=1` -> exit `0`) and applied migrations sequentially:
1. `028_v2_delivery_hiring_platform.sql` — **OK**
2. `029_delivery_only_publishing_and_search_hardening.sql` — **OK**
3. `030_sms_rate_limits_and_replay_protection.sql` — **OK**
4. `031_mandatory_verified_mobile_and_release_hardening.sql` — **OK** (`SET LOCAL ROLE postgres` trigger permission on `auth.users` also verified cleanly; note hosted Supabase SQL Editor / `supabase_admin` should be used if hosted CLI role raises `must be owner of relation users`)
5. `032_preproduction_complete_isolation_and_sms_allowlist.sql` — **OK**

**Post-Migration Rehearsal Counts (`rehearsal_v2`):**  
`auth.users=11`, `workers=3`, `employers=1`, `jobs=1` (`delivery hiring for delhi ncr`), `job_applications=2`, `conversations=2`, `messages=6`, `billing_settings.enabled=false` — **zero data loss, zero constraint failures.** After verification, `rehearsal_v2` was cleanly dropped.
