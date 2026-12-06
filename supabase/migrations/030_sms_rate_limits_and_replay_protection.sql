-- FleetWala V2: Persistent SMS Rate Limiting, Webhook Replay Protection & Controlled Live Test Quota
-- Strictly server-side controls; never executable by anon or authenticated clients.
-- Apply to isolated local Supabase first; do NOT run on hosted production without owner approval.

begin;

-- ---------------------------------------------------------------------------
-- 1. Persistent Tables (Locked down with RLS + zero client grants)
-- ---------------------------------------------------------------------------
create table if not exists public.sms_webhook_events (
  webhook_id text primary key,
  phone_hash text not null,
  provider text not null,
  mode text not null,
  decision text not null,
  simulated boolean not null default false,
  credit_consumed boolean not null default false,
  provider_message_id text,
  http_status integer,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists idx_sms_webhook_events_expires_at
  on public.sms_webhook_events (expires_at);

create table if not exists public.sms_phone_limits (
  phone_hash text primary key,
  last_sent_at timestamptz,
  hour_window_start timestamptz not null,
  hour_count integer not null default 0,
  day_date date not null,
  day_count integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.sms_daily_budget (
  budget_date date primary key,
  total_count integer not null default 0,
  live_credit_count integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists public.sms_live_test_quota (
  quota_key text primary key,
  total_dispatched integer not null default 0,
  max_allowed integer not null default 3,
  updated_at timestamptz not null default now()
);

alter table public.sms_webhook_events enable row level security;
alter table public.sms_phone_limits enable row level security;
alter table public.sms_daily_budget enable row level security;
alter table public.sms_live_test_quota enable row level security;

revoke all on
  public.sms_webhook_events,
  public.sms_phone_limits,
  public.sms_daily_budget,
  public.sms_live_test_quota
from public, anon, authenticated;

grant select, insert, update, delete on
  public.sms_webhook_events,
  public.sms_phone_limits,
  public.sms_daily_budget,
  public.sms_live_test_quota
to postgres, service_role;

-- ---------------------------------------------------------------------------
-- 2. Atomic SMS Reservation RPC (Replay + Cooldown + Hourly/Daily + Budget + Live Cap)
-- ---------------------------------------------------------------------------
create or replace function public.reserve_sms_otp_slot(
  p_webhook_id text,
  p_phone_hash text,
  p_provider text,
  p_mode text,
  p_simulated boolean,
  p_cooldown_seconds integer default 30,
  p_max_per_phone_hour integer default 5,
  p_max_per_phone_day integer default 10,
  p_max_daily_global integer default 20,
  p_is_live_test_mode boolean default false,
  p_live_test_max_total integer default 3,
  p_now timestamptz default now()
)
returns table (
  allowed boolean,
  decision text,
  http_status integer,
  retry_after_sec integer,
  reason text,
  daily_count integer,
  live_test_total integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (p_now at time zone 'UTC')::date;
  v_claimed_id text;
  v_last_sent timestamptz;
  v_hour_start timestamptz;
  v_hour_count integer;
  v_day_date date;
  v_day_count integer;
  v_global_count integer;
  v_live_total integer := 0;
  v_retry integer := 0;
begin
  -- Serialize cross-instance quota & replay reservation safely inside transaction
  perform pg_advisory_xact_lock(918273645);

  -- Clean up expired replay markers older than 24h to keep table compact
  delete from public.sms_webhook_events
  where expires_at < p_now - interval '24 hours';

  -- 1. Atomic webhook replay / idempotency guard
  insert into public.sms_webhook_events (
    webhook_id, phone_hash, provider, mode, decision, simulated, created_at, expires_at
  )
  values (
    p_webhook_id, p_phone_hash, p_provider, p_mode, 'reserved', p_simulated, p_now, p_now + interval '15 minutes'
  )
  on conflict (webhook_id) do nothing
  returning webhook_id into v_claimed_id;

  if v_claimed_id is null then
    return query select false, 'duplicate_webhook'::text, 409, 0, 'Duplicate webhook request rejected'::text, 0, 0;
    return;
  end if;

  -- 2. Lock per-phone limit row
  insert into public.sms_phone_limits (
    phone_hash, last_sent_at, hour_window_start, hour_count, day_date, day_count, updated_at
  )
  values (
    p_phone_hash, null, p_now, 0, v_today, 0, p_now
  )
  on conflict (phone_hash) do nothing;

  select l.last_sent_at, l.hour_window_start, l.hour_count, l.day_date, l.day_count
    into v_last_sent, v_hour_start, v_hour_count, v_day_date, v_day_count
  from public.sms_phone_limits l
  where l.phone_hash = p_phone_hash
  for update;

  -- Cooldown check (30s)
  if v_last_sent is not null and extract(epoch from (p_now - v_last_sent)) < p_cooldown_seconds then
    v_retry := greatest(1, ceil(p_cooldown_seconds - extract(epoch from (p_now - v_last_sent)))::integer);
    update public.sms_webhook_events
      set decision = 'rate_limited_cooldown', http_status = 429
      where webhook_id = p_webhook_id;
    return query select false, 'rate_limited_cooldown'::text, 429, v_retry,
      'Please wait before requesting another verification code'::text, 0, 0;
    return;
  end if;

  -- Reset hourly / daily windows when elapsed
  if (p_now - v_hour_start) >= interval '1 hour' then
    v_hour_start := p_now;
    v_hour_count := 0;
  end if;
  if v_day_date <> v_today then
    v_day_date := v_today;
    v_day_count := 0;
  end if;

  -- Per-phone hourly limit (5/hr)
  if v_hour_count >= p_max_per_phone_hour then
    v_retry := greatest(60, ceil(3600 - extract(epoch from (p_now - v_hour_start)))::integer);
    update public.sms_webhook_events
      set decision = 'rate_limited_hourly', http_status = 429
      where webhook_id = p_webhook_id;
    return query select false, 'rate_limited_hourly'::text, 429, v_retry,
      'Hourly OTP limit reached for this number'::text, 0, 0;
    return;
  end if;

  -- Per-phone daily limit (10/day)
  if v_day_count >= p_max_per_phone_day then
    update public.sms_webhook_events
      set decision = 'rate_limited_daily_phone', http_status = 429
      where webhook_id = p_webhook_id;
    return query select false, 'rate_limited_daily_phone'::text, 429, 3600,
      'Daily OTP limit reached for this number'::text, 0, 0;
    return;
  end if;

  -- 3. Global daily SMS budget lock (20/day initially)
  insert into public.sms_daily_budget (budget_date, total_count, live_credit_count, updated_at)
  values (v_today, 0, 0, p_now)
  on conflict (budget_date) do nothing;

  select b.total_count
    into v_global_count
  from public.sms_daily_budget b
  where b.budget_date = v_today
  for update;

  if v_global_count >= p_max_daily_global then
    update public.sms_webhook_events
      set decision = 'budget_exhausted_daily', http_status = 429
      where webhook_id = p_webhook_id;
    return query select false, 'budget_exhausted_daily'::text, 429, 3600,
      'Daily SMS budget protection limit reached'::text, v_global_count, 0;
    return;
  end if;

  -- 4. Controlled live-test total cap (3 total across lifetime of test flag)
  if p_is_live_test_mode then
    insert into public.sms_live_test_quota (quota_key, total_dispatched, max_allowed, updated_at)
    values ('global_controlled_live_test', 0, p_live_test_max_total, p_now)
    on conflict (quota_key) do nothing;

    select q.total_dispatched
      into v_live_total
    from public.sms_live_test_quota q
    where q.quota_key = 'global_controlled_live_test'
    for update;

    if v_live_total >= p_live_test_max_total then
      update public.sms_webhook_events
        set decision = 'live_test_quota_exhausted', http_status = 429
        where webhook_id = p_webhook_id;
      return query select false, 'live_test_quota_exhausted'::text, 429, 3600,
        'Controlled live SMS test limit reached'::text, v_global_count, v_live_total;
      return;
    end if;

    v_live_total := v_live_total + 1;
    update public.sms_live_test_quota
      set total_dispatched = v_live_total,
          max_allowed = p_live_test_max_total,
          updated_at = p_now
      where quota_key = 'global_controlled_live_test';
  end if;

  -- 5. Atomically reserve slot counters before upstream HTTP call
  update public.sms_phone_limits
    set last_sent_at = p_now,
        hour_window_start = v_hour_start,
        hour_count = v_hour_count + 1,
        day_date = v_day_date,
        day_count = v_day_count + 1,
        updated_at = p_now
    where phone_hash = p_phone_hash;

  v_global_count := v_global_count + 1;
  update public.sms_daily_budget
    set total_count = v_global_count,
        live_credit_count = live_credit_count + case when not p_simulated then 1 else 0 end,
        updated_at = p_now
    where budget_date = v_today;

  return query select true, 'reserved'::text, 200, 0, null::text, v_global_count, v_live_total;
end;
$$;

create or replace function public.finalize_sms_otp_event(
  p_webhook_id text,
  p_decision text,
  p_credit_consumed boolean,
  p_provider_message_id text default null,
  p_http_status integer default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.sms_webhook_events
    set decision = p_decision,
        credit_consumed = p_credit_consumed,
        provider_message_id = coalesce(p_provider_message_id, provider_message_id),
        http_status = coalesce(p_http_status, http_status)
    where webhook_id = p_webhook_id;
end;
$$;

revoke all on function public.reserve_sms_otp_slot(
  text, text, text, text, boolean, integer, integer, integer, integer, boolean, integer, timestamptz
) from public, anon, authenticated;

revoke all on function public.finalize_sms_otp_event(
  text, text, boolean, text, integer
) from public, anon, authenticated;

grant execute on function public.reserve_sms_otp_slot(
  text, text, text, text, boolean, integer, integer, integer, integer, boolean, integer, timestamptz
) to postgres, service_role;

grant execute on function public.finalize_sms_otp_event(
  text, text, boolean, text, integer
) to postgres, service_role;

commit;
