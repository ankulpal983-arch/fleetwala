-- FleetWala 2.0 Phase 1 Incremental Migration:
-- Strict Delivery-Only Job Eligibility Enforcement (Trigger + RPCs)
-- Preserves all historical/closed records; blocks NEW or newly submitted/published
-- standalone non-delivery listings (warehouse packers/sorters/loaders, inventory, office, sales, telecalling).

begin;

create or replace function public.is_delivery_only_listing(
  p_delivery_category text,
  p_category text,
  p_title text,
  p_description text default ''
) returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_combined text := lower(coalesce(p_title, '') || ' ' || coalesce(p_description, ''));
begin
  if p_delivery_category is null or p_delivery_category not in (
    'food_delivery','grocery_delivery','quick_commerce','ecommerce_delivery',
    'courier_delivery','parcel_delivery','medicine_delivery','document_delivery',
    'b2b_delivery','pickup_and_delivery','bicycle_delivery','ev_delivery',
    'lcv_driver','last_mile_associate'
  ) then
    return false;
  end if;

  if lower(trim(coalesce(p_category, ''))) in (
    'warehouse','telecaller','bpo','sales','accountant','software engineer',
    'hr','marketing','teacher','cook','beautician','office'
  ) then
    return false;
  end if;

  if v_combined ~* '\m(telecaller|bpo|customer support executive|accountant|software engineer|beautician|field sales|sales executive|insurance agent|receptionist|data entry|marketing manager|school teacher|office staff|office assistant|office boy|inventory staff|inventory clerk|inventory helper|warehouse packer|warehouse sorter|warehouse loader|warehouse helper|warehouse associate|hub sorter|dark[- ]?store packer|cold[- ]?room picker|forklift|pallet stacker|tally clerk|crate loader|vegetable loader|packer|sorter|loader)\M' then
    return false;
  end if;

  return true;
end;
$$;

create or replace function public.validate_v2_job_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_combined text := lower(coalesce(new.title, '') || ' ' || coalesce(new.description, '') || ' ' || coalesce(new.deductions_note, ''));
begin
  if tg_op = 'INSERT'
    or new.state in ('pending_review', 'published')
    or new.category is distinct from old.category
    or new.delivery_category is distinct from old.delivery_category
    or new.title is distinct from old.title
  then
    if not public.is_delivery_only_listing(new.delivery_category, new.category, new.title, new.description) then
      raise exception 'FleetWala allows genuine delivery, pickup, and transport driver roles only (non-delivery warehouse packer/sorter/loader, office, sales, and telecalling jobs cannot be published).'
        using errcode = '22023';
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

revoke all on function public.is_delivery_only_listing(text, text, text, text) from public;
grant execute on function public.is_delivery_only_listing(text, text, text, text) to anon, authenticated, service_role;

commit;
