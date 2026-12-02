# FleetWala 2.0 — Launch Checklist & Controlled Rollout Plan

## 1. Current Repository State
- **Branch:** `fleetwala-v2-delivery-rebuild` (branched from `real-preproduction-conversion` commit `3c2ddbe`)
- **Production Safety Preserved:** `main`, `real-preproduction-conversion`, Name.com DNS, Vercel, Render, Google OAuth, and shared hosted Supabase (`jigbzsaaowtyaqhreplg`) remain completely untouched.
- **Payment Gate Active:** `billing_settings.enabled = false`; ₹99 job posting and ₹10 contact unlock checkout remain strictly disabled until owner authorization.
- **MSG91 Phone OTP:** Deferred cleanly without UI blockers; Email/Password, Google OAuth, and GitHub OAuth operate normally.

## 2. Owner Pre-Merge & Rollout Sequence
1. **Owner Visual & Functional Review on Branch**: Start local servers (`api-server` `:5000`, `fleetwala` `:3000`) and inspect Landing (`/welcome`), Worker V2 (`/`, `/jobs`, `/onboarding/worker`, `/applications`, `/interviews`), Employer V2 (`/employer`, `/employer/jobs`, `/employer/applicants`, `/employer/candidates`), and Admin V2 (`/admin`, `/admin/reports`).
2. **Apply Migration `028` to Staging Supabase (When Owner Authorizes)**:
   - Run `supabase/migrations/028_v2_delivery_hiring_platform.sql` on staging `jigbzsaaowtyaqhreplg` after confirming a pre-migration DB snapshot.
   - Verify V2 RPCs (`get_public_published_jobs_v2`, `apply_to_job_v2`, `schedule_interview`, `respond_to_interview`) against real Worker, Employer, and Admin staging accounts.
3. **Merge & Deploy (When Owner Authorizes)**:
   - Merge `fleetwala-v2-delivery-rebuild` cleanly into `real-preproduction-conversion` / `main`.
   - Deploy Vercel frontend (root `vercel.json`) and Render backend (`render.yaml`) cleanly.
4. **Post-Production Legal & Gateway Milestones (Owner-Controlled)**:
   - Replace `[OWNER ACTION REQUIRED]` placeholders in `src/pages/legal.tsx` with registered Indian entity details and Grievance Officer contact.
   - Provision Custom SMTP in Supabase before enabling multi-seat employer team invites.
   - Enable Razorpay/Cashfree and MSG91 OTP only after separate compliance & provider key provisioning.
