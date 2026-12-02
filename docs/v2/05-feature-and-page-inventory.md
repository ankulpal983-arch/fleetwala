# FleetWala 2.0 — Feature & Route Inventory

| Route | Component | Guard | Key V2 Capabilities |
| :--- | :--- | :--- | :--- |
| `/welcome` | `Welcome` (`public.tsx`) | Public | Hero city+category search, dual worker/employer CTAs, live approved job cards, 14 categories, city hubs, FAQ accordion |
| `/login` | `LoginPage` (`auth/login.tsx`) | Public | Email/Google/GitHub PKCE login, dual intent signup links, MSG91 notice |
| `/signup` | `SignupPage` (`auth/signup.tsx`) | Public | `?role=worker\|employer` intent selection, password strength validation, Terms/Privacy consent |
| `/onboarding/worker` | `WorkerOnboardingPage` | Authenticated Worker | 7-step progressive delivery profile wizard with save & resume later |
| `/onboarding/employer` | `EmployerOnboardingPage` | Authenticated Employer | 5-step organization setup across 10 delivery business kinds + anti-fee pledge |
| `/` & `/worker` | `WorkerHome` (`worker-jobs.tsx`) | `/` Public, `/worker` Worker | Personalized hero, completeness meter, active counters, quick search, deterministic best-matched jobs |
| `/jobs` | `FindJobs` (`worker-jobs.tsx`) | Public | Advanced delivery search (14 categories, 7 types, 7 modes, city/area, 15 km radius, toggles, sort, pagination) |
| `/jobs/:id` | `JobDetail` (`worker-jobs.tsx`) | Public (approved) | Pay breakdown, deterministic match card, Schema.org `JobPosting` JSON-LD, screening apply, safety report |
| `/saved` | `SavedJobs` | `ProtectedWorkerRoute` | Account-synced bookmarked delivery openings |
| `/applications` | `Applications` | `ProtectedWorkerRoute` | 7-stage progress bars, Interviews tab, Invitations tab, Withdraw dialog |
| `/interviews` | `Interviews` | `ProtectedWorkerRoute` | Slot confirmation, reschedule request, and decline workflow |
| `/messages` | `Messages` | `ProtectedWorkerRoute` | Searchable worker chat threads, retry feedback, safety reporting |
| `/notifications` | `Notifications` | `ProtectedWorkerRoute` | Atomic mark-all-read and deep links |
| `/profile` & `/settings` | `Profile`, `SettingsPage` | `ProtectedWorkerRoute` | Bilingual EN/HI profile editing, consent preview, discoverability toggle, DPDP export & erasure |
| `/employer` | `EmployerOverview` | `ProtectedEmployerRoute` | Date-filtered metrics, 7-stage funnel, latest applicants |
| `/employer/jobs` | `EmployerJobs` | `ProtectedEmployerRoute` | 7-step job wizard, templates, duplicate draft, 8 status tabs, mobile card layout |
| `/employer/applicants` | `EmployerApplicants` | `ProtectedEmployerRoute` | List + 7-stage Kanban pipeline, private notes, bulk shortlist, interview scheduler |
| `/employer/candidates` | `EmployerCandidates` | `ProtectedEmployerRoute` | Pan-India discovery (`FW-*` handles), saved candidates, job-fit comparison |
| `/employer/interviews` | `EmployerInterviews` | `ProtectedEmployerRoute` | Interview outcomes (`completed`, `no_show`, `cancelled`) |
| `/employer/messages` | `EmployerMessages` | `ProtectedEmployerRoute` | Thread search, masked Call/WhatsApp boundary |
| `/employer/notifications` | `EmployerNotifications` | `ProtectedEmployerRoute` | Employer notifications inbox |
| `/employer/billing` | `EmployerBilling` | `ProtectedEmployerRoute` | Pre-production payment gate (`₹99 / ₹10`, disabled checkout) |
| `/employer/team` & `/employer/company` | `EmployerTeam`, `EmployerCompanyProfile` | `ProtectedEmployerRoute` | Single-owner access notice & company verification summary |
| `/admin`, `/admin/*` | `AdminOverview`, `AdminJobs`, `AdminEmployers`, `AdminReports`, `AdminAudit`, `AdminSupport` | `ProtectedAdminRoute` | Fee-flag detection, KYC `info_required`/`suspended`, safety reports, audit log, support queue |
| `/privacy`, `/terms`, `/support`, `/help` | Legal & Support (`legal.tsx`) | Public | DPDP Privacy Policy Draft, Terms of Service, Grievance & Help Center |
