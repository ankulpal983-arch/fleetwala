# FleetWala 2.0 — Database Migration & Data Preservation Plan

**Document:** `docs/v2/09-database-migration-and-data-preservation.md`  
**Date:** 2026-12-01  
**Branch:** `fleetwala-v2-delivery-rebuild`  
**Target Migration:** `supabase/migrations/028_v2_delivery_hiring_platform.sql` (plus synchronized clean production baseline `supabase/production/001_production_baseline_schema.sql`)

---

## 1. Non-Destructive Preservation Guarantees
Before introducing V2 schema capabilities, all existing genuine Supabase entities on `jigbzsaaowtyaqhreplg` and clean-room baselines are preserved without truncation or role resets:
- Existing `user_accounts`, `admin_principals` (`ankulpalwork@gmail.com`), `employers` (`flipkart`), `employer_memberships`, `workers` (`Ankul`, `Dwarka`), `worker_preferences`, `jobs`, `job_applications`, `candidate_invitations`, `conversations`, `messages`, `notifications`, `audit_log`, `support_tickets`, `user_reports`, and `billing_settings` (`enabled = false`) remain 100% intact.
- Historical `jobs.category` values (`'Delivery'`, `'Pickup-Drop'`, `'Warehouse'`, `'Hub'`) are **never deleted**; instead, `category_code` maps them safely (`delivery_legacy` / `parcel_delivery`, `pickup_and_delivery`, `last_mile_associate`) while newly inserted/updated jobs are validated against the controlled 14 delivery-only category taxonomy.

---

## 2. Incremental V2 Schema Extensions (`028_v2_delivery_hiring_platform.sql`)
1. **Enum & Lifecycle Safety:**
   - Extend `public.application_state` safely via `ALTER TYPE ... ADD VALUE IF NOT EXISTS`: `'interview_scheduled'`, `'selected'`, `'joined'`. Keep `'applied'`, `'reviewing'`, `'shortlisted'`, `'rejected'`, `'hired'`, `'withdrawn'` intact.
   - Extend `public.membership_role` safely via `ALTER TYPE ... ADD VALUE IF NOT EXISTS`: `'viewer'` (Read-only Team Member alongside `'owner'`, `'manager'`, `'recruiter'`).
2. **Workers & Preferences V2 Columns:**
   - `workers`: `state text`, `preferred_language text default 'en'`, `age_confirmed boolean default false`, `has_driving_licence boolean default false`, `expected_earnings_inr integer`, `expected_earnings_period text`, `employment_preference text`, `shift_preference text`, `joining_availability text`, `willing_nearby_areas boolean default true`, `allow_direct_discovery_invites boolean default false`, `public_profile_opt_in boolean default false`, `updated_vehicle_mode text` (expanding `vehicle_type` constraint safely to support `'walking'`, `'bicycle'`, `'motorcycle'`, `'scooter'`, `'ev'`, `'ev_two_wheeler'`, `'three_wheeler_goods'`, `'lcv'`, `'none'`).
   - `worker_preferences`: `preferred_pincode text`, `preferred_work_areas text[]`, `notification_prefs jsonb`.
3. **Employers V2 Columns:**
   - `employers`: `display_name text`, `industry text`, `city text`, `website text`, `gst_number text`, `hiring_categories text[]`, `hiring_cities text[]`, `verification_note text`, `contact_name text`, `contact_designation text`.
4. **Jobs V2 Delivery Taxonomy & Compensation Columns:**
   - `jobs`: `delivery_category text` (controlled 14 categories), `employment_type text` (7 delivery employment types), `delivery_mode text` (7 modes), `compensation_mode text` (`monthly`/`daily`/`per_order`), `daily_pay_inr integer`, `per_order_pay_inr integer`, `incentive_summary text`, `joining_bonus_inr integer`, `ev_charging_allowance boolean default false`, `company_vehicle_provided boolean default false`, `fresher_friendly boolean default true`, `immediate_joining boolean default false`, `experience_required text`, `shift_timing text`, `shift_start text`, `shift_end text`, `working_days text`, `weekly_off text`, `reporting_hub text`, `delivery_zone text`, `smartphone_required boolean default true`, `openings_count integer default 1`, `urgency text default 'normal'`, `joining_date text`, `deductions_note text`, `interview_mode text`, `interview_location text`, `screening_questions jsonb default '[]'::jsonb`, `state_name text`, `search_radius_km integer default 15`, `is_template boolean default false`, `template_name text`, `is_flagged boolean default false`, `flag_reason text`.
   - New `CHECK` constraints enforce delivery-only categories on new rows (`NOT VALID` for safe existing-row preservation or safe backfill of existing rows to `'parcel_delivery'` before enforcing), and server trigger flags fee-demand keywords (`deposit`, `registration fee`, `pay to join`, `UPI fee`, `OTP`).
5. **New V2 Tables (All RLS-Enabled, Least-Privilege Grants):**
   - `public.interviews`: employer <-> worker interview scheduling (`scheduled`, `accepted`, `declined`, `reschedule_requested`, `rescheduled`, `completed`, `cancelled`, `no_show`), conflict-check unique partial index `(application_id) where status in ('scheduled','accepted','reschedule_requested','rescheduled')`, IST timestamps, RLS scoped strictly to owning worker & employer team + admin read-only audit.
   - `public.saved_candidates`: employer saved candidate shortlists (`employer_id`, `worker_id`, `candidate_handle`, `job_id`, `note`), strictly scoped to active employer team members.
   - `public.application_notes`: private recruiter notes & screening metadata (`application_id`, `employer_id`, `author_id`, `note`, `rejection_reason`), **zero worker SELECT access** at database RLS level!
   - `public.worker_account_requests`: genuine DPDP data export / deletion requests (`user_id`, `request_kind`, `status`, `notes`, `created_at`).
   - Extend `public.user_reports` cleanly with `report_kind` (`job`, `employer`, `candidate`, `message`), `reason_code`, `resolution_note`, `resolved_by`, `resolved_at`.
6. **Hardened RPCs (`SET search_path = ''`, `SECURITY DEFINER`):**
   - `apply_to_job_v2(p_job_id, p_screening_answers)` (preserves 20/IST-day limit & live-job check).
   - `set_application_status_v2(p_application_id, p_status, p_reason)` (enforces state transitions & prevents rolling back `hired`/`joined`!).
   - `schedule_interview`, `respond_to_interview`, `update_interview_outcome`, `get_worker_interviews`, `get_employer_interviews`.
   - `upsert_saved_candidate`, `get_saved_candidates`, `save_application_note`, `get_application_notes` (employer-only!).
   - `report_entity`, `admin_resolve_report`, `submit_worker_account_request`, `mark_all_notifications_read`, `update_employer_profile`, `manage_employer_team_member` (strictly blocks self-privilege escalation).

---

## 3. Isolated Verification & Rollback Strategy
- Tested against clean-room production baseline + upgrade path (`001..027` $\to$ `028`) in **local PostgreSQL 18 (WSL port `5433`)**; shared hosted Supabase (`jigbzsaaowtyaqhreplg`) is **not** modified without explicit owner authorization.
- **Rollback Plan:** Every `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, `CREATE TABLE IF NOT EXISTS`, and new `_v2` / feature RPC is additive and non-destructive. Reverting V2 frontend UI falls back seamlessly to `real-preproduction-conversion` without data loss.
