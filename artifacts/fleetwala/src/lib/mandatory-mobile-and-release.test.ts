import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { formatAuthError } from './supabase';
import { formatLiveError, isVerifiedMobileRequiredError } from './repo';

const url = process.env.VITE_SUPABASE_URL || 'https://jigbzsaaowtyaqhreplg.supabase.co';
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_DMZUfsE7ZVRronZL7fDyew_F3TdP2RB';

const anonClient = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function readSrc(relPath: string): string {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

describe('Mandatory Verified Mobile & Pre-Production Release Hardening', () => {
  it('1. Migration 031 enforces authoritative auth.users phone verification and preproduction allowlist controls', () => {
    const mig031 = readSrc('../../supabase/migrations/031_mandatory_verified_mobile_and_release_hardening.sql');
    assert.ok(mig031.includes('create or replace function public.has_verified_mobile'));
    assert.ok(mig031.includes('u.phone_confirmed_at is not null'));
    assert.ok(mig031.includes('create or replace function public.get_my_verification_status'));
    assert.ok(mig031.includes('enforce_worker_mobile_and_privacy_guard'));
    assert.ok(mig031.includes('fleetwala_auth_user_phone_sync'));
    assert.ok(mig031.includes('create table if not exists public.preproduction_access_settings'));
    assert.ok(mig031.includes('create table if not exists public.preproduction_allowlist'));
    assert.ok(mig031.includes('as restrictive'));

    for (const fnName of [
      'save_worker_profile',
      'set_worker_discoverability',
      'apply_to_job',
      'respond_to_candidate_invitation',
      'respond_to_interview',
      'register_employer',
      'submit_job',
      'update_employer_job_state',
      'create_candidate_invitation',
      'create_application_invitation',
      'schedule_interview',
      'set_application_status_v2',
      'ensure_application_conversation',
      'send_message',
    ]) {
      assert.ok(mig031.includes(`create or replace function public.${fnName}`), `Expected Migration 031 to harden ${fnName}`);
    }
  });

  it('2. Frontend routes and guards gate hiring actions cleanly via /verify-mobile', () => {
    const appSrc = readSrc('src/App.tsx');
    assert.ok(appSrc.includes("'/verify-mobile'"), 'App router must register /verify-mobile');
    assert.ok(appSrc.includes('releaseMisconfigured'), 'Production build must fail closed when live config is incomplete');

    const verifyPage = readSrc('src/pages/auth/verify-mobile.tsx');
    assert.ok(verifyPage.includes("t('verifyMobileHeading')"));
    assert.ok(verifyPage.includes('mode="link"'));
    assert.ok(verifyPage.includes('button-conflict-switch-login'));

    const workerJobs = readSrc('src/pages/worker-jobs.tsx');
    assert.ok(workerJobs.includes('/verify-mobile?next='));

    const workerMore = readSrc('src/pages/worker-more.tsx');
    assert.ok(workerMore.includes('/verify-mobile?next=%2Fapplications'));
    assert.ok(workerMore.includes('/verify-mobile?next=%2Fmessages'));
    assert.ok(workerMore.includes('/verify-mobile?next=%2Fprofile'));
    assert.ok(workerMore.includes('/verify-mobile?next=%2Fsettings'));

    const employer = readSrc('src/pages/employer.tsx');
    assert.ok(employer.includes('RecruiterMobileRequiredBanner'));
    assert.equal(employer.includes('PILOT_EMPLOYER_ID'), false, 'Live employer portal must never reference hardcoded pilot employer IDs');

    const repoSrc = readSrc('src/lib/repo.ts');
    assert.equal(repoSrc.includes('phone_e164: profile.phone || null'), false, 'Client must never write unverified phone_e164 to workers table');
    assert.ok(repoSrc.includes("get_my_verification_status"));
  });

  it('3. Phone conflict and verified-mobile error formatters handle edge cases safely', () => {
    const conflict = formatAuthError({ code: 'phone_exists', message: 'Phone number already registered' });
    assert.ok(conflict.includes('already linked'));
    assert.ok(conflict.includes('never merged automatically'));

    const rpcMobileErr = formatLiveError({ message: 'Verified Indian mobile number required before applying to delivery jobs.' });
    assert.ok(rpcMobileErr.includes('10-digit Indian mobile number'));
    assert.equal(isVerifiedMobileRequiredError('Verified Indian mobile number required before enabling employer discoverability.'), true);
    assert.equal(isVerifiedMobileRequiredError('Random error'), false);
  });

  it('4. Delivery-only copy & bilingual verify-mobile translations are clean with no leftover non-delivery strings', () => {
    const fixturesSrc = readSrc('src/lib/fixtures.ts');
    assert.equal(/cold-room picker|Hub sorter|Night hub supervisor/i.test(fixturesSrc), false, 'Sample fixtures must remain 100% delivery-only');

    const i18nSrc = readSrc('src/lib/i18n.tsx');
    assert.ok(i18nSrc.includes("verifyMobileHeading: 'Verify your mobile number'"));
    assert.ok(i18nSrc.includes("verifyMobileHeading: 'अपना मोबाइल नंबर वेरिफाई करें'"));
  });

  it('5. Vercel SPA rewrite matches /verify-mobile cleanly', () => {
    const rootVercel = JSON.parse(readSrc('../../vercel.json'));
    const spaRewrite = rootVercel.rewrites[0];
    const re = new RegExp(`^${spaRewrite.source}$`);
    assert.equal(re.test('/verify-mobile'), true, '/verify-mobile must resolve cleanly via SPA rewrite');
  });

  it('6. RLS Negative: Anon cannot access preproduction allowlist or admin mode controls', async () => {
    const { error: allowErr } = await anonClient.from('preproduction_allowlist').select('*').limit(1);
    assert.notEqual(allowErr, null, 'Anon must be blocked from reading preproduction_allowlist');

    const { error: settingsErr } = await anonClient.from('preproduction_access_settings').select('*').limit(1);
    assert.notEqual(settingsErr, null, 'Anon must be blocked from reading preproduction_access_settings');

    const { error: modeErr } = await anonClient.rpc('admin_set_preproduction_mode', { p_restricted: true, p_note: 'test' });
    assert.notEqual(modeErr, null, 'Anon cannot toggle preproduction mode');
  });

  it('7. Migration 032 closes read/RPC/SMS preproduction bypasses and UI renders PreproductionRestricted gate', () => {
    const mig032 = readSrc('../../supabase/migrations/032_preproduction_complete_isolation_and_sms_allowlist.sql');
    assert.ok(mig032.includes('create or replace function public.is_sms_phone_allowlisted'));
    assert.ok(mig032.includes('as restrictive for all to anon, authenticated using (public.is_preproduction_authorized())'));

    for (const fnName of [
      'get_public_published_jobs',
      'get_public_published_jobs_v2',
      'discover_workers',
      'discover_candidates',
      'get_current_employer_org',
      'get_employer_applicants',
      'get_worker_applications',
      'get_user_conversations',
      'get_worker_candidate_invitations',
      'get_employer_candidate_invitations',
      'manage_employer_team_member',
      'mark_notification_read',
      'mark_all_notifications_read',
      'report_entity',
      'update_interview_outcome',
      'set_application_status',
    ]) {
      assert.ok(mig032.includes(`create or replace function public.${fnName}`), `Expected Migration 032 to harden ${fnName}`);
    }

    const appSrc = readSrc('src/App.tsx');
    assert.ok(appSrc.includes('PreproductionRestricted'));
    assert.ok(appSrc.includes('roleStatus.preproductionAuthorized'));

    const hookSrc = readSrc('../api-server/src/routes/sms-hook.ts');
    assert.ok(hookSrc.includes('checkPreproductionSmsAllowlist'));
    assert.ok(hookSrc.includes('PREPRODUCTION_SMS_ALLOWLIST_ONLY'));
    assert.ok(hookSrc.includes('PREPRODUCTION_SMS_MAX_TOTAL'));
    assert.ok(
      hookSrc.indexOf('checkPreproductionSmsAllowlist') < hookSrc.indexOf('securityStore.reserveSlot'),
      'SMS allowlist check must run strictly before reserveSlot()',
    );

    const mig033 = readSrc('../../supabase/migrations/033_sms_cumulative_preproduction_cap.sql');
    assert.ok(mig033.includes('global_preproduction_live_total'));
    assert.ok(mig033.includes('p_preprod_max_total integer default null'));

    const supabaseSrc = readSrc('src/lib/supabase.ts');
    assert.ok(supabaseSrc.includes('VITE_API_BASE_URL'));
    assert.ok(supabaseSrc.includes('VITE_API_URL'));
  });
});
