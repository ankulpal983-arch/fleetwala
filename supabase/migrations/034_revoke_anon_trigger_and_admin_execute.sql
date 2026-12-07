-- Migration 034: Revoke PUBLIC/anon EXECUTE on admin_resolve_report and internal trigger functions

revoke all on function public.admin_resolve_report(uuid, public.ticket_state, text) from public, anon, authenticated;
grant execute on function public.admin_resolve_report(uuid, public.ticket_state, text) to authenticated, service_role;

revoke all on function public.enforce_worker_mobile_and_privacy_guard() from public, anon, authenticated;
revoke all on function public.on_auth_user_phone_updated() from public, anon, authenticated;
