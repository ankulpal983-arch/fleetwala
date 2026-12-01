-- FleetWala 2.0: Delivery-Only Recruitment Marketplace Schema Extensions
-- Backward-compatible migration: preserves all existing users, employers, workers,
-- jobs, applications, invitations, conversations, messages, audit logs, and billing_settings.
-- DO NOT run automatically on shared hosted DB without explicit owner approval.

-- Enum extensions must execute outside transaction block in PostgreSQL
alter type public.application_state add value if not exists 'interview_scheduled';
alter type public.application_state add value if not exists 'selected';
alter type public.application_state add value if not exists 'joined';
alter type public.membership_role add value if not exists 'viewer';

begin;

-- ---------------------------------------------------------------------------
-- 1. Workers & Preferences V2 Extensions
-- ---------------------------------------------------------------------------
alter table public.workers
  add column if not exists state_name text,
  add column if not exists preferred_language text not null default 'en' check (preferred_language in ('en', 'hi')),
  add column if not exists age_confirmed boolean not null default false,
  add column if not exists has_driving_licence boolean not null default false,
  add column if not exists employment_preference text check (employment_preference is null or employment_preference in ('full_time','part_time','gig_per_order','contract','temporary','weekend','flexible_shift')),
  add column if not exists shift_preference text,
  add column if not exists joining_availability text check (joining_availability is null or joining_availability in ('immediate','within_7_days','within_15_days','within_30_days')),
  add column if not exists expected_earnings_inr integer check (expected_earnings_inr is null or expected_earnings_inr >= 0),
  add column if not exists expected_earnings_period text not null default 'monthly' check (expected_earnings_period in ('monthly','daily','per_order')),
  add column if not exists willing_nearby_areas boolean not null default true,
  add column if not exists allow_direct_discovery_invites boolean not null default false,
  add column if not exists public_profile_opt_in boolean not null default false,
  add column if not exists whatsapp_consent boolean not null default false;

-- Expand vehicle_type check cleanly to support full 7 delivery modes + none
do $$
declare
  v_con text;
begin
  select conname into v_con
  from pg_constraint
  where conrelid = 'public.workers'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%vehicle_type%';
  if v_con is not null then
    execute format('alter table public.workers drop constraint %I', v_con);
  end if;
end $$;

alter table public.workers
  add constraint workers_vehicle_type_v2_check
  check (vehicle_type is null or vehicle_type in ('walking','bicycle','motorcycle','scooter','ev','ev_two_wheeler','three_wheeler_goods','lcv','none'));

alter table public.worker_preferences
  add column if not exists preferred_state text,
  add column if not exists preferred_pincode text check (preferred_pincode is null or preferred_pincode ~ '^[1-9][0-9]{5}$'),
  add column if not exists preferred_work_areas text[] not null default '{}',
  add column if not exists notification_prefs jsonb not null default '{"in_app":true,"email":false,"sms":false,"whatsapp":false}'::jsonb;

-- ---------------------------------------------------------------------------
-- 2. Employers V2 Extensions
-- ---------------------------------------------------------------------------
alter table public.employers
  add column if not exists display_name text,
  add column if not exists business_kind text check (business_kind is null or business_kind in (
    'delivery_company','logistics_company','ecommerce_business','restaurant','grocery_business',
    'courier_company','pharmacy','retail_delivery','staffing_agency','local_delivery'
  )),
  add column if not exists industry text,
  add column if not exists city text,
  add column if not exists website text,
  add column if not exists gst_number text,
  add column if not exists contact_name text,
  add column if not exists contact_designation text,
  add column if not exists hiring_categories text[] not null default '{}',
  add column if not exists hiring_cities text[] not null default '{}',
  add column if not exists verification_note text;

-- Allow extended verification status including info_required
do $$
declare
  v_con text;
begin
  select conname into v_con
  from pg_constraint
  where conrelid = 'public.employers'::regclass
    and contype = 'c'
    and pg_get_constraintdef(oid) like '%verification_state%';
  if v_con is not null then
    execute format('alter table public.employers drop constraint %I', v_con);
  end if;
end $$;

alter table public.employers
  add constraint employers_verification_state_v2_check
  check (verification_state in ('pending','info_required','verified','rejected','suspended'));

-- ---------------------------------------------------------------------------
-- 3. Jobs V2 Delivery-Only Taxonomy & Compensation Breakdown
-- ---------------------------------------------------------------------------
alter table public.jobs
  add column if not exists delivery_category text,
  add column if not exists employment_type text not null default 'full_time',
  add column if not exists delivery_mode text not null default 'motorcycle',
  add column if not exists compensation_mode text not null default 'monthly',
  add column if not exists daily_pay_inr integer check (daily_pay_inr is null or daily_pay_inr >= 0),
  add column if not exists per_order_pay_inr integer check (per_order_pay_inr is null or per_order_pay_inr >= 0),
  add column if not exists incentive_summary text,
  add column if not exists joining_bonus_inr integer check (joining_bonus_inr is null or joining_bonus_inr >= 0),
  add column if not exists fuel_allowance boolean not null default false,
  add column if not exists ev_charging_allowance boolean not null default false,
  add column if not exists company_vehicle_provided boolean not null default false,
  add column if not exists fresher_friendly boolean not null default true,
  add column if not exists immediate_joining boolean not null default false,
  add column if not exists experience_required text not null default 'fresher',
  add column if not exists shift_timing text not null default 'Day 9–6',
  add column if not exists shift_start text,
  add column if not exists shift_end text,
  add column if not exists working_days text not null default '6 days/week',
  add column if not exists weekly_off text not null default '1 rotational day off',
  add column if not exists reporting_hub text,
  add column if not exists delivery_zone text,
  add column if not exists state_name text,
  add column if not exists search_radius_km integer not null default 15 check (search_radius_km between 1 and 100),
  add column if not exists smartphone_required boolean not null default true,
  add column if not exists openings_count integer not null default 1 check (openings_count between 1 and 5000),
  add column if not exists urgency text not null default 'normal' check (urgency in ('normal','urgent','immediate')),
  add column if not exists joining_date text,
  add column if not exists deductions_note text,
  add column if not exists interview_mode text not null default 'in_person' check (interview_mode in ('in_person','phone','video','hub_walkin')),
  add column if not exists interview_location text,
  add column if not exists screening_questions jsonb not null default '[]'::jsonb,
  add column if not exists is_template boolean not null default false,
  add column if not exists template_name text,
  add column if not exists is_flagged boolean not null default false,
  add column if not exists flag_reason text;

-- Safe backfill for historic jobs without deleting any legacy record
update public.jobs
set delivery_category = case
  when lower(coalesce(category, '')) like '%pickup%' then 'pickup_and_delivery'
  when lower(coalesce(category, '')) like '%bicycle%' then 'bicycle_delivery'
  when lower(coalesce(category, '')) like '%ev%' then 'ev_delivery'
  when lower(coalesce(category, '')) like '%food%' then 'food_delivery'
  when lower(coalesce(category, '')) like '%grocery%' then 'grocery_delivery'
  when lower(coalesce(category, '')) like '%quick%' then 'quick_commerce'
  when lower(coalesce(category, '')) like '%medicine%' then 'medicine_delivery'
  when lower(coalesce(category, '')) like '%courier%' then 'courier_delivery'
  when lower(coalesce(category, '')) like '%warehouse%' or lower(coalesce(category, '')) like '%hub%' then 'last_mile_associate'
  else 'parcel_delivery'
end
where delivery_category is null;

alter table public.jobs
  alter column delivery_category set default 'parcel_delivery';

alter table public.jobs
  drop constraint if exists jobs_delivery_category_v2_check,
  add constraint jobs_delivery_category_v2_check check (
    delivery_category in (
      'food_delivery','grocery_delivery','quick_commerce','ecommerce_delivery',
      'courier_delivery','parcel_delivery','medicine_delivery','document_delivery',
      'b2b_delivery','pickup_and_delivery','bicycle_delivery','ev_delivery',
      'lcv_driver','last_mile_associate'
    )
  ),
  drop constraint if exists jobs_employment_type_v2_check,
  add constraint jobs_employment_type_v2_check check (
    employment_type in ('full_time','part_time','gig_per_order','contract','temporary','weekend','flexible_shift')
  ),
  drop constraint if exists jobs_delivery_mode_v2_check,
  add constraint jobs_delivery_mode_v2_check check (
    delivery_mode in ('walking','bicycle','motorcycle','scooter','ev_two_wheeler','three_wheeler_goods','lcv')
  ),
  drop constraint if exists jobs_compensation_mode_v2_check,
  add constraint jobs_compensation_mode_v2_check check (
    compensation_mode in ('monthly','daily','per_order')
  );

-- Reject non-delivery legacy categories on NEW inserts and flag prohibited fee text
create or replace function public.validate_v2_job_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_combined text := lower(coalesce(new.title, '') || ' ' || coalesce(new.description, '') || ' ' || coalesce(new.deductions_note, ''));
begin
  if tg_op = 'INSERT' or new.category is distinct from old.category or new.delivery_category is distinct from old.delivery_category then
    if new.delivery_category is null or new.delivery_category not in (
      'food_delivery','grocery_delivery','quick_commerce','ecommerce_delivery',
      'courier_delivery','parcel_delivery','medicine_delivery','document_delivery',
      'b2b_delivery','pickup_and_delivery','bicycle_delivery','ev_delivery',
      'lcv_driver','last_mile_associate'
    ) then
      raise exception 'Invalid delivery job category' using errcode = '22023';
    end if;
    -- Reject obviously non-delivery category labels passed explicitly
    if new.category is not null and lower(trim(new.category)) in (
      'telecaller','bpo','sales','accountant','software engineer','hr','marketing','teacher','cook','beautician'
    ) then
      raise exception 'FleetWala accepts delivery and logistics roles only' using errcode = '22023';
    end if;
  end if;

  if v_combined ~ '(registration fee|security deposit|pay to join|advance fee|send otp|upi pin|bank password|aadhaar photo in chat)' then
    new.is_flagged := true;
    new.flag_reason := coalesce(nullif(new.flag_reason, ''), 'Automated safety scan flagged potential fee or sensitive-credential wording for admin review.');
  end if;

  return new;
end;
$$;

drop trigger if exists jobs_v2_guard on public.jobs;
create trigger jobs_v2_guard
  before insert or update on public.jobs
  for each row execute function public.validate_v2_job_guard();

-- ---------------------------------------------------------------------------
-- 4. Application Pipeline V2 Columns & New Marketplace Tables
-- ---------------------------------------------------------------------------
alter table public.job_applications
  add column if not exists screening_answers jsonb not null default '[]'::jsonb;

create table if not exists public.application_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications(id) on delete cascade,
  employer_id uuid not null references public.employers(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete restrict,
  note text check (note is null or char_length(note) <= 2000),
  rejection_reason text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_application_notes_app on public.application_notes(application_id);

create table if not exists public.interviews (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references public.job_applications(id) on delete cascade,
  job_id uuid not null references public.jobs(id) on delete cascade,
  employer_id uuid not null references public.employers(id) on delete cascade,
  worker_id uuid not null references public.workers(id) on delete cascade,
  scheduled_at timestamptz not null,
  interview_mode text not null default 'in_person' check (interview_mode in ('in_person','phone','video','hub_walkin')),
  location_or_details text not null check (char_length(trim(location_or_details)) between 3 and 500),
  interviewer_name text,
  status text not null default 'scheduled' check (status in (
    'scheduled','accepted','declined','reschedule_requested','rescheduled','completed','cancelled','no_show'
  )),
  worker_note text,
  employer_note text,
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists idx_active_interview_per_app
  on public.interviews(application_id)
  where status in ('scheduled','accepted','reschedule_requested','rescheduled');

create index if not exists idx_interviews_employer_time on public.interviews(employer_id, scheduled_at);
create index if not exists idx_interviews_worker_time on public.interviews(worker_id, scheduled_at);

create table if not exists public.saved_candidates (
  id uuid primary key default gen_random_uuid(),
  employer_id uuid not null references public.employers(id) on delete cascade,
  worker_id uuid not null references public.workers(id) on delete cascade,
  candidate_handle text not null check (candidate_handle ~ '^[0-9a-f]{64}$'),
  job_id uuid references public.jobs(id) on delete set null,
  note text check (note is null or char_length(note) <= 500),
  saved_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (employer_id, worker_id)
);

create table if not exists public.worker_account_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_kind text not null check (request_kind in ('data_export','account_deletion')),
  status text not null default 'requested' check (status in ('requested','in_review','completed','cancelled')),
  reason text check (reason is null or char_length(reason) <= 1000),
  handled_by uuid references auth.users(id),
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_blocks (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  blocked_by uuid not null references auth.users(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  primary key (conversation_id, blocked_by)
);

alter table public.user_reports
  add column if not exists report_kind text not null default 'job' check (report_kind in ('job','employer','candidate','message','other')),
  add column if not exists employer_id uuid references public.employers(id) on delete set null,
  add column if not exists reason_code text,
  add column if not exists resolution_note text,
  add column if not exists resolved_by uuid references auth.users(id),
  add column if not exists resolved_at timestamptz;

-- ---------------------------------------------------------------------------
-- 5. Enable RLS on All New V2 Tables + Policies
-- ---------------------------------------------------------------------------
alter table public.application_notes enable row level security;
alter table public.interviews enable row level security;
alter table public.saved_candidates enable row level security;
alter table public.worker_account_requests enable row level security;
alter table public.conversation_blocks enable row level security;

-- Private recruiter notes: ONLY active members of the owning employer or admins (ZERO worker read!)
drop policy if exists application_notes_org_only on public.application_notes;
create policy application_notes_org_only on public.application_notes
  for all to authenticated
  using (public.is_active_employer_member(employer_id) or public.is_admin())
  with check (public.is_active_employer_member(employer_id) and author_id = auth.uid());

-- Interviews: readable by owning worker, active employer team, or admin
drop policy if exists interviews_participant_read on public.interviews;
create policy interviews_participant_read on public.interviews
  for select to authenticated
  using (
    worker_id = public.current_worker_id()
    or public.is_active_employer_member(employer_id)
    or public.is_admin()
  );

-- Saved candidates: ONLY active employer members
drop policy if exists saved_candidates_org_only on public.saved_candidates;
create policy saved_candidates_org_only on public.saved_candidates
  for all to authenticated
  using (public.is_active_employer_member(employer_id) or public.is_admin())
  with check (public.is_active_employer_member(employer_id) and saved_by = auth.uid());

-- Worker account data/deletion requests: owner or admin
drop policy if exists account_requests_owner_read on public.worker_account_requests;
create policy account_requests_owner_read on public.worker_account_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

drop policy if exists account_requests_owner_insert on public.worker_account_requests;
create policy account_requests_owner_insert on public.worker_account_requests
  for insert to authenticated
  with check (user_id = auth.uid());

-- Conversation blocks: participant read/insert/delete
drop policy if exists conversation_blocks_participant_all on public.conversation_blocks;
create policy conversation_blocks_participant_all on public.conversation_blocks
  for all to authenticated
  using (public.can_access_conversation(conversation_id) or public.is_admin())
  with check (blocked_by = auth.uid() and public.can_access_conversation(conversation_id));

-- ---------------------------------------------------------------------------
-- 6. V2 RPCs (Strictly SET search_path = '')
-- ---------------------------------------------------------------------------
create or replace function public.can_access_conversation(p_conversation_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists(
    select 1 from public.conversations c
    join public.job_applications a on a.id = c.application_id
    join public.jobs j on j.id = a.job_id
    join public.user_accounts u on u.user_id = auth.uid()
    where c.id = p_conversation_id
      and u.account_state = 'active'
      and (
        a.status in ('shortlisted', 'interview_scheduled', 'selected', 'hired', 'joined')
        or exists (select 1 from public.candidate_invitations ci where ci.application_id = a.id and ci.status = 'accepted')
      )
      and (
        exists (select 1 from public.workers w where w.id = a.worker_id and w.user_id = auth.uid() and w.account_state = 'active')
        or public.is_active_employer_member(j.employer_id)
        or public.is_admin()
      )
  )
$$;

create or replace function public.ensure_application_conversation(p_application_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_worker_uid uuid;
  v_job_id uuid;
  v_employer_id uuid;
  v_app_status public.application_state;
  v_has_accepted_invite boolean;
  v_employer_member uuid;
begin
  select id into v_id from public.conversations where application_id = p_application_id;
  if v_id is not null then return v_id; end if;

  select a.worker_id, a.job_id, a.status, w.user_id, j.employer_id
  into v_id, v_job_id, v_app_status, v_worker_uid, v_employer_id
  from public.job_applications a
  join public.workers w on w.id = a.worker_id
  join public.jobs j on j.id = a.job_id
  where a.id = p_application_id;

  if v_worker_uid is null then raise exception 'Application not found'; end if;

  select exists(
    select 1 from public.candidate_invitations ci where ci.application_id = p_application_id and ci.status = 'accepted'
  ) into v_has_accepted_invite;

  if v_app_status not in ('shortlisted', 'interview_scheduled', 'selected', 'hired', 'joined')
    and not v_has_accepted_invite and not public.is_admin() then
    raise exception 'Conversation requires shortlisted/interview/selected/hired state or an accepted hiring invitation';
  end if;

  if not (v_worker_uid = auth.uid() or public.is_active_employer_member(v_employer_id) or public.is_admin()) then
    raise exception 'Not authorized for this application conversation' using errcode = '42501';
  end if;

  insert into public.conversations (application_id)
  values (p_application_id)
  on conflict (application_id) do update set created_at = public.conversations.created_at
  returning id into v_id;

  insert into public.conversation_participants (conversation_id, user_id) values (v_id, v_worker_uid) on conflict do nothing;

  for v_employer_member in
    select user_id from public.employer_memberships where employer_id = v_employer_id and state = 'active'
  loop
    insert into public.conversation_participants (conversation_id, user_id) values (v_id, v_employer_member) on conflict do nothing;
  end loop;

  return v_id;
end;
$$;

create or replace function public.get_public_published_jobs_v2()
returns table(
  id uuid, employer_id uuid, title text, company text, city text, area text, state_name text,
  postal_code text, category text, delivery_category text, employment_type text, delivery_mode text,
  compensation_mode text, salary_min_inr integer, salary_max_inr integer, daily_pay_inr integer,
  per_order_pay_inr integer, incentive_summary text, joining_bonus_inr integer,
  fuel_allowance boolean, ev_charging_allowance boolean, company_vehicle_provided boolean,
  requires_driving_licence boolean, fresher_friendly boolean, immediate_joining boolean,
  experience_required text, shift_timing text, shift_start text, shift_end text,
  working_days text, weekly_off text, reporting_hub text, delivery_zone text,
  smartphone_required boolean, openings_count integer, urgency text, joining_date text,
  deductions_note text, interview_mode text, interview_location text,
  screening_questions jsonb, employer_verification_state text, employer_business_kind text,
  description text, expires_at timestamptz, created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return query
  select
    j.id, j.employer_id, j.title,
    coalesce(nullif(e.display_name, ''), e.legal_name, 'Verified Logistics Partner')::text as company,
    j.city,
    coalesce(j.area, 'Central')::text as area,
    j.state_name,
    j.postal_code,
    j.category,
    coalesce(j.delivery_category, 'parcel_delivery')::text as delivery_category,
    coalesce(j.employment_type, 'full_time')::text as employment_type,
    coalesce(j.delivery_mode, 'motorcycle')::text as delivery_mode,
    coalesce(j.compensation_mode, 'monthly')::text as compensation_mode,
    coalesce(j.salary_min_inr, 18000),
    coalesce(j.salary_max_inr, 24000),
    j.daily_pay_inr,
    j.per_order_pay_inr,
    j.incentive_summary,
    j.joining_bonus_inr,
    coalesce(j.fuel_allowance, false),
    coalesce(j.ev_charging_allowance, false),
    coalesce(j.company_vehicle_provided, false),
    coalesce(j.requires_driving_licence, false),
    coalesce(j.fresher_friendly, true),
    coalesce(j.immediate_joining, false),
    coalesce(j.experience_required, 'fresher')::text,
    coalesce(j.shift_timing, 'Day 9–6')::text,
    j.shift_start,
    j.shift_end,
    coalesce(j.working_days, '6 days/week')::text,
    coalesce(j.weekly_off, '1 rotational day off')::text,
    j.reporting_hub,
    j.delivery_zone,
    coalesce(j.smartphone_required, true),
    coalesce(j.openings_count, 1),
    coalesce(j.urgency, 'normal')::text,
    j.joining_date,
    j.deductions_note,
    coalesce(j.interview_mode, 'in_person')::text,
    j.interview_location,
    coalesce(j.screening_questions, '[]'::jsonb),
    e.verification_state::text,
    e.business_kind::text,
    j.description,
    coalesce(j.expires_at, now() + interval '30 days'),
    j.created_at
  from public.jobs j
  join public.employers e on e.id = j.employer_id
  where j.state = 'published'
    and (j.expires_at is null or j.expires_at > clock_timestamp())
    and e.verification_state = 'verified'
  order by j.created_at desc;
end;
$$;

create or replace function public.apply_to_job_v2(
  p_job_id uuid,
  p_screening_answers jsonb default '[]'::jsonb
)
returns table(application_id uuid, was_existing boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
begin
  select * into v_res from public.apply_to_job(p_job_id) limit 1;
  if not coalesce(v_res.was_existing, false) and p_screening_answers is not null and jsonb_typeof(p_screening_answers) = 'array' then
    update public.job_applications
    set screening_answers = p_screening_answers
    where id = v_res.application_id;
  end if;
  return query select v_res.application_id, v_res.was_existing;
end;
$$;

create or replace function public.set_application_status_v2(
  p_application_id uuid,
  p_status public.application_state,
  p_reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.job_applications%rowtype;
  v_allowed boolean := false;
  v_worker_uid uuid;
  v_job_title text;
  v_company_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select a.* into v_app from public.job_applications a where a.id = p_application_id for update;
  if not found then raise exception 'Application not found'; end if;

  -- Terminal states cannot revert; 'joined' and 'withdrawn' and 'rejected' are immutable.
  -- 'hired' may only advance forward to 'joined'.
  if v_app.status in ('withdrawn', 'rejected', 'joined') then
    raise exception 'Terminal application status cannot be altered';
  end if;
  if v_app.status = 'hired' and p_status <> 'joined' then
    raise exception 'Hired application cannot revert to an earlier stage';
  end if;

  if p_status = 'withdrawn' then
    v_allowed := v_app.worker_id = public.current_worker_id();
  else
    v_allowed := v_app.worker_id is distinct from public.current_worker_id()
      and exists (
        select 1 from public.jobs j
        join public.employer_memberships m on m.employer_id = j.employer_id
        where j.id = v_app.job_id
          and m.user_id = auth.uid()
          and m.state = 'active'
          and m.role in ('owner','manager','recruiter')
      )
      and (
        (v_app.status = 'applied' and p_status in ('reviewing','shortlisted','interview_scheduled','selected','rejected'))
        or (v_app.status = 'reviewing' and p_status in ('shortlisted','interview_scheduled','selected','rejected'))
        or (v_app.status = 'shortlisted' and p_status in ('interview_scheduled','selected','hired','rejected'))
        or (v_app.status = 'interview_scheduled' and p_status in ('selected','hired','rejected'))
        or (v_app.status = 'selected' and p_status in ('hired','joined','rejected'))
        or (v_app.status = 'hired' and p_status = 'joined')
      );
  end if;

  if not v_allowed and not public.is_admin() then
    raise exception 'Not authorized for this status transition' using errcode = '42501';
  end if;

  update public.job_applications set status = p_status, updated_at = now() where id = p_application_id;
  insert into public.application_status_history (application_id, old_status, new_status, changed_by, reason)
  values (p_application_id, v_app.status, p_status, auth.uid(), nullif(trim(coalesce(p_reason, '')), ''));

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'application_status_v2', 'application', p_application_id::text,
    jsonb_build_object('old_status', v_app.status, 'new_status', p_status));

  if p_status in ('shortlisted','interview_scheduled','selected','hired') then
    perform public.ensure_application_conversation(p_application_id);
  end if;

  select w.user_id, j.title, coalesce(nullif(e.display_name,''), e.legal_name)
  into v_worker_uid, v_job_title, v_company_name
  from public.workers w
  join public.jobs j on j.id = v_app.job_id
  join public.employers e on e.id = j.employer_id
  where w.id = v_app.worker_id;

  if v_worker_uid is not null then
    insert into public.notifications (user_id, kind, payload)
    values (v_worker_uid, 'application_status_update',
      jsonb_build_object('application_id', p_application_id, 'job_id', v_app.job_id, 'job_title', v_job_title, 'company', v_company_name, 'new_status', p_status));
  end if;
end;
$$;

create or replace function public.schedule_interview(
  p_application_id uuid,
  p_scheduled_at timestamptz,
  p_interview_mode text,
  p_location_or_details text,
  p_interviewer_name text default null,
  p_employer_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_app public.job_applications%rowtype;
  v_job public.jobs%rowtype;
  v_worker_uid uuid;
  v_interview_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into v_app from public.job_applications where id = p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_app.status in ('withdrawn','rejected','joined') then
    raise exception 'Cannot schedule interview for terminal application';
  end if;
  select * into v_job from public.jobs where id = v_app.job_id;
  if not exists (
    select 1 from public.employer_memberships m
    where m.employer_id = v_job.employer_id and m.user_id = v_uid and m.state = 'active' and m.role in ('owner','manager','recruiter')
  ) and not public.is_admin() then
    raise exception 'Employer permission required' using errcode = '42501';
  end if;
  if p_scheduled_at <= now() - interval '5 minutes' then
    raise exception 'Interview time must be in the future';
  end if;

  -- Cancel prior pending/rescheduled interview cleanly before inserting new slot
  update public.interviews
  set status = 'rescheduled', updated_at = now()
  where application_id = p_application_id
    and status in ('scheduled','accepted','reschedule_requested','rescheduled');

  insert into public.interviews (
    application_id, job_id, employer_id, worker_id, scheduled_at,
    interview_mode, location_or_details, interviewer_name, employer_note, created_by
  ) values (
    p_application_id, v_job.id, v_job.employer_id, v_app.worker_id, p_scheduled_at,
    coalesce(nullif(p_interview_mode,''), 'in_person'), trim(p_location_or_details),
    nullif(trim(coalesce(p_interviewer_name,'')), ''), nullif(trim(coalesce(p_employer_note,'')), ''), v_uid
  ) returning id into v_interview_id;

  if v_app.status in ('applied','reviewing','shortlisted') then
    perform public.set_application_status_v2(p_application_id, 'interview_scheduled', 'Interview scheduled');
  end if;

  select w.user_id into v_worker_uid from public.workers w where w.id = v_app.worker_id;
  if v_worker_uid is not null then
    insert into public.notifications (user_id, kind, payload)
    values (v_worker_uid, 'interview_scheduled', jsonb_build_object(
      'interview_id', v_interview_id, 'application_id', p_application_id,
      'job_id', v_job.id, 'job_title', v_job.title, 'scheduled_at', p_scheduled_at
    ));
  end if;

  return v_interview_id;
end;
$$;

create or replace function public.respond_to_interview(
  p_interview_id uuid,
  p_action text,
  p_worker_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_int public.interviews%rowtype;
  v_worker_id uuid := public.current_worker_id();
  v_member_user uuid;
begin
  if v_uid is null or v_worker_id is null then raise exception 'Worker authentication required' using errcode = '42501'; end if;
  select * into v_int from public.interviews where id = p_interview_id for update;
  if not found or v_int.worker_id <> v_worker_id then
    raise exception 'Interview not found or unauthorized' using errcode = '42501';
  end if;
  if p_action not in ('accept','decline','reschedule') then
    raise exception 'Invalid interview response action';
  end if;

  update public.interviews
  set status = case p_action
        when 'accept' then 'accepted'
        when 'decline' then 'declined'
        else 'reschedule_requested'
      end,
      worker_note = nullif(trim(coalesce(p_worker_note, '')), ''),
      updated_at = now()
  where id = p_interview_id;

  for v_member_user in
    select m.user_id from public.employer_memberships m
    where m.employer_id = v_int.employer_id and m.state = 'active'
  loop
    insert into public.notifications (user_id, kind, payload)
    values (v_member_user, 'interview_response', jsonb_build_object(
      'interview_id', p_interview_id, 'application_id', v_int.application_id, 'response', p_action
    ));
  end loop;
end;
$$;

create or replace function public.update_interview_outcome(
  p_interview_id uuid,
  p_status text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_int public.interviews%rowtype;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select * into v_int from public.interviews where id = p_interview_id for update;
  if not found then raise exception 'Interview not found'; end if;
  if not public.is_active_employer_member(v_int.employer_id) and not public.is_admin() then
    raise exception 'Employer permission required' using errcode = '42501';
  end if;
  if p_status not in ('completed','cancelled','no_show','rescheduled') then
    raise exception 'Invalid interview outcome status';
  end if;
  update public.interviews
  set status = p_status,
      employer_note = coalesce(nullif(trim(coalesce(p_note,'')), ''), employer_note),
      updated_at = now()
  where id = p_interview_id;
end;
$$;

create or replace function public.mark_all_notifications_read()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null;
end;
$$;

create or replace function public.report_entity(
  p_report_kind text,
  p_job_id uuid default null,
  p_employer_id uuid default null,
  p_reported_user_id uuid default null,
  p_reason_code text default null,
  p_details text default ''
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_details, ''))) < 5 then
    raise exception 'Please provide at least 5 characters explaining the concern';
  end if;
  insert into public.user_reports (
    reporter_id, reported_user_id, job_id, employer_id, report_kind, reason_code, details
  ) values (
    v_uid, p_reported_user_id, p_job_id, p_employer_id,
    coalesce(nullif(p_report_kind, ''), 'job'), nullif(trim(coalesce(p_reason_code, '')), ''), trim(p_details)
  ) returning id into v_id;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'safety_report_submitted', p_report_kind, coalesce(p_job_id::text, p_employer_id::text, v_id::text),
    jsonb_build_object('report_id', v_id, 'reason_code', p_reason_code));

  return v_id;
end;
$$;

create or replace function public.admin_resolve_report(
  p_report_id uuid,
  p_status public.ticket_state,
  p_resolution_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Admin only' using errcode = '42501'; end if;
  if char_length(trim(coalesce(p_resolution_note, ''))) < 5 then
    raise exception 'Moderation resolution reason is required';
  end if;
  update public.user_reports
  set status = p_status,
      resolution_note = trim(p_resolution_note),
      resolved_by = auth.uid(),
      resolved_at = now()
  where id = p_report_id;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'admin_report_resolved', 'user_report', p_report_id::text,
    jsonb_build_object('status', p_status, 'note', trim(p_resolution_note)));
end;
$$;

create or replace function public.manage_employer_team_member(
  p_employer_id uuid,
  p_target_user_id uuid,
  p_action text,
  p_role public.membership_role default 'recruiter'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_is_owner boolean;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  select exists(
    select 1 from public.employer_memberships m
    where m.employer_id = p_employer_id and m.user_id = v_uid and m.state = 'active' and m.role = 'owner'
  ) into v_is_owner;
  if not v_is_owner and not public.is_admin() then
    raise exception 'Organization Owner privilege required' using errcode = '42501';
  end if;
  if p_target_user_id = v_uid then
    raise exception 'Cannot change your own membership role or status here';
  end if;

  if p_action = 'set_role' then
    update public.employer_memberships set role = p_role where employer_id = p_employer_id and user_id = p_target_user_id;
  elsif p_action = 'remove' then
    update public.employer_memberships set state = 'removed' where employer_id = p_employer_id and user_id = p_target_user_id;
  elsif p_action = 'activate' then
    update public.employer_memberships set state = 'active' where employer_id = p_employer_id and user_id = p_target_user_id;
  else
    raise exception 'Unsupported team action';
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'employer_team_' || p_action, 'employer_membership', p_target_user_id::text,
    jsonb_build_object('employer_id', p_employer_id, 'role', p_role));
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Least-Privilege Table, Column & Routine Grants for V2 Extensions
-- ---------------------------------------------------------------------------
revoke all on public.application_notes, public.interviews, public.saved_candidates,
  public.worker_account_requests, public.conversation_blocks from public, anon, authenticated;

grant select, insert, update, delete on public.application_notes, public.saved_candidates, public.conversation_blocks to authenticated;
grant select on public.interviews to authenticated;
grant select, insert on public.worker_account_requests to authenticated;

grant insert (
  user_id, full_name, phone_e164, email, photo_path, address_line, locality, city, state_name,
  postal_code, category, experience_band, vehicle_type, has_own_vehicle, fuel_support_required,
  discoverable, availability, preferred_language, age_confirmed, has_driving_licence,
  employment_preference, shift_preference, joining_availability, expected_earnings_inr,
  expected_earnings_period, willing_nearby_areas, allow_direct_discovery_invites,
  public_profile_opt_in, whatsapp_consent, updated_at
) on public.workers to authenticated;

grant update (
  full_name, phone_e164, email, photo_path, address_line, locality, city, state_name,
  postal_code, category, experience_band, vehicle_type, has_own_vehicle, fuel_support_required,
  discoverable, availability, preferred_language, age_confirmed, has_driving_licence,
  employment_preference, shift_preference, joining_availability, expected_earnings_inr,
  expected_earnings_period, willing_nearby_areas, allow_direct_discovery_invites,
  public_profile_opt_in, whatsapp_consent, updated_at
) on public.workers to authenticated;

grant insert (
  employer_id, created_by, title, category, delivery_category, employment_type, delivery_mode,
  compensation_mode, description, city, area, state_name, postal_code, work_address,
  salary_min_inr, salary_max_inr, daily_pay_inr, per_order_pay_inr, incentive_summary,
  joining_bonus_inr, fuel_allowance, ev_charging_allowance, company_vehicle_provided,
  requires_driving_licence, fresher_friendly, immediate_joining, experience_required,
  shift_timing, shift_start, shift_end, working_days, weekly_off, reporting_hub,
  delivery_zone, search_radius_km, smartphone_required, openings_count, urgency,
  joining_date, deductions_note, interview_mode, interview_location, screening_questions,
  is_template, template_name, expires_at, state
) on public.jobs to authenticated;

grant update (
  title, category, delivery_category, employment_type, delivery_mode, compensation_mode,
  description, city, area, state_name, postal_code, work_address, salary_min_inr, salary_max_inr,
  daily_pay_inr, per_order_pay_inr, incentive_summary, joining_bonus_inr, fuel_allowance,
  ev_charging_allowance, company_vehicle_provided, requires_driving_licence, fresher_friendly,
  immediate_joining, experience_required, shift_timing, shift_start, shift_end, working_days,
  weekly_off, reporting_hub, delivery_zone, search_radius_km, smartphone_required,
  openings_count, urgency, joining_date, deductions_note, interview_mode, interview_location,
  screening_questions, is_template, template_name, expires_at, updated_at
) on public.jobs to authenticated;

grant update (
  display_name, business_kind, industry, city, website, gst_number, contact_name,
  contact_designation, hiring_categories, hiring_cities, updated_at
) on public.employers to authenticated;

grant execute on function public.get_public_published_jobs_v2() to anon, authenticated, service_role;

grant execute on function
  public.apply_to_job_v2(uuid, jsonb),
  public.set_application_status_v2(uuid, public.application_state, text),
  public.schedule_interview(uuid, timestamptz, text, text, text, text),
  public.respond_to_interview(uuid, text, text),
  public.update_interview_outcome(uuid, text, text),
  public.mark_all_notifications_read(),
  public.report_entity(text, uuid, uuid, uuid, text, text),
  public.admin_resolve_report(uuid, public.ticket_state, text),
  public.manage_employer_team_member(uuid, uuid, text, public.membership_role)
to authenticated, service_role;

-- Employer update policy on own business metadata (excluding verification_state/id/created_by!)
drop policy if exists employer_owner_update on public.employers;
create policy employer_owner_update on public.employers
  for update to authenticated
  using (exists(select 1 from public.employer_memberships m where m.employer_id = id and m.user_id = auth.uid() and m.state = 'active' and m.role in ('owner','manager')))
  with check (exists(select 1 from public.employer_memberships m where m.employer_id = id and m.user_id = auth.uid() and m.state = 'active' and m.role in ('owner','manager')));

commit;
