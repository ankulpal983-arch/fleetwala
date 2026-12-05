# FleetWala V2 — Professional UI & Navigation Polish

## 1. Employer Header & Navigation Cleanup

- Removed the duplicate `Post a Job` shortcut button (`button-header-post-job`) next to the FleetWala wordmark in `artifacts/fleetwala/src/components/shell.tsx`.
- Replaced it with a clean contextual `Employer Portal` / organization badge (`badge-employer-context` using `roleStatus.employerOrg?.legal_name`).
- Standardized Employer mobile bottom navigation short labels (`Home | Jobs | Applicants | Chat | More`) in `shell.tsx` for clean rendering at `320px+` in both English and Hindi.
- Updated account header/menu display to `user?.email || user?.phone || 'Account'` so Mobile OTP users display cleanly without blank identifiers.

## 2. Delivery-Only Positioning & Copy Cleanup

- Removed leftover non-delivery copy (`Picker, Packer, Dark Store & Hub Staff`) from `artifacts/fleetwala/src/pages/auth/signup.tsx` and replaced with delivery-only bilingual strings (`workerRoleDesc`, `employerRoleDesc`).
- Removed `"warehouse associates"`, `"hub personnel"`, and `"warehouse staff"` references from `artifacts/fleetwala/src/pages/legal.tsx` so Privacy, Terms, and Support match FleetWala's strict delivery-only marketplace policy.

## 3. Bilingual EN / HI Auth Coverage

- Added EN and HI dictionary keys in `artifacts/fleetwala/src/lib/i18n.tsx` for mobile OTP sign-in, verification, resend countdown, role descriptions, and verified mobile linking.
