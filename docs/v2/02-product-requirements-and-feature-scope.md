# FleetWala 2.0 — Product Requirements & Feature Scope

**Document:** `docs/v2/02-product-requirements-and-feature-scope.md`  
**Date:** 2026-12-01  
**Branch:** `fleetwala-v2-delivery-rebuild`

---

## 1. Product Mission & Boundaries
FleetWala 2.0 is a **delivery-only two-sided recruitment marketplace for India** connecting verified delivery job seekers (**Workers**) with verified logistics/delivery **Employers**, governed by **Platform Administrators** for trust, moderation, and safety.

**Explicit Non-Goals (Excluded from V2):** Social feeds, general non-delivery job categories, resume marketplaces, paid courses, loans/insurance, live fleet GPS tracking, payroll/attendance management, food/courier consumer ordering, fake testimonials, fabricated hiring stats, and unauthorized payments.

---

## 2. Delivery-Only Job Taxonomy
1. **14 Controlled Delivery Categories (`DELIVERY_CATEGORIES`):**
   - `Food Delivery Executive` (`food_delivery`)
   - `Grocery Delivery Executive` (`grocery_delivery`)
   - `Quick Commerce Delivery Partner` (`quick_commerce`)
   - `E-commerce Delivery Executive` (`ecommerce_delivery`)
   - `Courier Delivery Executive` (`courier_delivery`)
   - `Parcel Delivery Executive` (`parcel_delivery`)
   - `Medicine Delivery Executive` (`medicine_delivery`)
   - `Document Delivery Executive` (`document_delivery`)
   - `B2B Delivery Driver` (`b2b_delivery`)
   - `Pickup and Delivery Executive` (`pickup_and_delivery`)
   - `Bicycle Delivery Partner` (`bicycle_delivery`)
   - `EV Delivery Partner` (`ev_delivery`)
   - `Light Commercial Vehicle Delivery Driver` (`lcv_driver`)
   - `Last-Mile Delivery Associate` (`last_mile_associate`)
   *(Legacy categories `'Delivery'`, `'Pickup-Drop'`, `'Warehouse'`, `'Hub'` are safely mapped to display labels without deleting historic DB records; new submissions reject non-delivery categories in both Zod/React validation and PostgreSQL `CHECK` constraints.)*
2. **7 Employment Types (`EMPLOYMENT_TYPES`):** `full_time`, `part_time`, `gig_per_order`, `contract`, `temporary`, `weekend`, `flexible_shift`.
3. **7 Delivery Modes (`DELIVERY_MODES`):** `walking`, `bicycle`, `motorcycle`, `scooter`, `ev_two_wheeler`, `three_wheeler_goods`, `lcv`.

---

## 3. Core Functional Scope by User Role

### Public Visitors
- Delivery-focused landing page (`Find Delivery Jobs Near You`), location + category quick search, real DB live job previews, jobs by city & employment type, safety guarantees, FAQ, Terms, Privacy, Support, Help.
- Role-selection auth screen (`I want a delivery job` / `I want to hire delivery workers`) supporting Google OAuth, Email/Password, Password Reset, Email Verification, and a non-operational future MSG91 Phone OTP boundary.

### Worker / Delivery Job Seeker
- **7-Step Progressive Onboarding** with Save & Resume Later: Basic Info $\to$ India Location (`State / City / Area / Pincode / Use My Location` with permission-denied manual fallback) $\to$ Delivery Category Preferences $\to$ Vehicle & Licence $\to$ Experience & Availability $\to$ Privacy & Discoverability (default OFF) $\to$ Completion.
- **Worker Home Dashboard (`/`) & Advanced Search (`/jobs`)**: Greeting, selected location, deterministic rule-based Recommended / Nearby (15 km default, adjustable) / Latest / Fresher / No-own-vehicle / Part-time feeds (rendered only when real eligible jobs exist), 20+ delivery filters, honest compensation comparison sorting, search history, active filter chips, and pagination.
- **Job Details & Application (`/jobs/:id`)**: Full guaranteed vs. variable earnings breakdown, vehicle/licence/hub requirements, interview details, safety guidance, Report Job, sticky mobile Apply Now CTA, optional delivery screening questions, 20 applications/IST-day DB cap.
- **Applications & Hiring Journey (`/applications`)**: Stages `Applied -> Under Review -> Shortlisted -> Interview Scheduled -> Selected -> Hired -> Joined` plus `Not Selected / Withdrawn / Job Closed`, history timeline, Invitations tab, Interview accept/decline/reschedule, Saved jobs (`/saved`), Inbox (`/messages`), Notifications (`/notifications`), Bilingual EN/HI Profile & Settings (`/profile`, `/settings`).

### Employer / Recruiter
- **5-Step Business Onboarding** (`/onboarding/employer`) + verification state visibility (`pending`, `verified`, `info_required`, `rejected`).
- **Recruiter Dashboard (`/employer`)**: Today / 7d / 30d / Custom date filters, genuine metrics & funnel, today's interviews, open positions table.
- **7-Step Job Posting Wizard (`/employer/jobs`)**: Basics $\to$ Location $\to$ Earnings & Benefits $\to$ Worker Requirements $\to$ Schedule $\to$ Interview & Screening $\to$ Preview & Submit; plus Duplicate as Draft, Job Templates, Pause, Resume, Close, and Renew through moderation.
- **Employer Job Management (`/employer/jobs`)**: 8 status tabs (`All`, `Draft`, `Under Review`, `Published`, `Paused`, `Closed`, `Expired`, `Rejected`).
- **ATS (`/employer/applicants`)**: List + 7-stage Pipeline board, deterministic match score & reasons, private recruiter notes (never leaked to workers), explicit transition enforcement, bounded bulk actions.
- **Candidate Discovery (`/employer/candidates`)**: Anonymous opted-in candidate search, Saved Candidates shortlist, suitability comparison, application-linked invitations, and disabled future direct-discovery boundary.
- **Interviews (`/employer/interviews`), Inbox (`/employer/messages`), Billing (`/employer/billing`), Team (`/employer/team`), Company Profile & Settings**.

### Platform Administrator
- Trust Overview (`/admin`), Employer Verification (`/admin/employers`), Job Moderation (`/admin/jobs`) with prohibited-fee & deceptive-claim flags, Reports & Complaints (`/admin/reports`), Support Tickets (`/admin/support`), Workers & Accounts, Billing Oversight, Platform Config, and Audit Logs (`/admin/audit`).
