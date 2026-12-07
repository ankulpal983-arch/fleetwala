import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { INDIAN_MOBILE, normalizeIndianPhone, sanitizeNextPath } from './rules';
import { formatAuthError } from './supabase';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');

test('sanitizeNextPath blocks open redirects and accepts safe relative paths', () => {
  assert.equal(sanitizeNextPath('/jobs'), '/jobs');
  assert.equal(sanitizeNextPath('/jobs?city=Bengaluru&vehicle=Two-wheeler'), '/jobs?city=Bengaluru&vehicle=Two-wheeler');
  assert.equal(sanitizeNextPath('  /employer/applicants  '), '/employer/applicants');

  assert.equal(sanitizeNextPath(null), null);
  assert.equal(sanitizeNextPath(undefined), null);
  assert.equal(sanitizeNextPath(''), null);
  assert.equal(sanitizeNextPath('https://evil.com/phish'), null);
  assert.equal(sanitizeNextPath('//evil.com'), null);
  assert.equal(sanitizeNextPath('/\\evil.com'), null);
  assert.equal(sanitizeNextPath('/redirect://evil.com'), null);
  assert.equal(sanitizeNextPath('/jobs\r\nSet-Cookie: a=b'), null);
});

test('INDIAN_MOBILE and normalizeIndianPhone enforce +91 6-9 start 10-digit numbers', () => {
  assert.equal(INDIAN_MOBILE.test('9876543210'), true);
  assert.equal(INDIAN_MOBILE.test('6000000001'), true);
  assert.equal(INDIAN_MOBILE.test('5876543210'), false);
  assert.equal(INDIAN_MOBILE.test('987654321'), false);

  assert.equal(normalizeIndianPhone('9876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('+91 98765-43210'), '+919876543210');
  assert.equal(normalizeIndianPhone('919876543210'), '+919876543210');
  assert.equal(normalizeIndianPhone('1234567890'), null);
});

test('formatAuthError maps SMS OTP error codes into clear user-facing guidance in EN and HI without leaking raw hook codes', () => {
  assert.match(formatAuthError({ code: 'over_sms_send_rate_limit', message: 'rate limit' }), /30 seconds/i);
  assert.match(formatAuthError({ code: 'over_sms_send_rate_limit', message: 'rate limit' }, 'hi'), /30 सेकंड/);
  assert.match(formatAuthError({ code: 'sms_send_failed', message: 'provider error' }), /temporarily unavailable/i);
  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 502' }), /temporarily unavailable/i);
  assert.equal(formatAuthError({ message: 'Unexpected status code returned from hook: 502' }).includes('hook:'), false);
  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 502' }, 'hi'), /अस्थायी रूप से उपलब्ध नहीं/);

  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 403' }), /not approved for pre-production/i);
  assert.equal(formatAuthError({ message: 'Unexpected status code returned from hook: 403' }).includes('hook:'), false);
  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 403' }, 'hi'), /प्री-प्रोडक्शन टेस्टिंग/);

  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 429' }), /OTP request limit reached/i);
  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 429' }, 'hi'), /OTP अनुरोध सीमा/);

  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 400' }), /10-digit Indian mobile/i);
  assert.match(formatAuthError({ message: 'Unexpected status code returned from hook: 400' }, 'hi'), /10 अंकों का भारतीय मोबाइल/);

  assert.match(formatAuthError({ message: 'Failed to fetch' }), /Network error/i);
  assert.match(formatAuthError({ message: 'Failed to fetch' }, 'hi'), /नेटवर्क त्रुटि/);

  assert.match(formatAuthError({ code: 'otp_expired', message: 'Token has expired or is invalid' }), /expired/i);
  assert.match(formatAuthError({ message: 'Invalid OTP provided' }), /Invalid 6-digit OTP/i);
  assert.match(formatAuthError({ code: 'phone_exists', message: 'already exists' }), /already linked/i);
});

test('Employer header removes duplicate Post a Job button beside logo', () => {
  const shellSource = fs.readFileSync(path.join(SRC_ROOT, 'components', 'shell.tsx'), 'utf8');
  assert.equal(shellSource.includes('button-header-post-job'), false);
  assert.equal(shellSource.includes('badge-employer-context'), true);
  assert.equal(shellSource.includes('identity.displayName'), true);
  assert.equal(shellSource.includes('user?.email'), false);
  assert.equal(shellSource.includes('user?.phone'), false);
});

test('Auth and legal pages contain strictly delivery-only role copy and zero MSG91 UI references', () => {
  const signupSource = fs.readFileSync(path.join(SRC_ROOT, 'pages', 'auth', 'signup.tsx'), 'utf8');
  const loginSource = fs.readFileSync(path.join(SRC_ROOT, 'pages', 'auth', 'login.tsx'), 'utf8');
  const publicSource = fs.readFileSync(path.join(SRC_ROOT, 'pages', 'public.tsx'), 'utf8');
  const legalSource = fs.readFileSync(path.join(SRC_ROOT, 'pages', 'legal.tsx'), 'utf8');

  assert.equal(/Picker,\s*Packer/i.test(signupSource), false);
  assert.equal(/warehouse associates|warehouse staff|hub personnel/i.test(legalSource), false);
  assert.equal(/MSG91/i.test(loginSource), false);
  assert.equal(/MSG91/i.test(signupSource), false);
  assert.equal(/MSG91/i.test(publicSource), false);
});

test('i18n dictionary includes EN and HI keys for mobile OTP authentication', () => {
  const i18nSource = fs.readFileSync(path.join(SRC_ROOT, 'lib', 'i18n.tsx'), 'utf8');
  for (const key of [
    'continueWithMobile',
    'getOtp',
    'verifyAndContinue',
    'resendOtpIn',
    'resendOtpNow',
    'linkMobileTitle',
    'mobileVerifiedBadge',
  ]) {
    const matches = i18nSource.match(new RegExp(`\\b${key}:`, 'g')) ?? [];
    assert.equal(matches.length >= 2, true, `Expected EN and HI entries for ${key}`);
  }
});
