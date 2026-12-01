# FleetWala 2.0 — Competitive Product Analysis (Apna & WorkIndia)

**Document:** `docs/v2/01-competitive-product-analysis.md`  
**Date:** 2026-12-01  
**Branch:** `fleetwala-v2-delivery-rebuild`  
**Scope:** Publicly accessible product experiences, documentation, Help Centre articles, Play Store listings, and official employer/candidate flows of **Apna** and **WorkIndia**.  
**Privacy & Compliance Note:** Zero competitor authentication was bypassed and zero private candidate/employer records were accessed. Features behind authenticated recruiter/seeker accounts that are not publicly documented are marked `[AUTHENTICATED SCREEN UNAVAILABLE — ORIGINAL FLEETWALA WORKFLOW DESIGNED]`.

---

## 1. Publicly Observed Product Surfaces

| Surface | Observations from Public Product & Documentation |
|---|---|
| **Apna Job Seeker Web & Play Store** | Emphasizes rapid onboarding via mobile number, role-focused job cards, hyperlocal city/neighborhood/pincode filtering, shift/salary filters, fresher tags, one-tap application, in-app chat, and regional Indian language support. Also includes general communities, resume tools, and non-delivery categories. |
| **Apna Employer Web, Recruiter App & Help Centre** | Provides guided 2-minute job posting templates, automated Matched vs. Non-Matched applicant bucketing, candidate filtering (experience, distance/locality, salary, language), ATS pipeline stages (`Applied -> Shortlisted -> Interview Scheduled -> Hired`), direct chat/call/WhatsApp actions, AI screening calls (enterprise tier), and support/verification workflows. |
| **WorkIndia Job Seeker Web & Play Store** | Highlights 30-second resume-free registration, PAN-India neighborhood search, localized Hindi/regional UX, direct employer trust badges, applicant safety warnings against recruitment fees, interview reminders/prep notifications, and direct employer communication across 80+ blue/grey-collar categories. |
| **WorkIndia Employer Web, Recruiter App & FAQs** | Focuses on fast local hiring (48-hour positioning), "Responses" (inbound applicants) vs. "Matches" (proactive database search), paid "View Phone Number" database unlocks, job boost plans, and structured customer support/refund ticketing (`help@workindia.in`, helpline hours). |

---

## 2. Feature Classification Matrix

Every discovered capability is classified strictly into one of five tiers:
- **MUST HAVE:** Essential for a mature two-sided hiring marketplace in India.
- **DELIVERY-SPECIFIC IMPROVEMENT:** Capability adapted/deepened specifically for delivery & logistics recruitment.
- **OPTIONAL FUTURE FEATURE:** Valuable later after core marketplace stability & explicit owner approval.
- **NOT RELEVANT:** Distracts from delivery-only recruitment.
- **PRIVACY OR SECURITY RISK:** Unacceptable under FleetWala's DPDP-aligned, consent-first privacy & zero-scam model.

| Feature / Pattern | Source Inspiration | Classification | FleetWala V2 Implementation Decision |
|---|---|---|---|
| Mobile-first bottom nav + desktop split/sidebar layouts | Apna & WorkIndia | **MUST HAVE** | Worker bottom bar (`Home / Find Jobs / Applications / Messages / Profile`); Employer bottom bar + desktop recruiter sidebar. |
| Resume-free 2-minute progressive onboarding | WorkIndia & Apna | **MUST HAVE** | 7-step Worker onboarding with Save & Resume Later; no resume upload required for delivery riders. |
| Pan-India City + Locality + Pincode search (with aliases) | Apna & WorkIndia | **MUST HAVE** | Normalized Pan-India locations (`Delhi / New Delhi / Delhi NCR`, `Bengaluru / Bangalore`, `Gurugram / Gurgaon`) + pincode & 15 km default radius. |
| Role selection entry screen ("Delivery job" vs "Hire delivery workers") | Apna / WorkIndia | **MUST HAVE** | Clear two-path auth entry screen keeping existing Google/Email auth & role preservation intact. |
| Controlled Delivery-Only Job Taxonomy (14 delivery roles, 7 types, 7 modes) | FleetWala Core | **DELIVERY-SPECIFIC IMPROVEMENT** | Enforce 14 delivery categories + 7 delivery modes (`Walking`, `Bicycle`, `Motorcycle`, `Scooter`, `EV`, `3-Wheeler`, `LCV`) at DB + UI; reject unrelated IT/office roles. |
| Transparent Fixed vs. Variable Earnings Breakdown | FleetWala Core | **DELIVERY-SPECIFIC IMPROVEMENT** | Separate guaranteed monthly/daily pay from variable per-order pay, incentives, joining bonus, fuel/EV allowances, and genuine deductions. |
| Vehicle, Licence & Reporting Hub Job Cards & Filters | FleetWala Core | **DELIVERY-SPECIFIC IMPROVEMENT** | Filter by own vehicle vs. company-provided vehicle, EV/bicycle/bike/3W/LCV, licence requirement, day/night/flexible shift, fuel/EV allowance, fresher-friendly. |
| Guided 7-Step Employer Job Posting Wizard + Draft Duplication | Apna Employer | **MUST HAVE** | Structured wizard (Basics -> Location -> Earnings -> Requirements -> Schedule -> Interview -> Preview) + Duplicate/Template/Pause/Resume/Close/Renew. |
| Lightweight 7-Stage ATS (`Applied -> Review -> Shortlisted -> Interview -> Selected -> Hired -> Joined`) | Apna Employer | **MUST HAVE** | List + Pipeline views, bounded bulk actions, private recruiter notes (isolated from workers), deterministic match score + human-readable reasons. |
| Interview Scheduling & Reminders (Accept / Decline / Reschedule) | Apna & WorkIndia | **MUST HAVE** | Database-backed `interviews` table with IST display, conflict prevention, in-app notifications, and status lifecycle. |
| In-App Worker <-> Employer Chat (search, retry, unread, report/block) | Apna & WorkIndia | **MUST HAVE** | Upgraded two-panel/three-panel desktop inbox + mobile full-screen thread with read state, interview cards, and block/report safety controls. |
| Hindi + English Bilingual Interface | Apna & WorkIndia | **MUST HAVE** | First-class EN/HI dictionary switching across navigation, onboarding, filters, statuses, interviews, and errors while preserving user-entered descriptions. |
| Anti-Scam Safety Guards (no deposits, Report Job/Employer, moderation reasons) | WorkIndia Safety / FleetWala | **MUST HAVE** | Automated fee-claim detection flags + 1-tap Report Job/Employer/Candidate + mandatory admin moderation reasons + immutable audit log. |
| Installable PWA (manifest, safe SW, offline fallback) | Mobile Web Best Practice | **MUST HAVE** | Network-first PWA never caching auth tokens, chats, documents, or admin data; cleared on logout. |
| Real Phone OTP via MSG91 & Paid Razorpay/Cashfree Unlock Flow | WorkIndia / Apna | **OPTIONAL FUTURE FEATURE** | Clean integration boundaries prepared (`billing_settings.enabled = false`, Phone OTP UI clearly marked awaiting provider activation). |
| Consent-Gated Direct Discovery Invitations (Non-Applicants) | WorkIndia Database | **OPTIONAL FUTURE FEATURE** | Schema/feature boundary designed with strict opt-in + verified employer + rate-limit gates; disabled until owner approval. |
| Employer Team Roles (Owner / Hiring Manager / Recruiter / Viewer) | Apna Employer | **MUST HAVE** | Granular membership permission enforcement preventing self-escalation. |
| Professional Social Feeds, Communities, Career Courses, Loans, Insurance | Apna | **NOT RELEVANT** | Excluded completely to keep FleetWala laser-focused from discovery to joining. |
| Generic Non-Delivery Roles (Telecalling, BPO, Accountant, Beautician) | Apna & WorkIndia | **NOT RELEVANT** | Excluded and rejected by taxonomy validation. |
| Unsolicited Phone Number Exposure on Apply / Inbound Direct HR Calls without Consent | WorkIndia Open Call Model | **PRIVACY OR SECURITY RISK** | **Rejected.** Phone numbers remain masked by default; only consented + entitled unlocks or authorized in-app chat are permitted. |
| Auto-enabled Candidate Discoverability or Fabricated AI Screening Agents | Competitor Risks | **PRIVACY OR SECURITY RISK** | **Rejected.** Worker discoverability defaults to `false` (off); matching rules are 100% deterministic & transparent without fake "AI" labels. |

---

## 3. Authenticated Competitor Screen Status
- Authenticated Apna Recruiter / WorkIndia Recruiter interactive pipelines (internal credit deduction screens, private candidate exports, automated AI outbound voice call logs): **`[UNAVAILABLE WITHOUT COMPETITOR AUTHENTICATION — NOT INSPECTED]`**.
- All corresponding FleetWala 2.0 workflows (ATS pipeline, interview scheduler, anonymous candidate discovery, notification preferences, billing ledger) are architected originally for FleetWala's Supabase RLS security model.
