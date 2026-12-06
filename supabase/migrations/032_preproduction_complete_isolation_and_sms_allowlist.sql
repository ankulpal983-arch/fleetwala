-- Migration 032: Complete Pre-Production Read/RPC/SMS Allowlist Isolation
-- Safety: Strictly additive & idempotent hardening. Preserves all existing data, users, jobs, employers, and applications.
-- Behavior when preproduction_access_settings.restricted_mode = false: public & authenticated flows work normally.
-- Behavior when preproduction_access_settings.restricted_mode = true: anon & non-allowlisted authenticated callers receive 0 rows / 42501 rejections across all tables, RPCs, and SMS OTP hook allowlist checks.

-- ============================================================================
-- 1. SERVER-SIDE SMS OTP ALLOWLIST CHECK (FOR CONNECTOTP / SEND-SMS HOOK)
-- ============================================================================

create or replace function public.is_sms_phone_allowlisted(p_phone_e164 text)
returns table (
  restricted boolean,
  allowed boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_restricted boolean := false;
  v_phone text := public.normalize_verified_indian_mobile(p_phone_e164);
  v_allowed boolean := false;
begin
  select coalesce(s.restricted_mode, false)
  into v_restricted
  from public.preproduction_access_settings s
  where s.singleton = true;

  v_restricted := coalesce(v_restricted, false);

  if not v_restricted then
    return query select false, true;
    return;
  end if;

  if v_phone is null then
    return query select true, false;
    return;
  end if;

  v_allowed := exists (
    select 1
    from public.preproduction_allowlist al
    where al.is_active = true
      and al.phone_e164 = v_phone
  ) or exists (
    select 1
    from public.admin_principals ap
    join auth.users u on u.id = ap.user_id
    where u.phone_confirmed_at is not null
      and public.normalize_verified_indian_mobile(u.phone) = v_phone
  ) or exists (
    select 1
    from public.preproduction_allowlist al
    join auth.users u on u.id = al.user_id
    where al.is_active = true
      and u.phone_confirmed_at is not null
      and public.normalize_verified_indian_mobile(u.phone) = v_phone
  );

  return query select true, coalesce(v_allowed, false);
end;
$$;

revoke all on function public.is_sms_phone_allowlisted(text) from public, anon, authenticated;
grant execute on function public.is_sms_phone_allowlisted(text) to postgres, service_role;

-- ============================================================================
-- 2. RESTRICTIVE PRE-PRODUCTION READ + WRITE POLICIES ACROSS ALL BUSINESS TABLES
-- ============================================================================
-- Enforce USING (public.is_preproduction_authorized()) as well as WITH CHECK so
-- restricted_mode = true blocks direct SELECTs by anon AND non-allowlisted users.

do $$
declare
  v_tbl text;
  v_pol text;
begin
  for v_tbl, v_pol in values
    ('workers', 'workers_preprod_restrict'),
    ('worker_preferences', 'worker_prefs_preprod_restrict'),
    ('worker_skills', 'worker_skills_preprod_restrict'),
    ('worker_documents', 'worker_docs_preprod_restrict'),
    ('worker_account_requests', 'worker_account_requests_preprod_restrict'),
    ('employers', 'employers_preprod_restrict'),
    ('employer_memberships', 'employer_memberships_preprod_restrict'),
    ('employer_verification_reviews', 'employer_verification_reviews_preprod_restrict'),
    ('jobs', 'jobs_preprod_restrict'),
    ('job_status_history', 'job_status_history_preprod_restrict'),
    ('saved_jobs', 'saved_jobs_preprod_restrict'),
    ('job_applications', 'job_applications_preprod_restrict'),
    ('application_notes', 'application_notes_preprod_restrict'),
    ('application_status_history', 'application_status_history_preprod_restrict'),
    ('interviews', 'interviews_preprod_restrict'),
    ('conversations', 'conversations_preprod_restrict'),
    ('conversation_participants', 'conversation_participants_preprod_restrict'),
    ('messages', 'messages_preprod_restrict'),
    ('conversation_blocks', 'conversation_blocks_preprod_restrict'),
    ('candidate_invitations', 'candidate_invitations_preprod_restrict'),
    ('saved_candidates', 'saved_candidates_preprod_restrict'),
    ('notifications', 'notifications_preprod_restrict'),
    ('support_tickets', 'support_tickets_preprod_restrict'),
    ('user_reports', 'user_reports_preprod_restrict'),
    ('contact_unlocks', 'contact_unlocks_preprod_restrict'),
    ('job_entitlements', 'job_entitlements_preprod_restrict'),
    ('payment_orders', 'payment_orders_preprod_restrict'),
    ('payment_events', 'payment_events_preprod_restrict'),
    ('payment_disputes', 'payment_disputes_preprod_restrict')
  loop
    execute format('drop policy if exists %I on public.%I', v_pol, v_tbl);
    execute format(
      'create policy %I on public.%I as restrictive for all to anon, authenticated using (public.is_preproduction_authorized()) with check (public.is_preproduction_authorized())',
      v_pol,
      v_tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 3. HARDEN SECURITY DEFINER READ & DISCOVERY RPCS FOR PRE-PRODUCTION MODE
-- ============================================================================

create or replace function public.get_public_published_jobs()
returns table (
  id uuid,
  employer_id uuid,
  title text,
  company text,
  city text,
  area text,
  category text,
  description text,
  salary_min_inr integer,
  salary_max_inr integer,
  requires_driving_licence boolean,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_preproduction_authorized() then
    return;
  end if;

  return query
  select
    j.id, j.employer_id, j.title,
    coalesce(e.legal_name, 'Verified Logistics Partner')::text as company,
    j.city,
    coalesce(j.area, 'Central')::text as area,
    j.category, j.description,
    coalesce(j.salary_min_inr, 18000),
    coalesce(j.salary_max_inr, 24000),
    coalesce(j.requires_driving_licence, false),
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

create or replace function public.get_public_published_jobs_v2()
returns table (
  id uuid,
  employer_id uuid,
  title text,
  company text,
  city text,
  area text,
  state_name text,
  postal_code text,
  category text,
  delivery_category text,
  employment_type text,
  delivery_mode text,
  compensation_mode text,
  salary_min_inr integer,
  salary_max_inr integer,
  daily_pay_inr integer,
  per_order_pay_inr integer,
  incentive_summary text,
  joining_bonus_inr integer,
  fuel_allowance boolean,
  ev_charging_allowance boolean,
  company_vehicle_provided boolean,
  requires_driving_licence boolean,
  fresher_friendly boolean,
  immediate_joining boolean,
  experience_required text,
  shift_timing text,
  shift_start text,
  shift_end text,
  working_days text,
  weekly_off text,
  reporting_hub text,
  delivery_zone text,
  smartphone_required boolean,
  openings_count integer,
  urgency text,
  joining_date text,
  deductions_note text,
  interview_mode text,
  interview_location text,
  screening_questions jsonb,
  employer_verification_state text,
  employer_business_kind text,
  description text,
  expires_at timestamptz,
  created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_preproduction_authorized() then
    return;
  end if;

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

create or replace function public.discover_workers(
  p_city text default null,
  p_area text default null,
  p_category text default null,
  p_experience text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  candidate_handle text,
  city text,
  area text,
  category text,
  experience_band text,
  vehicle_type text,
  has_own_vehicle boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_city_clean text := nullif(trim(regexp_replace(coalesce(p_city, ''), '\s+', ' ', 'g')), '');
  v_area_clean text := nullif(trim(regexp_replace(coalesce(p_area, ''), '\s+', ' ', 'g')), '');
begin
  perform public.require_preproduction_access();

  if auth.uid() is null or not exists (
    select 1
    from public.employer_memberships m
    join public.employers e on e.id = m.employer_id
    join public.user_accounts u on u.user_id = m.user_id
    where m.user_id = auth.uid()
      and m.state = 'active'
      and e.verification_state = 'verified'
      and u.account_state = 'active'
  ) then
    raise exception 'Active verified employer membership required' using errcode = '42501';
  end if;

  if p_limit not between 1 and 50 or p_offset < 0 then
    raise exception 'Invalid pagination';
  end if;

  if lower(coalesce(v_city_clean, '')) in ('all', 'all regions') then
    v_city_clean := null;
  end if;
  if lower(coalesce(v_area_clean, '')) in ('all', 'all localities') then
    v_area_clean := null;
  end if;

  return query
  select
    encode(extensions.digest(w.id::text, 'sha256'), 'hex') as candidate_handle,
    coalesce(nullif(trim(w.city), ''), 'India') as city,
    public.safe_worker_locality(w.city, w.locality, w.address_line) as area,
    w.category, w.experience_band, w.vehicle_type, w.has_own_vehicle
  from public.workers w
  join public.user_accounts u on u.user_id = w.user_id
  where w.discoverable = true
    and w.account_state = 'active'
    and u.account_state = 'active'
    and (
      v_city_clean is null
      or lower(coalesce(w.city, '')) = lower(left(v_city_clean, 100))
      or lower(coalesce(w.city, '')) like '%' || lower(left(v_city_clean, 100)) || '%'
      or lower(public.safe_worker_locality(w.city, w.locality, w.address_line)) like '%' || lower(left(v_city_clean, 100)) || '%'
    )
    and (
      v_area_clean is null
      or lower(public.safe_worker_locality(w.city, w.locality, w.address_line)) like '%' || lower(left(v_area_clean, 100)) || '%'
      or lower(coalesce(w.city, '')) = lower(left(v_area_clean, 100))
    )
    and (p_category is null or p_category = '' or w.category = p_category or w.category is null)
    and (p_experience is null or p_experience = '' or w.experience_band = p_experience)
  order by w.updated_at desc nulls last, w.created_at desc
  limit p_limit offset p_offset;
end;
$$;

create or replace function public.discover_candidates(
  p_city text default null,
  p_area text default null,
  p_category text default null,
  p_experience text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  candidate_handle text,
  city text,
  area text,
  category text,
  experience_band text,
  vehicle_type text,
  has_own_vehicle boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_preproduction_access();

  return query
  select d.candidate_handle, d.city, d.area, d.category, d.experience_band, d.vehicle_type, d.has_own_vehicle
  from public.discover_workers(p_city, p_area, p_category, p_experience, p_limit, p_offset) d;
end;
$$;

create or replace function public.get_current_employer_org()
returns table (
  id uuid,
  legal_name text,
  employer_type public.employer_type,
  verification_state text,
  role public.membership_role
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or not public.is_preproduction_authorized(v_uid) then
    return;
  end if;

  return query
  select e.id, e.legal_name, e.employer_type, e.verification_state, m.role
  from public.employer_memberships m
  join public.employers e on e.id = m.employer_id
  join public.user_accounts u on u.user_id = m.user_id
  where m.user_id = v_uid and m.state = 'active' and u.account_state = 'active'
  order by m.created_at asc
  limit 1;

  if found then
    return;
  end if;

  return query
  with repaired as (
    insert into public.employer_memberships (employer_id, user_id, role, state)
    select e.id, v_uid, 'owner'::public.membership_role, 'active'::public.membership_state
    from public.employers e
    where e.created_by = v_uid
    order by e.created_at desc
    limit 1
    on conflict (employer_id, user_id) do update set role = 'owner', state = 'active'
    returning employer_id, role
  )
  select e.id, e.legal_name, e.employer_type, e.verification_state, r.role
  from repaired r
  join public.employers e on e.id = r.employer_id
  limit 1;
end;
$$;

create or replace function public.get_employer_applicants(p_employer_id uuid default null)
returns table (
  application_id uuid,
  job_id uuid,
  job_title text,
  company_name text,
  candidate_code text,
  candidate_handle text,
  worker_city text,
  worker_area text,
  experience_band text,
  vehicle_type text,
  has_own_vehicle boolean,
  latest_status public.application_state,
  created_at timestamptz,
  status_history jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_target_emp_id uuid := p_employer_id;
  v_is_admin boolean := public.is_admin();
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform public.require_preproduction_access();

  if v_target_emp_id is not null then
    if not (public.is_active_employer_member(v_target_emp_id) or v_is_admin) then
      raise exception 'Not authorized for this organization' using errcode = '42501';
    end if;
  elsif not v_is_admin then
    select m.employer_id into v_target_emp_id
    from public.employer_memberships m
    join public.user_accounts u on u.user_id = m.user_id
    where m.user_id = v_uid and m.state = 'active' and u.account_state = 'active'
    order by m.created_at asc limit 1;
    if v_target_emp_id is null then return; end if;
  end if;

  return query
  select
    a.id as application_id, a.job_id, j.title as job_title,
    coalesce(e.legal_name, 'Organization') as company_name,
    'FW-' || upper(substr(encode(extensions.digest(w.id::text, 'sha256'), 'hex'), 1, 6)) as candidate_code,
    encode(extensions.digest(w.id::text, 'sha256'), 'hex') as candidate_handle,
    coalesce(w.city, 'India') as worker_city,
    public.safe_worker_locality(w.city, w.locality, w.address_line) as worker_area,
    coalesce(w.experience_band, 'fresher') as experience_band,
    coalesce(w.vehicle_type, 'none') as vehicle_type,
    coalesce(w.has_own_vehicle, false) as has_own_vehicle,
    a.status as latest_status, a.created_at,
    coalesce(
      (select jsonb_agg(jsonb_build_object('status', h.new_status, 'at', h.changed_at) order by h.changed_at asc)
       from public.application_status_history h where h.application_id = a.id),
      jsonb_build_array(jsonb_build_object('status', a.status, 'at', a.created_at))
    ) as status_history
  from public.job_applications a
  join public.jobs j on j.id = a.job_id
  join public.employers e on e.id = j.employer_id
  join public.workers w on w.id = a.worker_id
  where (v_target_emp_id is null or j.employer_id = v_target_emp_id)
  order by a.created_at desc;
end;
$$;

create or replace function public.get_worker_applications()
returns table (
  application_id uuid,
  job_id uuid,
  job_title text,
  company_name text,
  city text,
  area text,
  job_state public.job_state,
  latest_status public.application_state,
  created_at timestamptz,
  status_history jsonb
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_worker_id uuid := public.current_worker_id();
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform public.require_preproduction_access();
  if v_worker_id is null then return; end if;

  return query
  select
    a.id as application_id, a.job_id, j.title as job_title,
    coalesce(e.legal_name, 'Verified Logistics Partner') as company_name,
    j.city, coalesce(j.area, 'Central') as area,
    j.state as job_state, a.status as latest_status, a.created_at,
    coalesce(
      (select jsonb_agg(jsonb_build_object('status', h.new_status, 'at', h.changed_at) order by h.changed_at asc)
       from public.application_status_history h where h.application_id = a.id),
      jsonb_build_array(jsonb_build_object('status', a.status, 'at', a.created_at))
    ) as status_history
  from public.job_applications a
  join public.jobs j on j.id = a.job_id
  join public.employers e on e.id = j.employer_id
  where a.worker_id = v_worker_id
  order by a.created_at desc;
end;
$$;

create or replace function public.get_user_conversations()
returns table (
  conversation_id uuid,
  application_id uuid,
  job_id uuid,
  job_title text,
  participant_name text,
  participant_role text,
  last_message_text text,
  last_message_at timestamptz,
  messages_json jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform public.require_preproduction_access();

  return query
  select
    c.id as conversation_id, c.application_id, j.id as job_id, j.title as job_title,
    case when w.user_id = v_uid then coalesce(e.legal_name, 'Hiring Team') else coalesce(w.full_name, 'Candidate') end as participant_name,
    case when w.user_id = v_uid then 'Employer' else 'Candidate' end as participant_role,
    lm.body as last_message_text, lm.created_at as last_message_at,
    coalesce(
      (select jsonb_agg(jsonb_build_object('id', m.id, 'from', case when m.sender_id = v_uid then 'me' else 'them' end, 'text', m.body, 'at', m.created_at) order by m.created_at asc)
       from public.messages m where m.conversation_id = c.id),
      '[]'::jsonb
    ) as messages_json
  from public.conversations c
  join public.job_applications a on a.id = c.application_id
  join public.jobs j on j.id = a.job_id
  join public.employers e on e.id = j.employer_id
  join public.workers w on w.id = a.worker_id
  left join lateral (
    select m.body, m.created_at from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1
  ) lm on true
  where public.can_access_conversation(c.id)
  order by coalesce(lm.created_at, c.created_at) desc;
end;
$$;

create or replace function public.get_worker_candidate_invitations()
returns table (
  id uuid,
  job_id uuid,
  job_title text,
  employer_name text,
  message text,
  status text,
  created_at timestamptz,
  expires_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_worker_id uuid := public.current_worker_id();
begin
  if v_uid is null or not public.is_preproduction_authorized(v_uid) or v_worker_id is null then
    return;
  end if;

  return query
  select i.id, i.job_id, coalesce(j.title, 'General Logistics Opportunity')::text as job_title,
    e.legal_name::text as employer_name, i.message, i.status, i.created_at, i.expires_at
  from public.candidate_invitations i
  join public.employers e on e.id = i.employer_id
  left join public.jobs j on j.id = i.job_id
  where i.worker_id = v_worker_id
  order by i.created_at desc;
end;
$$;

create or replace function public.get_employer_candidate_invitations(p_job_id uuid default null)
returns table (
  id uuid,
  candidate_handle text,
  job_id uuid,
  job_title text,
  message text,
  status text,
  created_at timestamptz,
  responded_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_employer_id uuid;
begin
  if v_uid is null or not public.is_preproduction_authorized(v_uid) then
    return;
  end if;

  select m.employer_id into v_employer_id
  from public.employer_memberships m
  join public.user_accounts u on u.user_id = m.user_id
  where m.user_id = v_uid and m.state = 'active' and u.account_state = 'active'
  limit 1;
  if v_employer_id is null then return; end if;

  return query
  select i.id, i.candidate_handle, i.job_id, coalesce(j.title, 'General Logistics Opportunity')::text as job_title,
    i.message, i.status, i.created_at, i.responded_at
  from public.candidate_invitations i
  left join public.jobs j on j.id = i.job_id
  where i.employer_id = v_employer_id and (p_job_id is null or i.job_id = p_job_id)
  order by i.created_at desc;
end;
$$;

-- ============================================================================
-- 4. HARDEN REMAINING MUTATION & LEGACY SECURITY DEFINER RPCS
-- ============================================================================

create or replace function public.manage_employer_team_member(
  p_employer_id uuid,
  p_target_user_id uuid,
  p_action text,
  p_role public.membership_role default 'recruiter'::public.membership_role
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
  perform public.require_preproduction_access();

  if not public.is_admin() and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before managing employer team members.' using errcode = '42501';
  end if;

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

create or replace function public.mark_notification_read(p_notification_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform public.require_preproduction_access();

  update public.notifications set read_at = coalesce(read_at, clock_timestamp())
  where id = p_notification_id and user_id = auth.uid();
  if not found then raise exception 'Notification not found'; end if;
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
  perform public.require_preproduction_access();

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
  perform public.require_preproduction_access();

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
  perform public.require_preproduction_access();

  if not public.is_admin() and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before updating interview outcomes.' using errcode = '42501';
  end if;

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

create or replace function public.set_application_status(
  p_application_id uuid,
  p_status public.application_state
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.job_applications%rowtype;
  v_allowed boolean;
  v_worker_uid uuid;
  v_job_title text;
  v_company_name text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  perform public.require_preproduction_access();

  if not public.is_admin() and not public.has_verified_mobile(auth.uid()) then
    raise exception 'Verified Indian mobile number required before updating hiring applications.' using errcode = '42501';
  end if;

  select a.* into v_app from public.job_applications a where a.id = p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_app.status in ('withdrawn', 'hired', 'rejected') then raise exception 'Terminal application status cannot be altered'; end if;

  if p_status = 'withdrawn' then
    v_allowed := v_app.worker_id = public.current_worker_id();
  else
    v_allowed := v_app.worker_id is distinct from public.current_worker_id()
      and exists (select 1 from public.jobs j where j.id = v_app.job_id and public.is_active_employer_member(j.employer_id))
      and (
        (v_app.status = 'applied' and p_status in ('reviewing', 'shortlisted', 'rejected'))
        or (v_app.status = 'reviewing' and p_status in ('shortlisted', 'rejected'))
        or (v_app.status = 'shortlisted' and p_status in ('hired', 'rejected'))
      );
  end if;

  if not v_allowed and not public.is_admin() then
    raise exception 'Not authorized for this status transition' using errcode = '42501';
  end if;

  update public.job_applications set status = p_status, updated_at = now() where id = p_application_id;
  insert into public.application_status_history (application_id, old_status, new_status, changed_by)
  values (p_application_id, v_app.status, p_status, auth.uid());
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'application_status', 'application', p_application_id::text, jsonb_build_object('old_status', v_app.status, 'new_status', p_status));

  if p_status = 'shortlisted' then
    perform public.ensure_application_conversation(p_application_id);
  end if;

  select w.user_id, j.title, e.legal_name into v_worker_uid, v_job_title, v_company_name
  from public.workers w join public.jobs j on j.id = v_app.job_id join public.employers e on e.id = j.employer_id
  where w.id = v_app.worker_id;

  if v_worker_uid is not null then
    insert into public.notifications (user_id, kind, payload)
    values (v_worker_uid, 'application_status_update',
      jsonb_build_object('application_id', p_application_id, 'job_id', v_app.job_id, 'job_title', v_job_title, 'company', v_company_name, 'new_status', p_status));
  end if;
end;
$$;

-- ============================================================================
-- 5. STRICT LEAST-PRIVILEGE GRANTS
-- ============================================================================

revoke all on function public.get_public_published_jobs() from public;
grant execute on function public.get_public_published_jobs() to anon, authenticated, service_role;

revoke all on function public.get_public_published_jobs_v2() from public;
grant execute on function public.get_public_published_jobs_v2() to anon, authenticated, service_role;

revoke all on function public.discover_workers(text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.discover_workers(text, text, text, text, integer, integer) to authenticated, service_role;

revoke all on function public.discover_candidates(text, text, text, text, integer, integer) from public, anon, authenticated;
grant execute on function public.discover_candidates(text, text, text, text, integer, integer) to authenticated, service_role;

revoke all on function public.get_current_employer_org() from public, anon, authenticated;
grant execute on function public.get_current_employer_org() to authenticated, service_role;

revoke all on function public.get_employer_applicants(uuid) from public, anon, authenticated;
grant execute on function public.get_employer_applicants(uuid) to authenticated, service_role;

revoke all on function public.get_worker_applications() from public, anon, authenticated;
grant execute on function public.get_worker_applications() to authenticated, service_role;

revoke all on function public.get_user_conversations() from public, anon, authenticated;
grant execute on function public.get_user_conversations() to authenticated, service_role;

revoke all on function public.get_worker_candidate_invitations() from public, anon, authenticated;
grant execute on function public.get_worker_candidate_invitations() to authenticated, service_role;

revoke all on function public.get_employer_candidate_invitations(uuid) from public, anon, authenticated;
grant execute on function public.get_employer_candidate_invitations(uuid) to authenticated, service_role;

revoke all on function public.manage_employer_team_member(uuid, uuid, text, public.membership_role) from public, anon, authenticated;
grant execute on function public.manage_employer_team_member(uuid, uuid, text, public.membership_role) to authenticated, service_role;

revoke all on function public.mark_notification_read(uuid) from public, anon, authenticated;
grant execute on function public.mark_notification_read(uuid) to authenticated, service_role;

revoke all on function public.mark_all_notifications_read() from public, anon, authenticated;
grant execute on function public.mark_all_notifications_read() to authenticated, service_role;

revoke all on function public.report_entity(text, uuid, uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.report_entity(text, uuid, uuid, uuid, text, text) to authenticated, service_role;

revoke all on function public.update_interview_outcome(uuid, text, text) from public, anon, authenticated;
grant execute on function public.update_interview_outcome(uuid, text, text) to authenticated, service_role;

revoke all on function public.set_application_status(uuid, public.application_state) from public, anon, authenticated;
grant execute on function public.set_application_status(uuid, public.application_state) to authenticated, service_role;

revoke all on function public.apply_to_job_v2(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.apply_to_job_v2(uuid, jsonb) to authenticated;
