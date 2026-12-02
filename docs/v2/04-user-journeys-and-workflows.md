# FleetWala 2.0 — User Journeys & Workflows

## 1. Entry & Authentication Journey (`/welcome`, `/login`, `/signup`)
1. Visitors land on `/welcome` (`Welcome`) with a city + delivery category search widget, dual-intent buttons (`I want a delivery job` → `/signup?role=worker`, `I want to hire delivery workers` → `/signup?role=employer`), live approved jobs preview (`getLiveJobs()`), 14 controlled delivery categories, and safety/privacy guarantees.
2. Auth pages (`/login`, `/signup`) support Google OAuth, GitHub OAuth, and Email + Password via Supabase Auth PKCE (`/auth/callback`). MSG91 SMS OTP remains intentionally disabled pre-production.
3. Account role is always verified on the backend (`public.resolveUserRoleStatus()` querying `admin_principals`, `employer_memberships`, and `worker_profiles`), never client flags.

## 2. Worker Journey (`/` · `/jobs` · `/onboarding/worker`)
1. **7-Step Progressive Onboarding (`/onboarding/worker`)**: Basic Info (EN/HI preference, age 18+ confirmation) → India Location & 15 km Radius (optional local browser GPS city matcher, PIN) → Delivery Preferences (up to 6 of 14 categories, employment type, shift) → Vehicle & Driving Licence (boolean DL check; zero Aadhaar/ID scans) → Experience & Expected Pay → Privacy Default OFF (`discoverable = false`) → Profile Preview & Sync (`saveLiveWorkerProfileV2`). Supports *Save & finish later* via `localStorage` + live backend sync.
2. **Worker Home (`/`) & Advanced Search (`/jobs`)**:
   - Deterministic 100-point rule matching (`evaluateJobMatch`): Location (30), Vehicle (25), Category (15), Employment/Shift (10), Availability (10), Experience (10), gated strictly by mandatory Driving Licence eligibility.
   - Multi-filter delivery directory (`ALL_CITIES`, `getLocalitiesForCity`, 5–40 km radius, 14 categories, 7 employment types, 7 delivery modes, compensation mode, fresher/company vehicle/fuel-EV/no-DL/verified employer toggles).
3. **Job Detail & Apply (`/jobs/:id`)**: Fixed vs variable compensation breakdown, deterministic match summary, Safety Report dialog (`submitLiveSafetyReport`), One-tap or Screening Question Apply (`applyToLiveJob`), and sticky mobile CTA.
4. **7-Stage Application Tracking, Interviews & Chat (`/applications`, `/interviews`, `/messages`)**:
   - Tracks `applied → viewed → shortlisted → interview_scheduled → selected → hired → joined` (plus `rejected` / `withdrawn`).
   - Workers can confirm, request reschedule, or decline interviews (`respondToLiveInterview`), chat cleanly in-app (`sendLiveMessage`), and report abuse/fee demands.
5. **Settings & DPDP Controls (`/profile`, `/settings`)**: Bilingual EN/HI switch, discoverability consent toggle (`setLiveWorkerDiscoverability`), DPDP Data Export (`data_export`) and Account Erasure (`account_deletion`) via `submitLiveWorkerAccountRequest`.

## 3. Employer Journey (`/employer/*` · `/onboarding/employer`)
1. **5-Step Organization Onboarding (`/onboarding/employer`)**: Recruiter Details → Legal Business Details (10 `EMPLOYER_BUSINESS_KINDS`, city, optional GSTIN) → Delivery Hiring Scope → Zero-Fee & Privacy Pledge → Workspace Summary (`registerLiveEmployer`).
2. **Hiring Overview (`/employer`)**: Date-filtered pipeline metrics (`Today / 7d / 30d / All`), 7-stage horizontal funnel, recent applicants.
3. **7-Step Job Posting Wizard & Templates (`/employer/jobs`)**: Reusable templates + Duplicate Draft + 7-step form enforcing `isDeliveryJobAllowed` and `detectSuspiciousListingClaims`, with 8 status filter tabs (`all`, `draft`, `pending`, `approved`, `paused`, `closed`, `rejected`, `flagged`).
4. **Applicants Pipeline & Discovery (`/employer/applicants`, `/employer/candidates`, `/employer/interviews`)**:
   - Switchable List & 7-stage Pipeline Board, private recruiter notes, bounded bulk shortlist (max 25), interview scheduler (`scheduleLiveInterview`), and outcome updates (`updateLiveInterviewOutcome`).
   - Candidate Discovery shows anonymised `FW-*` cards, saved shortlist bookmarking, and job-comparison ranking (`evaluateJobMatch`).
   - Phone/WhatsApp buttons remain locked (`billing_settings.enabled = false`).

## 4. Admin Trust & Operations Journey (`/admin/*`)
1. Allowlisted `admin_principals` access `/admin`, `/admin/employers`, `/admin/jobs`, `/admin/reports`, `/admin/support`, `/admin/audit`.
2. Supports Employer KYC (`verified`, `info_required`, `rejected`, `suspended` with mandatory reason), Fee-Flagged Job Moderation, Safety Report investigation, Support ticket resolution, and audit log filtering.
