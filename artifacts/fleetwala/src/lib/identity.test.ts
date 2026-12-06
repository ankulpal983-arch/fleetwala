import test from 'node:test';
import assert from 'node:assert/strict';
import type { User } from '@supabase/supabase-js';
import type { UserRoleStatus } from './repo';
import { getAvatarInitials, resolveAccountIdentity, sanitizeDisplayName } from './identity';

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: '11111111-1111-1111-1111-111111111111',
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: '2026-12-01T00:00:00Z',
    email: 'worker@fleetwala.test',
    phone: '+919999000001',
    ...overrides,
  } as User;
}

const workerRoleStatus: UserRoleStatus = {
  role: 'worker',
  onboarded: true,
  isAdmin: false,
  isEmployer: false,
  isWorker: true,
  workerProfile: {
    full_name: 'Ramesh Kumar',
    first_name: 'Ramesh',
    city: 'Bengaluru',
    area: 'HSR Layout',
    experience: '1-3 years',
    vehicle: 'Two-wheeler',
    own_vehicle: true,
    available: true,
    discoverable: false,
  },
};

test('sanitizeDisplayName rejects emails, phone numbers, UUIDs, and generic placeholders', () => {
  assert.equal(sanitizeDisplayName('Ramesh Kumar'), 'Ramesh Kumar');
  assert.equal(sanitizeDisplayName('  राजेश शर्मा  '), 'राजेश शर्मा');
  assert.equal(sanitizeDisplayName('worker@fleetwala.test'), null);
  assert.equal(sanitizeDisplayName('+919999000001'), null);
  assert.equal(sanitizeDisplayName('9999000001'), null);
  assert.equal(sanitizeDisplayName('11111111-1111-1111-1111-111111111111'), null);
  assert.equal(sanitizeDisplayName('Account'), null);
  assert.equal(sanitizeDisplayName(''), null);
});

test('resolveAccountIdentity follows profile > metadata > Complete your profile priority and never leaks email/phone', () => {
  const fromProfile = resolveAccountIdentity({
    user: makeUser({ user_metadata: { full_name: 'Metadata Name' } }),
    roleStatus: workerRoleStatus,
  });
  assert.equal(fromProfile.displayName, 'Ramesh Kumar');
  assert.equal(fromProfile.isFallback, false);
  assert.equal(fromProfile.initials, 'RK');
  assert.equal(fromProfile.roleSubtitle, 'Delivery Partner');

  const fromGoogleOAuth = resolveAccountIdentity({
    user: makeUser({
      user_metadata: {
        full_name: 'Priya Nair',
        avatar_url: 'https://lh3.googleusercontent.com/a/example',
      },
    }),
    roleStatus: { role: 'worker', onboarded: false, isAdmin: false, isEmployer: false, isWorker: true },
  });
  assert.equal(fromGoogleOAuth.displayName, 'Priya Nair');
  assert.equal(fromGoogleOAuth.initials, 'PN');
  assert.equal(fromGoogleOAuth.avatarUrl, 'https://lh3.googleusercontent.com/a/example');

  const incompleteMobileUser = resolveAccountIdentity({
    user: makeUser({ email: undefined, phone: '+919999000001', user_metadata: {} }),
    roleStatus: { role: 'worker', onboarded: false, isAdmin: false, isEmployer: false, isWorker: true },
    lang: 'en',
  });
  assert.equal(incompleteMobileUser.displayName, 'Complete your profile');
  assert.equal(incompleteMobileUser.isFallback, true);
  assert.equal(incompleteMobileUser.initials, 'D');
  assert.equal(incompleteMobileUser.displayName.includes('9999000001'), false);

  const incompleteHindi = resolveAccountIdentity({
    user: makeUser({ user_metadata: {} }),
    roleStatus: { role: 'worker', onboarded: false, isAdmin: false, isEmployer: false, isWorker: true },
    lang: 'hi',
  });
  assert.equal(incompleteHindi.displayName, 'प्रोफ़ाइल पूरा करें');
  assert.equal(incompleteHindi.roleSubtitle, 'डिलीवरी पार्टनर');
});

test('resolveAccountIdentity returns personal name, role subtitle, and org name for Employer and Admin', () => {
  const employer = resolveAccountIdentity({
    user: makeUser({ user_metadata: { full_name: 'Anand Sharma' } }),
    roleStatus: {
      role: 'employer',
      onboarded: true,
      isAdmin: false,
      isEmployer: true,
      isWorker: false,
      employerOrg: {
        id: 'org-1',
        legal_name: 'SwiftFleet Logistics Pvt Ltd',
        employer_type: 'company',
        verification_state: 'verified',
      },
    },
  });
  assert.equal(employer.displayName, 'Anand Sharma');
  assert.equal(employer.roleSubtitle, 'Employer');
  assert.equal(employer.organizationName, 'SwiftFleet Logistics Pvt Ltd');
  assert.equal(employer.initials, 'AS');

  const admin = resolveAccountIdentity({
    user: makeUser({ user_metadata: { full_name: 'Vikram Singh' } }),
    roleStatus: { role: 'admin', onboarded: true, isAdmin: true, isEmployer: false, isWorker: false },
  });
  assert.equal(admin.displayName, 'Vikram Singh');
  assert.equal(admin.roleSubtitle, 'Administrator');
  assert.equal(admin.organizationName, null);
  assert.equal(admin.initials, 'VS');
});

test('getAvatarInitials handles Hindi Devanagari names and long names cleanly', () => {
  assert.equal(getAvatarInitials('राजेश शर्मा'), 'राश');
  assert.equal(getAvatarInitials('अंकुल'), 'अं');
  assert.equal(getAvatarInitials('Mohammed Abdul Kareem Siddiqui'), 'MS');
});
