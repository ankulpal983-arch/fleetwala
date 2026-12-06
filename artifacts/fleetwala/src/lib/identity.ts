import type { User } from '@supabase/supabase-js';
import type { UserRoleStatus } from './repo';

export type AccountRole = 'worker' | 'employer' | 'admin';

export interface AccountIdentity {
  displayName: string;
  firstName: string;
  isFallback: boolean;
  initials: string;
  roleSubtitle: string;
  organizationName: string | null;
  avatarUrl: string | null;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_LIKE_REGEX = /^\+?[\d\s\-()]{7,}$/;
const GENERIC_PLACEHOLDERS = new Set([
  'account',
  'signed-in user',
  'unknown',
  'user',
  'n/a',
  'null',
  'undefined',
]);

/**
 * Validates that a candidate display name is a real human/display name and
 * never an email address, phone number, UUID, or generic placeholder.
 */
export function sanitizeDisplayName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.replace(/\s+/g, ' ').trim();
  if (!normalized) return null;
  if (normalized.includes('@')) return null;
  if (PHONE_LIKE_REGEX.test(normalized)) return null;
  if (UUID_REGEX.test(normalized)) return null;
  if (GENERIC_PLACEHOLDERS.has(normalized.toLowerCase())) return null;
  return normalized;
}

function firstGrapheme(word: string): string {
  const trimmed = word.trim();
  if (!trimmed) return '';
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const iter = seg.segment(trimmed)[Symbol.iterator]();
    const first = iter.next();
    if (!first.done && first.value?.segment) {
      return first.value.segment.toLocaleUpperCase();
    }
  }
  const chars = Array.from(trimmed);
  return (chars[0] || '').toLocaleUpperCase();
}

/**
 * Generates clean 1–2 grapheme avatar initials from an actual name (supporting
 * both Latin and Devanagari/Hindi scripts without splitting combining marks).
 */
export function getAvatarInitials(
  name: string,
  options?: { isFallback?: boolean; role?: AccountRole },
): string {
  if (options?.isFallback) {
    if (options.role === 'admin') return 'A';
    if (options.role === 'employer') return 'E';
    return 'D';
  }
  const clean = sanitizeDisplayName(name);
  if (!clean) {
    if (options?.role === 'admin') return 'A';
    if (options?.role === 'employer') return 'E';
    return 'D';
  }
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${firstGrapheme(parts[0])}${firstGrapheme(parts[parts.length - 1])}`;
  }
  return firstGrapheme(parts[0]) || 'D';
}

function extractVerifiedMetadataName(user: User | null | undefined): string | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const candidates: unknown[] = [
    meta.full_name,
    meta.name,
    meta.display_name,
    meta.preferred_name,
    [meta.given_name, meta.family_name].filter((v) => typeof v === 'string' && v.trim()).join(' '),
  ];

  if (Array.isArray(user.identities)) {
    for (const identity of user.identities) {
      const data = (identity?.identity_data ?? {}) as Record<string, unknown>;
      candidates.push(
        data.full_name,
        data.name,
        [data.given_name, data.family_name].filter((v) => typeof v === 'string' && v.trim()).join(' '),
      );
    }
  }

  for (const candidate of candidates) {
    const clean = sanitizeDisplayName(candidate);
    if (clean) return clean;
  }
  return null;
}

function extractAvatarUrl(user: User | null | undefined): string | null {
  if (!user) return null;
  const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
  const raw = typeof meta.avatar_url === 'string'
    ? meta.avatar_url
    : typeof meta.picture === 'string'
      ? meta.picture
      : null;
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

export function getRoleSubtitle(role: AccountRole, lang: 'en' | 'hi' = 'en'): string {
  if (role === 'admin') return lang === 'hi' ? 'एडमिनिस्ट्रेटर' : 'Administrator';
  if (role === 'employer') return lang === 'hi' ? 'एम्प्लॉयर' : 'Employer';
  return lang === 'hi' ? 'डिलीवरी पार्टनर' : 'Delivery Partner';
}

/**
 * Resolves the authenticated user's display name, role subtitle, organization,
 * and avatar initials with strict priority:
 * 1. Authorized user profile full name
 * 2. Verified auth metadata name
 * 3. Role-appropriate fallback ("Complete your profile") — never email/phone/ID
 */
export function resolveAccountIdentity(params: {
  user: User | null | undefined;
  roleStatus: UserRoleStatus;
  lang?: 'en' | 'hi';
}): AccountIdentity {
  const { user, roleStatus, lang = 'en' } = params;
  const role: AccountRole = roleStatus.isAdmin
    ? 'admin'
    : roleStatus.isEmployer || roleStatus.employerOrg
      ? 'employer'
      : 'worker';

  const metadataName = extractVerifiedMetadataName(user);
  const rawWorkerName =
    sanitizeDisplayName(roleStatus.workerProfile?.full_name) ||
    sanitizeDisplayName(roleStatus.workerProfile?.first_name);

  // If legacy fallback saved literal "Worker" in workers.full_name while auth metadata has a real name,
  // prefer the real verified metadata name.
  const workerProfileName =
    rawWorkerName && rawWorkerName.toLowerCase() === 'worker' && metadataName
      ? metadataName
      : rawWorkerName;

  const profileName = role === 'worker' ? workerProfileName : null;
  const resolvedName = profileName || metadataName || null;

  const fallbackLabel = lang === 'hi' ? 'प्रोफ़ाइल पूरा करें' : 'Complete your profile';
  const displayName = resolvedName || fallbackLabel;
  const isFallback = !resolvedName;
  const firstName = isFallback ? '' : displayName.split(/\s+/)[0] || displayName;

  return {
    displayName,
    firstName,
    isFallback,
    initials: getAvatarInitials(displayName, { isFallback, role }),
    roleSubtitle: getRoleSubtitle(role, lang),
    organizationName: role === 'employer' ? sanitizeDisplayName(roleStatus.employerOrg?.legal_name) : null,
    avatarUrl: extractAvatarUrl(user),
  };
}
