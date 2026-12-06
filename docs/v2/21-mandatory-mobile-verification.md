# FleetWala V2 — Mandatory Mobile Verification Architecture

**Status:** Implemented and Verified Locally (Migration 031 + Frontend Routing/Guards + DB Sync Triggers)  
**Branch:** `fleetwala-v2-delivery-rebuild`

---

## 1. Authoritative Verification Rule

FleetWala V2 enforces an authentic Indian mobile number policy backed strictly by Supabase Auth (`auth.users`) rather than any client-editable profile field:

- **Canonical Predicate:** `public.has_verified_mobile(p_user_id uuid default auth.uid())` checks:
  - `u.phone_confirmed_at IS NOT NULL`
  - `public.normalize_verified_indian_mobile(u.phone) IS NOT NULL` (`^\+?91[6-9][0-9]{9}$`, normalized to `+91XXXXXXXXXX`)
- **Authoritative Status RPC:** `public.get_my_verification_status()` returns:
  - `user_id`, `email_verified`, `phone_verified`, `verified_phone_masked` (`+91 ******XXXX`), and `preproduction_authorized`
- **No Forged Client Phone Numbers:**
  - `public.enforce_worker_mobile_and_privacy_guard()` (`BEFORE INSERT OR UPDATE ON public.workers`) overwrites `NEW.phone_e164` exclusively from verified `auth.users` rows (`NULL` if unverified) and raises `SQLSTATE 42501` if an unverified non-admin worker attempts to enable `discoverable`, `public_profile_opt_in`, or `allow_direct_discovery_invites`.
  - `public.on_auth_user_phone_updated()` (`AFTER UPDATE OF phone, phone_confirmed_at ON auth.users`) synchronizes `workers.phone_e164` automatically whenever OTP linking or mobile change completes.
  - Client payload `phone_e164` assignment in `saveLiveWorkerProfileV2` (`artifacts/fleetwala/src/lib/repo.ts`) and unverified phone text input in `worker-onboarding.tsx` were removed.

---

## 2. Role & Feature Enforcement Matrix

| Role / State | Allowed Without Verified Mobile | Blocked & Gated via `/verify-mobile` (Client + PostgreSQL) |
|---|---|---|
| **Public Visitor** | Browse landing (`/welcome`, `/`), search/filter jobs (`/jobs`, `/jobs/:id`), legal/help/privacy pages | Job apply prompts `/login` or `/verify-mobile` |
| **Worker (Signed in, Mobile OTP verified)** | Direct onboarding (`/onboarding/worker`) and all worker features with zero duplicate OTP | N/A (already verified) |
| **Worker (Email / Google, Unverified mobile)** | Browsing jobs, viewing saved jobs, reading existing `/applications`, `/interviews`, `/messages` history, editing `/profile` (`discoverable=false`), `/settings` DPDP exports/deletion, password recovery, `/support` | Applying (`apply_to_job`, `apply_to_job_v2`), enabling `discoverable=true` (`set_worker_discoverability`, `save_worker_profile`, direct `PATCH /rest/v1/workers`), accepting hiring invitations (`respond_to_candidate_invitation(true)`), accepting/rescheduling interviews, sending new chat messages (`send_message`), activating new onboarding |
| **Employer (Mobile OTP verified)** | Direct `/onboarding/employer` and recruiter tools (subject separately to organization KYC approval) | N/A |
| **Employer (Email / Google, Unverified mobile)** | Existing org membership read (`get_current_employer_org`), viewing existing jobs/applicants/interviews/messages, closing/pausing existing listings, viewing/updating company profile name & settings | Registering a brand-new organization (`register_employer`), submitting jobs (`submit_job`), resuming paused jobs, sending candidate/application invitations, scheduling interviews, advancing application stages, initiating/sending chat messages |
| **Admin (`public.admin_principals`)** | Allowlisted admins retain moderation & governance access on `/admin*` | Protected strictly by `public.is_admin()` |

*(Employer organization KYB/KYC `verification_state` — `pending` / `info_required` / `verified` / `rejected` / `suspended` — remains strictly separated from recruiter personal mobile verification.)*

---

## 3. `/verify-mobile` UX & Account Conflict Handling

- **Route:** `GET /verify-mobile` (`artifacts/fleetwala/src/pages/auth/verify-mobile.tsx`), bilingual headings:
  - English: `"Verify your mobile number"`
  - Hindi: `"अपना मोबाइल नंबर वेरिफाई करें"`
- **OTP Form:** Reuses `<MobileOtpForm mode="link" />` (`+91` prefix locked, 10-digit `[6-9]\d{9}` validation, 6-digit OTP verification via `supabase.auth.updateUser({ phone })` -> `verifyOtp({ type: 'phone_change' })`, 30s cooldown countdown, and Change Number action).
- **No Unverified Bypass:** Users routed from protected actions return strictly via sanitized relative `?next=` paths (`sanitizeNextPath`) after session/role refresh (`auth.refreshSession()` + `refreshRole()`).
- **Phone Conflict Protection:** If `phone_exists` occurs when linking a mobile number already owned by another account, `formatAuthError` and `/verify-mobile` never merge or overwrite existing accounts — users are instructed to either try another number or sign in directly using their existing mobile account.
- **Safe Mobile Change:** Settings (`/settings`) and Company Profile (`/employer/company`) provide links to `/verify-mobile?change=1&next=...` using OTP verification before switching numbers.
