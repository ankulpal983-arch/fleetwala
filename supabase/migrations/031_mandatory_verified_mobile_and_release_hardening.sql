-- Migration 031: Mandatory Verified Indian Mobile Enforcement, Authoritative Phone Sync & Pre-Production Access Protection
-- Safety: Strictly incremental and non-destructive.
-- Preserves existing users, worker profiles, employers, jobs, applications, interviews, and conversations.

-- ============================================================================
-- 1. AUTHORITATIVE INDIAN MOBILE NORMALIZATION & VERIFICATION HELPERS
-- ============================================================================

create or replace function public.normalize_verified_indian_mobile(p_phone text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when nullif(trim(coalesce(p_phone, '')), '') is null then null
    when trim(p_phone) ~ '^\+?91[6-9][0-9]{9}$' then '+91' || right(trim(p_phone), 10)
    else null
  end;
$$;

create or replace function public.has_verified_mobile(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = coalesce(p_user_id, auth.uid())
      and u.phone_confirmed_at is not null
      and public.normalize_verified_indian_mobile(u.phone) is not null
  );
$$;

revoke all on function public.normalize_verified_indian_mobile(text) from public, anon, authenticated;
grant execute on function public.normalize_verified_indian_mobile(text) to authenticated, service_role;

revoke all on function public.has_verified_mobile(uuid) from public, anon, authenticated;
grant execute on function public.has_verified_mobile(uuid) to authenticated, service_role;

-- ============================================================================
-- 2. PRE-PRODUCTION ACCESS PROTECTION (INACTIVE BY DEFAULT)
-- ============================================================================

create table if not exists public.preproduction_access_settings (
  singleton boolean primary key default true check (singleton),
  restricted_mode boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.preproduction_access_settings enable row level security;
revoke all on table public.preproduction_access_settings from public, anon, authenticated;
grant select, insert, update, delete on table public.preproduction_access_settings to postgres, service_role;

insert into public.preproduction_access_settings (singleton, restricted_mode, updated_by)
values (true, false, 'migration_031_default_open')
on conflict (singleton) do nothing;

create table if not exists public.preproduction_allowlist (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references auth.users(id) on delete cascade,
  email text,
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+91[6-9][0-9]{9}$'),
  role_hint text check (role_hint is null or role_hint in ('worker', 'employer', 'admin', 'reviewer')),
  note text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  created_by uuid
);

create unique index if not exists idx_preprod_allowlist_email
  on public.preproduction_allowlist (lower(email))
  where email is not null;

create unique index if not exists idx_preprod_allowlist_phone
  on public.preproduction_allowlist (phone_e164)
  where phone_e164 is not null;

alter table public.preproduction_allowlist enable row level security;
revoke all on table public.preproduction_allowlist from public, anon, authenticated;
grant select, insert, update, delete on table public.preproduction_allowlist to postgres, service_role;

create or replace function public.is_preproduction_authorized(p_user_id uuid default auth.uid())
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_restricted boolean := false;
  v_uid uuid := coalesce(p_user_id, auth.uid());
begin
  select coalesce(s.restricted_mode, false)
  into v_restricted
  from public.preproduction_access_settings s
  where s.singleton = true;

  if not coalesce(v_restricted, false) then
    return true;
  end if;

  if v_uid is null then
    return false;
  end if;

  if exists (select 1 from public.admin_principals ap where ap.user_id = v_uid) then
    return true;
  end if;

  return exists (
    select 1
    from public.preproduction_allowlist al
    join auth.users u on u.id = v_uid
    where al.is_active = true
      and (
        al.user_id = u.id
        or (
          al.email is not null
          and u.email is not null
          and u.email_confirmed_at is not null
          and lower(al.email) = lower(u.email)
        )
        or (
          al.phone_e164 is not null
          and u.phone_confirmed_at is not null
          and public.normalize_verified_indian_mobile(u.phone) = al.phone_e164
        )
      )
  );
end;
$$;

create or replace function public.require_preproduction_access()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_preproduction_authorized(auth.uid()) then
    raise exception 'Pre-production access is currently restricted to approved reviewers.' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.get_my_verification_status()
returns table (
  user_id uuid,
  email_verified boolean,
  phone_verified boolean,
  verified_phone_masked text,
  preproduction_authorized boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email_ok boolean := false;
  v_phone text := null;
begin
  if v_uid is null then
    return;
  end if;

  select
    (u.email_confirmed_at is not null),
    case
      when u.phone_confirmed_at is not null then public.normalize_verified_indian_mobile(u.phone)
      else null
    end
  into v_email_ok, v_phone
  from auth.users u
  where u.id = v_uid;

  return query
  select
    v_uid,
    coalesce(v_email_ok, false),
    (v_phone is not null),
    case
      when v_phone is not null then '+91 ******' || right(v_phone, 4)
      else null
    end,
    public.is_preproduction_authorized(v_uid);
end;
$$;

create or replace function public.admin_set_preproduction_mode(
  p_restricted boolean,
  p_note text default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  insert into public.preproduction_access_settings (singleton, restricted_mode, updated_at, updated_by)
  values (true, coalesce(p_restricted, false), now(), coalesce(v_uid::text, 'admin'))
  on conflict (singleton) do update set
    restricted_mode = excluded.restricted_mode,
    updated_at = now(),
    updated_by = excluded.updated_by;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (
    v_uid,
    'preproduction_mode_changed',
    'preproduction_access',
    'singleton',
    jsonb_build_object('restricted_mode', coalesce(p_restricted, false), 'note', nullif(trim(coalesce(p_note, '')), ''))
  );

  return coalesce(p_restricted, false);
end;
$$;

create or replace function public.admin_upsert_preproduction_allowlist(
  p_email text default null,
  p_phone text default null,
  p_user_id uuid default null,
  p_role_hint text default 'reviewer',
  p_note text default null,
  p_is_active boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_norm_email text := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_norm_phone text := public.normalize_verified_indian_mobile(p_phone);
  v_id uuid;
begin
  if not public.is_admin() then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if p_phone is not null and nullif(trim(p_phone), '') is not null and v_norm_phone is null then
    raise exception 'Allowlist mobile number must be a valid 10-digit Indian mobile number (+91...)';
  end if;

  if p_user_id is null and v_norm_email is null and v_norm_phone is null then
    raise exception 'Specify at least one of user_id, email, or phone';
  end if;

  select id into v_id
  from public.preproduction_allowlist al
  where (p_user_id is not null and al.user_id = p_user_id)
     or (v_norm_email is not null and lower(al.email) = v_norm_email)
     or (v_norm_phone is not null and al.phone_e164 = v_norm_phone)
  limit 1;

  if v_id is not null then
    update public.preproduction_allowlist
    set user_id = coalesce(p_user_id, user_id),
        email = coalesce(v_norm_email, email),
        phone_e164 = coalesce(v_norm_phone, phone_e164),
        role_hint = coalesce(p_role_hint, role_hint),
        note = coalesce(nullif(trim(coalesce(p_note, '')), ''), note),
        is_active = coalesce(p_is_active, true)
    where id = v_id;
  else
    insert into public.preproduction_allowlist (user_id, email, phone_e164, role_hint, note, is_active, created_by)
    values (p_user_id, v_norm_email, v_norm_phone, p_role_hint, nullif(trim(coalesce(p_note, '')), ''), coalesce(p_is_active, true), v_uid)
    returning id into v_id;
  end if;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (
    v_uid,
    'preproduction_allowlist_upserted',
    'preproduction_allowlist',
    v_id::text,
    jsonb_build_object('role_hint', p_role_hint, 'is_active', coalesce(p_is_active, true))
  );

  return v_id;
end;
$$;

revoke all on function public.is_preproduction_authorized(uuid) from public, anon, authenticated;
grant execute on function public.is_preproduction_authorized(uuid) to authenticated, service_role;

revoke all on function public.require_preproduction_access() from public, anon, authenticated;
grant execute on function public.require_preproduction_access() to authenticated, service_role;

revoke all on function public.get_my_verification_status() from public, anon, authenticated;
grant execute on function public.get_my_verification_status() to authenticated;

revoke all on function public.admin_set_preproduction_mode(boolean, text) from public, anon, authenticated;
grant execute on function public.admin_set_preproduction_mode(boolean, text) to authenticated, service_role;

revoke all on function public.admin_upsert_preproduction_allowlist(text, text, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.admin_upsert_preproduction_allowlist(text, text, uuid, text, text, boolean) to authenticated, service_role;

-- ============================================================================
-- 3. AUTHORITATIVE AUTH.USERS -> WORKERS VERIFIED PHONE SYNC & GUARD TRIGGER
-- ============================================================================

create or replace function public.enforce_worker_mobile_and_privacy_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_verified_e164 text;
  v_is_admin boolean := coalesce(public.is_admin(), false);
begin
  select case
    when u.phone_confirmed_at is not null then public.normalize_verified_indian_mobile(u.phone)
    else null
  end
  into v_verified_e164
  from auth.users u
  where u.id = NEW.user_id;

  -- Never trust client-supplied phone_e164; derive strictly from verified auth.users
  NEW.phone_e164 := v_verified_e164;

  if v_verified_e164 is null and not v_is_admin then
    if TG_OP = 'INSERT' then
      if coalesce(NEW.discoverable, false)
        or coalesce(NEW.public_profile_opt_in, false)
        or coalesce(NEW.allow_direct_discovery_invites, false) then
        raise exception 'Verified Indian mobile number required before enabling employer discoverability.' using errcode = '42501';
      end if;
    elsif TG_OP = 'UPDATE' then
      if (NEW.discoverable is true and coalesce(OLD.discoverable, false) is false)
        or (NEW.public_profile_opt_in is true and coalesce(OLD.public_profile_opt_in, false) is false)
        or (NEW.allow_direct_discovery_invites is true and coalesce(OLD.allow_direct_discovery_invites, false) is false) then
        raise exception 'Verified Indian mobile number required before enabling employer discoverability.' using errcode = '42501';
      end if;
    end if;
  end if;

  return NEW;
end;
$$;

drop trigger if exists workers_mobile_and_privacy_guard on public.workers;
create trigger workers_mobile_and_privacy_guard
  before insert or update on public.workers
  for each row
  execute function public.enforce_worker_mobile_and_privacy_guard();

create or replace function public.on_auth_user_phone_updated()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_verified_e164 text;
begin
  v_verified_e164 := case
    when NEW.phone_confirmed_at is not null then public.normalize_verified_indian_mobile(NEW.phone)
    else null
  end;

  update public.workers
  set phone_e164 = v_verified_e164,
      discoverable = case when v_verified_e164 is null then false else discoverable end,
      updated_at = clock_timestamp()
  where user_id = NEW.id;

  return NEW;
end;
$$;

drop trigger if exists fleetwala_auth_user_phone_sync on auth.users;
create trigger fleetwala_auth_user_phone_sync
  after update of phone, phone_confirmed_at on auth.users
  for each row
  execute function public.on_auth_user_phone_updated();

-- One-time cleanup: synchronize existing workers.phone_e164 strictly to verified auth.users phone
update public.workers w
set phone_e164 = (
  select case
    when u.phone_confirmed_at is not null then public.normalize_verified_indian_mobile(u.phone)
    else null
  end
  from auth.users u
  where u.id = w.user_id
);

-- ============================================================================
-- 4. RESTRICTIVE PRE-PRODUCTION WRITE POLICIES ON CORE TABLES
-- ============================================================================

drop policy if exists workers_preprod_restrict on public.workers;
create policy workers_preprod_restrict on public.workers
  as restrictive
  for all
  to authenticated
  using (true)
  with check (public.is_preproduction_authorized());

drop policy if exists worker_prefs_preprod_restrict on public.worker_preferences;
create policy worker_prefs_preprod_restrict on public.worker_preferences
  as restrictive
  for all
  to authenticated
  using (true)
  with check (public.is_preproduction_authorized());

drop policy if exists worker_skills_preprod_restrict on public.worker_skills;
create policy worker_skills_preprod_restrict on public.worker_skills
  as restrictive
  for all
  to authenticated
  using (true)
  with check (public.is_preproduction_authorized());

drop policy if exists worker_docs_preprod_restrict on public.worker_documents;
create policy worker_docs_preprod_restrict on public.worker_documents
  as restrictive
  for all
  to authenticated
  using (true)
  with check (public.is_preproduction_authorized());

drop policy if exists employers_preprod_restrict on public.employers;
create policy employers_preprod_restrict on public.employers
  as restrictive
  for all
  to authenticated
  using (true)
  with check (public.is_preproduction_authorized());

drop policy if exists jobs_preprod_restrict on public.jobs;
create policy jobs_preprod_restrict on public.jobs
  as restrictive
  for all
  to authenticated
  using (true)
  with check (public.is_preproduction_authorized());

drop policy if exists saved_jobs_preprod_restrict on public.saved_jobs;
create policy saved_jobs_preprod_restrict on public.saved_jobs
  as restrictive
  for all
  to authenticated
  using (true)
  with check (public.is_preproduction_authorized());

drop policy if exists support_tickets_preprod_restrict on public.support_tickets;
create policy support_tickets_preprod_restrict on public.support_tickets
  as restrictive
  for insert
  to authenticated
  with check (public.is_preproduction_authorized());

drop policy if exists user_reports_preprod_restrict on public.user_reports;
create policy user_reports_preprod_restrict on public.user_reports
  as restrictive
  for insert
  to authenticated
  with check (public.is_preproduction_authorized());

-- ============================================================================
-- 5. HARDENED WORKER & EMPLOYER HIRING RPCS (MANDATORY VERIFIED MOBILE)
-- ============================================================================

create or replace function public.save_worker_profile(
  p_full_name text,
  p_city text,
  p_address_line text,
  p_experience_band text,
  p_vehicle_type text,
  p_has_own_vehicle boolean default false,
  p_discoverable boolean default false,
  p_availability text default 'immediate'::text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_worker_id uuid;
  v_sanitized_locality text;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform public.require_preproduction_access();

  if coalesce(p_discoverable, false) and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before enabling employer discoverability.' using errcode = '42501';
  end if;

  if char_length(trim(coalesce(p_full_name, ''))) < 2 then
    raise exception 'Full name must be at least 2 characters';
  end if;

  v_sanitized_locality := public.sanitize_locality(p_address_line, p_city);

  insert into public.user_accounts (user_id, account_state)
  values (v_uid, 'active')
  on conflict (user_id) do nothing;

  insert into public.workers (
    user_id, full_name, city, address_line, locality, experience_band,
    vehicle_type, has_own_vehicle, discoverable, availability, account_state
  ) values (
    v_uid,
    trim(p_full_name),
    p_city,
    nullif(trim(p_address_line), ''),
    v_sanitized_locality,
    p_experience_band,
    p_vehicle_type,
    coalesce(p_has_own_vehicle, false),
    coalesce(p_discoverable, false),
    coalesce(p_availability, 'immediate'),
    'active'
  )
  on conflict (user_id) do update set
    full_name = excluded.full_name,
    city = excluded.city,
    address_line = excluded.address_line,
    locality = coalesce(excluded.locality, public.sanitize_locality(excluded.address_line, excluded.city)),
    experience_band = excluded.experience_band,
    vehicle_type = excluded.vehicle_type,
    has_own_vehicle = excluded.has_own_vehicle,
    discoverable = excluded.discoverable,
    availability = excluded.availability,
    updated_at = clock_timestamp()
  returning id into v_worker_id;

  return v_worker_id;
end;
$$;

create or replace function public.set_worker_discoverability(p_discoverable boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_worker_id uuid;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform public.require_preproduction_access();

  if coalesce(p_discoverable, false) and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before enabling employer discoverability.' using errcode = '42501';
  end if;

  update public.workers
  set discoverable = coalesce(p_discoverable, false),
      updated_at = clock_timestamp()
  where user_id = v_uid
    and account_state = 'active'
  returning id into v_worker_id;

  if v_worker_id is null then
    raise exception 'Please save your worker profile before changing discoverability.';
  end if;

  insert into public.worker_preferences (worker_id, consent_discovery_at, updated_at)
  values (
    v_worker_id,
    case when coalesce(p_discoverable, false) then clock_timestamp() else null end,
    clock_timestamp()
  )
  on conflict (worker_id) do update set
    consent_discovery_at = case
      when coalesce(p_discoverable, false) and worker_preferences.consent_discovery_at is null then clock_timestamp()
      when not coalesce(p_discoverable, false) then null
      else worker_preferences.consent_discovery_at
    end,
    updated_at = clock_timestamp();

  return coalesce(p_discoverable, false);
end;
$$;

create or replace function public.apply_to_job(p_job_id uuid)
returns table (application_id uuid, was_existing boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_worker_id uuid;
  v_app public.job_applications%rowtype;
  v_today date;
  v_eligible_job uuid;
  v_employer_id uuid;
  v_member_user uuid;
  v_job_title text;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;

  perform public.require_preproduction_access();

  if not public.has_verified_mobile(auth.uid()) then
    raise exception 'Verified Indian mobile number required before applying to delivery jobs.' using errcode = '42501';
  end if;

  select w.id into v_worker_id from public.workers w
  where w.user_id = auth.uid() and w.account_state = 'active' for update;
  if v_worker_id is null then raise exception 'Active worker profile required' using errcode = '42501'; end if;

  select a.* into v_app from public.job_applications a where a.worker_id = v_worker_id and a.job_id = p_job_id;
  if found then return query select v_app.id, true; return; end if;

  select j.id, j.employer_id, j.title into v_eligible_job, v_employer_id, v_job_title
  from public.jobs j join public.employers e on e.id = j.employer_id
  where j.id = p_job_id and j.state = 'published'
    and (j.expires_at is null or j.expires_at > clock_timestamp())
    and e.verification_state = 'verified'
  for share of j, e;

  if v_eligible_job is null then
    raise exception 'Job is not currently eligible for applications (may be paused, closed, or expired)';
  end if;

  v_today := (clock_timestamp() at time zone 'Asia/Kolkata')::date;
  if (select count(*) from public.job_applications a
      where a.worker_id = v_worker_id and (a.created_at at time zone 'Asia/Kolkata')::date = v_today) >= 20 then
    raise exception 'Daily application limit reached for today (IST)';
  end if;

  insert into public.job_applications (job_id, worker_id, status)
  values (p_job_id, v_worker_id, 'applied') returning * into v_app;

  insert into public.application_status_history (application_id, new_status, changed_by)
  values (v_app.id, 'applied', auth.uid());

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), 'application_submitted', 'application', v_app.id::text, jsonb_build_object('job_id', p_job_id, 'worker_id', v_worker_id));

  for v_member_user in
    select m.user_id from public.employer_memberships m where m.employer_id = v_employer_id and m.state = 'active'
  loop
    insert into public.notifications (user_id, kind, payload)
    values (v_member_user, 'new_application', jsonb_build_object('application_id', v_app.id, 'job_id', p_job_id, 'job_title', v_job_title));
  end loop;

  return query select v_app.id, false;
exception when unique_violation then
  select a.* into v_app from public.job_applications a where a.worker_id = v_worker_id and a.job_id = p_job_id;
  if v_app.id is not null then return query select v_app.id, true; else raise; end if;
end;
$$;

create or replace function public.respond_to_candidate_invitation(p_invitation_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_worker_id uuid;
  v_inv public.candidate_invitations%rowtype;
  v_new_status text;
  v_employer_member uuid;
  v_conv_id uuid;
  v_job_title text;
  v_app_id uuid;
  v_old_app_status public.application_state;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;

  perform public.require_preproduction_access();

  if coalesce(p_accept, false) and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before accepting a hiring invitation.' using errcode = '42501';
  end if;

  v_worker_id := public.current_worker_id();
  if v_worker_id is null then raise exception 'Worker profile required' using errcode = '42501'; end if;

  select * into v_inv from public.candidate_invitations where id = p_invitation_id and worker_id = v_worker_id for update;
  if not found then raise exception 'Invitation not found or not addressed to you'; end if;
  if v_inv.status != 'pending' then raise exception 'Invitation is already %', v_inv.status; end if;

  v_new_status := case when p_accept then 'accepted' else 'declined' end;
  update public.candidate_invitations set status = v_new_status, responded_at = now() where id = p_invitation_id;
  select title into v_job_title from public.jobs where id = v_inv.job_id;

  if p_accept then
    if v_inv.application_id is not null then
      select status into v_old_app_status from public.job_applications where id = v_inv.application_id for update;
      if v_old_app_status in ('applied', 'reviewing') then
        update public.job_applications set status = 'shortlisted', updated_at = now() where id = v_inv.application_id;
        insert into public.application_status_history (application_id, old_status, new_status, changed_by)
        values (v_inv.application_id, v_old_app_status, 'shortlisted', v_uid);
      end if;
      v_conv_id := public.ensure_application_conversation(v_inv.application_id);
    elsif v_inv.job_id is not null then
      select id, status into v_app_id, v_old_app_status from public.job_applications where job_id = v_inv.job_id and worker_id = v_inv.worker_id limit 1 for update;
      if v_app_id is null then
        insert into public.job_applications (job_id, worker_id, status) values (v_inv.job_id, v_inv.worker_id, 'shortlisted') returning id into v_app_id;
        insert into public.application_status_history (application_id, old_status, new_status, changed_by) values (v_app_id, 'applied', 'shortlisted', v_uid);
      elsif v_old_app_status in ('applied', 'reviewing') then
        update public.job_applications set status = 'shortlisted', updated_at = now() where id = v_app_id;
        insert into public.application_status_history (application_id, old_status, new_status, changed_by) values (v_app_id, v_old_app_status, 'shortlisted', v_uid);
      end if;
      update public.candidate_invitations set application_id = v_app_id where id = p_invitation_id;
      v_conv_id := public.ensure_application_conversation(v_app_id);
    end if;
  end if;

  for v_employer_member in select user_id from public.employer_memberships where employer_id = v_inv.employer_id and state = 'active'
  loop
    insert into public.notifications (user_id, kind, payload)
    values (v_employer_member, case when p_accept then 'invitation_accepted' else 'invitation_declined' end,
      jsonb_build_object('invitation_id', p_invitation_id, 'application_id', coalesce(v_inv.application_id, v_app_id), 'job_id', v_inv.job_id, 'job_title', coalesce(v_job_title, 'Opening'), 'status', v_new_status));
  end loop;

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'candidate_invitation_responded', 'candidate_invitation', p_invitation_id::text,
    jsonb_build_object('response', v_new_status, 'application_id', coalesce(v_inv.application_id, v_app_id)));
end;
$$;

create or replace function public.respond_to_interview(
  p_interview_id uuid,
  p_action text,
  p_worker_note text default null::text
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

  perform public.require_preproduction_access();

  if p_action in ('accept', 'reschedule') and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before accepting or rescheduling an interview.' using errcode = '42501';
  end if;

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

create or replace function public.register_employer(p_legal_name text, p_employer_type public.employer_type)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_emp_id uuid;
  v_trimmed text;
begin
  if auth.uid() is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  perform public.require_preproduction_access();

  v_trimmed := trim(p_legal_name);
  if char_length(v_trimmed) not between 2 and 200 then
    raise exception 'Organization name must be between 2 and 200 characters';
  end if;

  insert into public.user_accounts (user_id, account_state)
  values (auth.uid(), 'active')
  on conflict (user_id) do update set account_state = 'active';

  -- Branch A: existing active membership (preserved cleanly even for legacy unverified org owners)
  select m.employer_id into v_emp_id
  from public.employer_memberships m
  where m.user_id = auth.uid() and m.state = 'active'
  order by m.created_at asc
  limit 1;

  if v_emp_id is not null then
    return v_emp_id;
  end if;

  -- Branch B: repair existing org ownership cleanly
  select e.id into v_emp_id
  from public.employers e
  where e.created_by = auth.uid()
  order by e.created_at desc
  limit 1;

  if v_emp_id is not null then
    insert into public.employer_memberships (employer_id, user_id, role, state)
    values (v_emp_id, auth.uid(), 'owner', 'active')
    on conflict (employer_id, user_id) do update set role = 'owner', state = 'active';
    return v_emp_id;
  end if;

  -- Branch C: creating a new employer organization requires a verified recruiter Indian mobile
  if not public.is_admin() and not public.has_verified_mobile(auth.uid()) then
    raise exception 'Verified Indian mobile number required before setting up an employer account.' using errcode = '42501';
  end if;

  insert into public.employers (legal_name, employer_type, verification_state, created_by)
  values (v_trimmed, p_employer_type, 'pending', auth.uid())
  returning id into v_emp_id;

  insert into public.employer_memberships (employer_id, user_id, role, state)
  values (v_emp_id, auth.uid(), 'owner', 'active')
  on conflict (employer_id, user_id) do update set role = 'owner', state = 'active';

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (
    auth.uid(),
    'employer_register',
    'employer',
    v_emp_id::text,
    jsonb_build_object('legal_name', v_trimmed, 'type', p_employer_type)
  );

  return v_emp_id;
end;
$$;

create or replace function public.submit_job(p_job_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_membership public.employer_memberships%rowtype;
  v_user public.user_accounts%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required to submit a job draft' using errcode = '42501';
  end if;

  perform public.require_preproduction_access();

  if not public.is_admin() and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before submitting a job for review.' using errcode = '42501';
  end if;

  if p_job_id is null then
    raise exception 'Job ID is required';
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then
    raise exception 'Job draft not found';
  end if;

  if v_job.state = 'pending_review' then
    return;
  end if;

  if v_job.state != 'draft' then
    raise exception 'Only draft listings can be submitted for review. Current status: %', v_job.state;
  end if;

  select * into v_membership
  from public.employer_memberships
  where employer_id = v_job.employer_id and user_id = v_uid and state = 'active'
  limit 1;

  if not found then
    raise exception 'Not authorized: active employer membership required' using errcode = '42501';
  end if;
  if v_membership.role not in ('owner', 'manager') then
    raise exception 'Insufficient permissions: owner or manager role required' using errcode = '42501';
  end if;

  select * into v_user from public.user_accounts where user_id = v_uid;
  if not found then
    insert into public.user_accounts (user_id, account_state) values (v_uid, 'active') returning * into v_user;
  elsif v_user.account_state != 'active' then
    raise exception 'User account is currently %', v_user.account_state using errcode = '42501';
  end if;

  update public.jobs set state = 'pending_review', updated_at = now() where id = p_job_id;
  insert into public.job_status_history (job_id, old_state, new_state, changed_by, reason)
  values (p_job_id, 'draft', 'pending_review', v_uid, 'Submitted for review by employer');
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'job_submit', 'job', p_job_id::text, jsonb_build_object('previous_state', 'draft', 'new_state', 'pending_review', 'employer_id', v_job.employer_id));
end;
$$;

create or replace function public.update_employer_job_state(p_job_id uuid, p_action text)
returns public.job_state
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_job public.jobs%rowtype;
  v_new_state public.job_state;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;

  perform public.require_preproduction_access();

  if p_action = 'resume' and not public.is_admin() and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before resuming a delivery job listing.' using errcode = '42501';
  end if;

  select * into v_job from public.jobs where id = p_job_id for update;
  if not found then raise exception 'Job not found'; end if;
  if not (public.is_active_employer_member(v_job.employer_id) or public.is_admin()) then
    raise exception 'Not authorized to manage this job' using errcode = '42501';
  end if;

  if p_action = 'pause' then
    if v_job.state != 'published' then raise exception 'Only published jobs can be paused'; end if;
    v_new_state := 'paused';
  elsif p_action = 'resume' then
    if v_job.state != 'paused' then raise exception 'Only paused jobs can be resumed'; end if;
    v_new_state := 'published';
  elsif p_action = 'close' then
    if v_job.state not in ('published', 'paused') then raise exception 'Only published or paused jobs can be closed'; end if;
    v_new_state := 'closed';
  else
    raise exception 'Invalid action';
  end if;

  update public.jobs set state = v_new_state, updated_at = now() where id = p_job_id;
  insert into public.job_status_history (job_id, old_state, new_state, changed_by, reason)
  values (p_job_id, v_job.state, v_new_state, v_uid, 'Employer action: ' || p_action);
  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'job_state_changed', 'job', p_job_id::text, jsonb_build_object('old_state', v_job.state, 'new_state', v_new_state, 'action', p_action));
  return v_new_state;
end;
$$;

create or replace function public.create_candidate_invitation(
  p_candidate_handle text,
  p_job_id uuid,
  p_message text default null::text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_worker_id uuid;
  v_employer_id uuid;
  v_job public.jobs%rowtype;
  v_invitation_id uuid;
  v_worker_user_id uuid;
  v_employer_name text;
  v_normalized_handle text;
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;

  perform public.require_preproduction_access();

  if not public.is_admin() and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before inviting candidates.' using errcode = '42501';
  end if;

  v_normalized_handle := lower(trim(coalesce(p_candidate_handle, '')));
  if v_normalized_handle !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid cryptographic candidate handle';
  end if;

  select m.employer_id, e.legal_name into v_employer_id, v_employer_name
  from public.employer_memberships m
  join public.employers e on e.id = m.employer_id
  join public.user_accounts u on u.user_id = m.user_id
  where m.user_id = v_uid and m.state = 'active' and e.verification_state = 'verified' and u.account_state = 'active'
  order by m.created_at asc limit 1;

  if v_employer_id is null then
    raise exception 'Active membership in a verified employer organization is required to invite candidates' using errcode = '42501';
  end if;

  if p_job_id is not null then
    select * into v_job from public.jobs where id = p_job_id and employer_id = v_employer_id;
    if not found then raise exception 'Specified job listing does not belong to your organization'; end if;
  end if;

  select w.id, w.user_id into v_worker_id, v_worker_user_id
  from public.workers w
  join public.user_accounts u on u.user_id = w.user_id
  where encode(extensions.digest(w.id::text, 'sha256'), 'hex') = v_normalized_handle
    and w.discoverable = true and w.account_state = 'active' and u.account_state = 'active'
  limit 1;

  if v_worker_id is null then
    raise exception 'Candidate is not available for invitation or has disabled discoverability';
  end if;

  select id into v_invitation_id from public.candidate_invitations
  where employer_id = v_employer_id and worker_id = v_worker_id and status = 'pending' and (job_id is not distinct from p_job_id);
  if v_invitation_id is not null then
    raise exception 'A pending invitation already exists for this candidate';
  end if;

  insert into public.candidate_invitations (employer_id, worker_id, candidate_handle, job_id, message, status)
  values (v_employer_id, v_worker_id, v_normalized_handle, p_job_id, nullif(left(trim(p_message), 500), ''), 'pending')
  returning id into v_invitation_id;

  insert into public.notifications (user_id, kind, payload)
  values (v_worker_user_id, 'candidate_invited',
    jsonb_build_object('invitation_id', v_invitation_id, 'job_id', p_job_id, 'job_title', coalesce(v_job.title, 'General Logistics Opportunity'), 'company', coalesce(v_employer_name, 'Logistics Partner'), 'message', nullif(left(trim(p_message), 500), '')));

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'candidate_invite_sent', 'candidate_invitation', v_invitation_id::text, jsonb_build_object('employer_id', v_employer_id, 'candidate_handle', v_normalized_handle, 'job_id', p_job_id));

  return v_invitation_id;
end;
$$;

create or replace function public.create_application_invitation(
  p_application_id uuid,
  p_message text default null::text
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
  v_worker public.workers%rowtype;
  v_employer_name text;
  v_employer_verif text;
  v_invitation_id uuid;
  v_is_admin boolean := public.is_admin();
begin
  if v_uid is null then raise exception 'Authentication required' using errcode = '42501'; end if;

  perform public.require_preproduction_access();

  if not v_is_admin and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before inviting candidates.' using errcode = '42501';
  end if;

  select * into v_app from public.job_applications where id = p_application_id for update;
  if not found then raise exception 'Application not found'; end if;
  if v_app.status in ('withdrawn', 'rejected', 'hired', 'joined') then raise exception 'Application is in terminal state'; end if;

  select * into v_job from public.jobs where id = v_app.job_id;
  if not found then raise exception 'Job not found'; end if;
  if not (public.is_active_employer_member(v_job.employer_id) or v_is_admin) then
    raise exception 'Not authorized for this organization' using errcode = '42501';
  end if;

  select legal_name, verification_state into v_employer_name, v_employer_verif from public.employers where id = v_job.employer_id;
  if not v_is_admin and v_employer_verif is distinct from 'verified' then
    raise exception 'Employer organization must be verified before sending invitations' using errcode = '42501';
  end if;

  select * into v_worker from public.workers where id = v_app.worker_id;
  if exists (select 1 from public.candidate_invitations where application_id = p_application_id and status in ('pending', 'accepted')) then
    raise exception 'An active invitation already exists for this application';
  end if;

  insert into public.candidate_invitations (employer_id, worker_id, job_id, application_id, candidate_handle, message, status)
  values (v_job.employer_id, v_app.worker_id, v_job.id, p_application_id, encode(extensions.digest(v_app.worker_id::text, 'sha256'), 'hex'), nullif(left(trim(p_message), 500), ''), 'pending')
  returning id into v_invitation_id;

  insert into public.notifications (user_id, kind, payload)
  values (v_worker.user_id, 'candidate_invited',
    jsonb_build_object('invitation_id', v_invitation_id, 'application_id', p_application_id, 'job_id', v_job.id, 'job_title', v_job.title, 'company', coalesce(v_employer_name, 'Logistics Employer'), 'message', nullif(left(trim(p_message), 500), '')));

  insert into public.audit_log (actor_id, action, entity_type, entity_id, details)
  values (v_uid, 'application_invitation_created', 'candidate_invitation', v_invitation_id::text, jsonb_build_object('application_id', p_application_id, 'employer_id', v_job.employer_id, 'worker_id', v_app.worker_id));

  return v_invitation_id;
end;
$$;

create or replace function public.schedule_interview(
  p_application_id uuid,
  p_scheduled_at timestamp with time zone,
  p_interview_mode text,
  p_location_or_details text,
  p_interviewer_name text default null::text,
  p_employer_note text default null::text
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

  perform public.require_preproduction_access();

  if not public.is_admin() and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before scheduling interviews.' using errcode = '42501';
  end if;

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

create or replace function public.set_application_status_v2(
  p_application_id uuid,
  p_status public.application_state,
  p_reason text default null::text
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

  perform public.require_preproduction_access();

  if p_status <> 'withdrawn' and not public.is_admin() and not public.has_verified_mobile(auth.uid()) then
    raise exception 'Verified Indian mobile number required before managing candidate hiring stages.' using errcode = '42501';
  end if;

  select a.* into v_app from public.job_applications a where a.id = p_application_id for update;
  if not found then raise exception 'Application not found'; end if;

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

create or replace function public.ensure_application_conversation(p_application_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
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
  perform public.require_preproduction_access();

  select id into v_id from public.conversations where application_id = p_application_id;
  if v_id is not null then return v_id; end if;

  if not public.is_admin() and not public.has_verified_mobile(auth.uid()) then
    raise exception 'Verified Indian mobile number required before initiating hiring conversations.' using errcode = '42501';
  end if;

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

create or replace function public.send_message(p_conversation_id uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_msg_id uuid;
  v_app_id uuid;
  v_job_id uuid;
  v_job_title text;
  v_employer_id uuid;
  v_worker_uid uuid;
  v_employer_name text;
  v_member_user uuid;
begin
  if v_uid is null or char_length(trim(p_body)) not between 1 and 4000 then
    raise exception 'Invalid message or unauthenticated' using errcode = '42501';
  end if;

  perform public.require_preproduction_access();

  if not public.is_admin() and not public.has_verified_mobile(v_uid) then
    raise exception 'Verified Indian mobile number required before sending hiring messages.' using errcode = '42501';
  end if;

  if not public.can_access_conversation(p_conversation_id) then
    raise exception 'Conversation access denied' using errcode = '42501';
  end if;

  select c.application_id, a.job_id, j.title, j.employer_id, e.legal_name, w.user_id
  into v_app_id, v_job_id, v_job_title, v_employer_id, v_employer_name, v_worker_uid
  from public.conversations c
  join public.job_applications a on a.id = c.application_id
  join public.jobs j on j.id = a.job_id
  join public.employers e on e.id = j.employer_id
  join public.workers w on w.id = a.worker_id
  where c.id = p_conversation_id;

  insert into public.messages (conversation_id, sender_id, body)
  values (p_conversation_id, v_uid, trim(p_body)) returning id into v_msg_id;

  insert into public.conversation_participants (conversation_id, user_id) values (p_conversation_id, v_uid) on conflict do nothing;

  if v_uid = v_worker_uid then
    for v_member_user in select user_id from public.employer_memberships where employer_id = v_employer_id and state = 'active'
    loop
      insert into public.notifications (user_id, kind, payload)
      values (v_member_user, 'new_message',
        jsonb_build_object('conversation_id', p_conversation_id, 'message_id', v_msg_id, 'sender_role', 'candidate', 'job_title', v_job_title, 'preview', left(trim(p_body), 80)));
    end loop;
  else
    insert into public.notifications (user_id, kind, payload)
    values (v_worker_uid, 'new_message',
      jsonb_build_object('conversation_id', p_conversation_id, 'message_id', v_msg_id, 'sender_role', 'employer', 'company', v_employer_name, 'job_title', v_job_title, 'preview', left(trim(p_body), 80)));
  end if;

  return v_msg_id;
end;
$$;

-- Re-assert strict least-privilege RPC grants
revoke all on function public.save_worker_profile(text, text, text, text, text, boolean, boolean, text) from public, anon, authenticated;
grant execute on function public.save_worker_profile(text, text, text, text, text, boolean, boolean, text) to authenticated;

revoke all on function public.set_worker_discoverability(boolean) from public, anon, authenticated;
grant execute on function public.set_worker_discoverability(boolean) to authenticated;

revoke all on function public.apply_to_job(uuid) from public, anon, authenticated;
grant execute on function public.apply_to_job(uuid) to authenticated;

revoke all on function public.respond_to_candidate_invitation(uuid, boolean) from public, anon, authenticated;
grant execute on function public.respond_to_candidate_invitation(uuid, boolean) to authenticated;

revoke all on function public.respond_to_interview(uuid, text, text) from public, anon, authenticated;
grant execute on function public.respond_to_interview(uuid, text, text) to authenticated;

revoke all on function public.register_employer(text, public.employer_type) from public, anon, authenticated;
grant execute on function public.register_employer(text, public.employer_type) to authenticated;

revoke all on function public.submit_job(uuid) from public, anon, authenticated;
grant execute on function public.submit_job(uuid) to authenticated;

revoke all on function public.update_employer_job_state(uuid, text) from public, anon, authenticated;
grant execute on function public.update_employer_job_state(uuid, text) to authenticated;

revoke all on function public.create_candidate_invitation(text, uuid, text) from public, anon, authenticated;
grant execute on function public.create_candidate_invitation(text, uuid, text) to authenticated;

revoke all on function public.create_application_invitation(uuid, text) from public, anon, authenticated;
grant execute on function public.create_application_invitation(uuid, text) to authenticated;

revoke all on function public.schedule_interview(uuid, timestamptz, text, text, text, text) from public, anon, authenticated;
grant execute on function public.schedule_interview(uuid, timestamptz, text, text, text, text) to authenticated;

revoke all on function public.set_application_status_v2(uuid, public.application_state, text) from public, anon, authenticated;
grant execute on function public.set_application_status_v2(uuid, public.application_state, text) to authenticated;

revoke all on function public.ensure_application_conversation(uuid) from public, anon, authenticated;
grant execute on function public.ensure_application_conversation(uuid) to authenticated;

revoke all on function public.send_message(uuid, text) from public, anon, authenticated;
grant execute on function public.send_message(uuid, text) to authenticated;
