# FleetWala 2.0 — QA & Testing Evidence

Every check recorded below was executed directly after final code edits on branch `fleetwala-v2-delivery-rebuild`. No external services were modified and no deployment was run.

## 1. Local PostgreSQL 18 Database Verification (`001` Baseline + `028` V2 Migration)
- Verified `supabase/production/001_production_baseline_schema.sql` followed by `supabase/migrations/028_v2_delivery_hiring_platform.sql` on isolated local WSL PostgreSQL 18 (port `5433`, disposable database dropped after verification):
  - All 33 `public` tables confirmed with Row Level Security enabled.
  - Non-delivery job category `'Telecaller'` rejected (`SQLSTATE 22023`).
  - Fee-claim job descriptions automatically flagged (`is_flagged = true`).
  - `get_public_published_jobs_v2`, `apply_to_job_v2`, `application_notes` isolation (0 rows leaked to worker), `schedule_interview`, `respond_to_interview`, cross-tenant employer mutation block (`42501`), and `selected -> hired -> joined` lifecycle guards passed cleanly.

## 2. TypeScript Typechecking & Production Builds
- `corepack pnpm run typecheck:libs` (`tsc --build`): **PASS (exit 0)**
- `corepack pnpm --filter @workspace/fleetwala run typecheck` (`tsc -p tsconfig.json --noEmit`): **PASS (exit 0)**
- `corepack pnpm --filter @workspace/api-server run typecheck` (`tsc -p tsconfig.json --noEmit`): **PASS (exit 0)**
- `corepack pnpm --filter @workspace/fleetwala run build` (`vite build --config vite.config.ts`): **PASS (exit 0, 0 chunk warnings > 500 kB)**
- `corepack pnpm --filter @workspace/api-server run build` (`node ./build.mjs`): **PASS (exit 0)**

## 3. Automated Unit, Regression & RLS Tests (`tsx --test src/lib/*.test.ts`)
- **105/105 tests PASS (`0` failed, `0` skipped)**:
  - All baseline security, RLS negative boundary, white-screen resilience, and pre-deployment audit assertions preserved (`predeployment-audit.test.ts`, `white-screen-regression.test.ts`, `rls-negative.test.ts`, etc.).
  - New `src/lib/v2-domain.test.ts` (6/6 tests pass): 14 delivery categories / 7 employment types / 7 delivery modes enforcement, India-wide city aliases (`New Delhi`/`Gurugram` ↔ `Delhi NCR`, `Bangalore` ↔ `Bengaluru`), fee/OTP scam detector, guaranteed vs variable compensation comparator, mandatory DL gate + deterministic 100-pt ranking, and 7-stage pipeline forward lifecycle.

## 4. Production Static & SPA Routing Verification (`verify-production-routes.cjs --serve-dist`)
- Served built `artifacts/fleetwala/dist/public` locally under root `vercel.json` rules:
  - **SPA Routes:** 39/39 PASS
  - **Static Assets (`/assets/*.js`, CSS, `/favicon.svg`, `/robots.txt`):** 8/8 PASS
  - **Missing Asset & `/api` 404 Exclusions:** 4/4 PASS
  - **Built Dist Secret Scan:** 0 matches for `service_role`, `SUPABASE_SERVICE_ROLE_KEY`, `MSG91_AUTH_KEY`, or `RAZORPAY_KEY_SECRET`.

## 5. Headless Chrome Browser & Responsive Matrix Verification (`http://localhost:3000`)
- `test:browser` (`scripts/browser-smoke-test.cjs`): **16/16 checks PASS** (`/`, `/welcome`, `/login`, `/signup`, `/verify-email`, `/forgot-password`, `/onboarding/worker`, `/onboarding/employer`, `/employer`, `/employer/candidates` guard, `/admin` guard, `/privacy`, `/terms`, `/support`, `/help`).
- `test:candidates` (`scripts/test-candidates-page.cjs`): **PASS** (`Errors logged count: 0`; `Employer Workspace Required` guard verified unauthenticated; `ShieldCheck` ReferenceError absent).
- `verify-user-requested-routes.cjs`: **10/10 PASS**.
- Custom CDP Responsive & Interactive Suite (`v2-responsive-qa.cjs`): **45/45 viewport-route checks PASS** across `320x568`, `360x780`, `390x844`, `1280x800`, and `1440x900` viewports on `/welcome`, `/`, `/jobs`, `/login`, `/signup`, `/privacy`, `/terms`, `/support`, `/help` (zero horizontal overflow, zero uncaught page/console errors), plus interactive EN ↔ हिन्दी switch and `/signup?role=employer` role-intent preselection.

## 6. Explicit Verification Scope Limits
- Shared hosted Supabase staging (`jigbzsaaowtyaqhreplg`) was **not** modified by migration `028`; authenticated multi-role browser E2E against `028` RPCs/tables waits until owner authorization to apply `028` on staging/production.
