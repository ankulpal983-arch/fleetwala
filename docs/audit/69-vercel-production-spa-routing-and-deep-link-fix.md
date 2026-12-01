# FleetWala Audit 69 — Vercel Production SPA Routing & Deep-Link 404 Fix

**Document:** `docs/audit/69-vercel-production-spa-routing-and-deep-link-fix.md`  
**Audit Date:** 2026-12-01  
**Branch:** `real-preproduction-conversion`  
**Fix Commit SHA:** `05f46d500eae9674a69a061cf7f5596455eab884` (`05f46d5`)  
**Previous Live Baseline Commit:** `2476697`  
**Production Domains:** `https://fleetwala.app` (Vercel), `https://api.fleetwala.app` (Render)  
**Overall Local Fix Status:** `PASS` (build, tests, local Vercel-rule production simulation, desktop/mobile Chrome checks)  
**Overall Live Production (`fleetwala.app`) Status:** `FAIL / BLOCKED ON OWNER VERCEL REDEPLOY` *(Cannot be marked fixed online until commit `05f46d5`+ is deployed on Vercel and verified against `https://fleetwala.app`.)*

---

## 1. Exact Root Cause of the Vercel 404 (`X-Vercel-Error: NOT_FOUND`)

Direct HTTP probing and live desktop/mobile browser testing on `https://fleetwala.app` (served from a `Thu, 26 Nov 2026 14:41:51 GMT` deployment with custom headers matching `vercel.json`) established the exact mechanism of failure:

1. **Both `"cleanUrls": true` and `"destination": "/index.html"` were active simultaneously in `vercel.json`.**
   - Live proof on `https://fleetwala.app/`: returns HTTP `200 OK` (`Content-Type: text/html; charset=utf-8`) with `X-Frame-Options: DENY` and `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`.
   - Live proof on `https://fleetwala.app/index.html`: returns HTTP `308 Permanent Redirect` (`Location: /`) because Vercel `"cleanUrls": true` strips `.html` extensions from static HTML outputs and maps `index.html` exclusively to `/`.
   - Live proof on `https://fleetwala.app/login`, `/messages`, `/employer/jobs`, `/admin`, `/auth/callback`, etc.: returns HTTP `404` (`X-Vercel-Error: NOT_FOUND`) **while still attaching the `vercel.json` custom security headers**.
2. **Why every non-root deep link failed:** Because `"cleanUrls": true` removes `/index.html` as a directly servable route destination in Vercel Edge routing, the rewrite `"/((?!assets/|favicon.ico|favicon.svg|robots.txt).*)" -> "/index.html"` failed destination resolution on every matched client-side route and fell through to Vercel's `404 NOT_FOUND` error handler. Only `/` succeeded because `/` directly resolves the clean-URL root without invoking the rewrite.
3. **Secondary defects discovered during root-cause audit:**
   - **Conflicting nested config:** Both root `vercel.json` and `artifacts/fleetwala/vercel.json` existed in the repository.
   - **Static extension & `/api` gap in negative lookahead:** The previous negative lookahead only excluded `assets/`, `favicon.ico`, `favicon.svg`, and `robots.txt` — missing `.js`/`.css`/`.map` paths outside `/assets/` (e.g. `/nonexistent-asset-check.js`) or `/api/*` paths were rewritten toward the SPA rather than excluded.
   - **Boilerplate NotFound view:** `artifacts/fleetwala/src/pages/not-found.tsx` rendered `"Did you forget to add the page to the router?"` with no navigation back to FleetWala routes.

---

## 2. Previous Effective Vercel Configuration

Before `05f46d5`, root `vercel.json` (and duplicate `artifacts/fleetwala/vercel.json`) contained:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "pnpm --filter @workspace/fleetwala run build",
  "outputDirectory": "artifacts/fleetwala/dist/public",
  "cleanUrls": true,
  "trailingSlash": false,
  "rewrites": [
    {
      "source": "/((?!assets/|favicon.ico|favicon.svg|robots.txt).*)",
      "destination": "/index.html"
    }
  ]
}
```

---

## 3. Corrected Vercel Configuration

Root [vercel.json](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/vercel.json) is now the **single authoritative Vercel configuration** at repository root (`./`), and `artifacts/fleetwala/vercel.json` has been removed:

```json
{
  "$schema": "https://openapi.vercel.sh/vercel.json",
  "buildCommand": "pnpm --filter @workspace/fleetwala run build",
  "outputDirectory": "artifacts/fleetwala/dist/public",
  "cleanUrls": false,
  "trailingSlash": false,
  "rewrites": [
    {
      "source": "/((?!api/|api$|assets/|favicon\\.ico|favicon\\.svg|robots\\.txt|.*\\.[a-zA-Z0-9]+$).*)",
      "destination": "/index.html"
    }
  ]
}
```

Key guarantees preserved and verified:
- `"cleanUrls": false` keeps `/index.html` as a literal, directly servable file in `artifacts/fleetwala/dist/public/index.html`, eliminating the `cleanUrls` conflict with `"destination": "/index.html"`.
- `"trailingSlash": false` and all security/cache headers (`Cache-Control: immutable` on `/assets/(.*)`, `X-Content-Type-Options`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Strict-Transport-Security`, `Permissions-Policy`) remain intact.
- Static files in `/assets/`, `/favicon.svg`, `/robots.txt`, arbitrary static file extensions (`.*\\.[a-zA-Z0-9]+$`), and `/api` / `/api/*` bypass the SPA rewrite so missing `.js`/`.css` assets or `/api/*` requests return `404` rather than `index.html`.
- Existing Render backend (`https://api.fleetwala.app/api/healthz` -> HTTP `200 {"status":"ok"}`) was left untouched.

---

## 4. Files Changed

| File | Action | Purpose |
|---|---|---|
| [vercel.json](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/vercel.json) | Modified | Set `"cleanUrls": false`; exclude `/api`, `/assets/`, static files, and file extensions before rewriting SPA routes to `/index.html`. |
| `artifacts/fleetwala/vercel.json` | Deleted | Removed conflicting nested Vercel configuration so root `vercel.json` is single source of truth. |
| [not-found.tsx](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/pages/not-found.tsx) | Modified | Replaced Replit placeholder text with branded FleetWala `404 · Page Not Found` UI + links to `/` and `/login`. |
| [predeployment-audit.test.ts](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/src/lib/predeployment-audit.test.ts) | Modified | Updated Test #6 to assert single root `vercel.json`, `cleanUrls: false`, `/index.html` destination, route match coverage, and static/API exclusion behavior. |
| [verify-production-routes.cjs](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/scripts/verify-production-routes.cjs) | Created | Reusable HTTP verifier across all 39 Wouter routes/fallbacks, compiled JS/CSS assets, missing asset/`/api` 404 checks, redirect loop detection, and `--serve-dist` local Vercel simulation. |
| [package.json](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/artifacts/fleetwala/package.json) | Modified | Added `"test:routes": "node scripts/verify-production-routes.cjs"`. |
| [13-final-owner-deployment-instructions.md](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/docs/deployment/13-final-owner-deployment-instructions.md) | Modified | Updated Vercel SPA routing summary to match `cleanUrls: false` and single authoritative root `vercel.json`. |
| [69-vercel-production-spa-routing-and-deep-link-fix.md](file:///d:/Downloads/Fleet-Wala-Builder/Fleet-Wala-Builder/docs/audit/69-vercel-production-spa-routing-and-deep-link-fix.md) | Created | This audit report. |

---

## 5. Build Results

- **Frontend TypeScript (`pnpm --filter @workspace/fleetwala run typecheck`):** `PASS` (`0` errors)
- **Backend TypeScript (`pnpm --filter @workspace/api-server run typecheck`):** `PASS` (`0` errors)
- **Frontend Production Build (`pnpm --filter @workspace/fleetwala run build`):** `PASS` (2,303 modules)
  - `artifacts/fleetwala/dist/public/index.html` — `4.22 kB`
  - `artifacts/fleetwala/dist/public/assets/index-Da-DlOWO.css` — `122.08 kB`
  - `artifacts/fleetwala/dist/public/assets/index-BrgQvnlk.js` — `1,048.24 kB`
  - `artifacts/fleetwala/dist/public/assets/hero-street-DLLaYCOa.webp` — `310.13 kB`
  - `artifacts/fleetwala/dist/public/favicon.svg` — `341 B`
  - `artifacts/fleetwala/dist/public/robots.txt` — `26 B`
- **Production Bundle Secret Scan:** `PASS` (`0` actual secrets in `dist/public/assets/index-BrgQvnlk.js`; only `@supabase/supabase-js` SDK key-prefix check `e.startsWith("sb_publishable_")||e.startsWith("sb_secret_")`).

---

## 6. Automated Test Results

- **Workspace Unit & Security Regression Suite (`pnpm --filter @workspace/fleetwala run test`):** `PASS` — **99/99 passed**, `0` failed (`14.53s`), including updated deployment config & SPA rewrite negative-lookahead assertions in `predeployment-audit.test.ts` #6.
- **Compiled Vercel-Rule Static Route Suite (`pnpm --filter @workspace/fleetwala run test:routes -- --serve-dist`):** `PASS`
  - SPA Routes (public, worker, employer, admin, dynamic `/jobs/:id`, query strings, OAuth callback, unknown 404 route): **39/39 PASS** (HTTP `200`, `text/html; charset=utf-8`, zero `X-Vercel-Error`, zero redirect loops).
  - Static Assets (`/assets/index-BrgQvnlk.js`, `/assets/index-Da-DlOWO.css`, `/favicon.svg`, `/robots.txt`): **4/4 PASS** (`200`).
  - Missing Asset & `/api` Exclusions (`/nonexistent-asset-check.js`, `/assets/nonexistent-bundle-check.js`, `/nonexistent-style-check.css`, `/api/nonexistent-endpoint-check`): **4/4 PASS** (HTTP `404`, `text/plain`, never serving SPA `index.html`).

---

## 7. Local Route Verification (`PASS`)

- **Vite Dev HTTP Check (`verify-production-routes.cjs --base-url http://127.0.0.1:3000 --allow-dev-static-html`):** **39/39 PASS** SPA routes, **3/3 PASS** dev assets (`/src/main.tsx`, `/favicon.svg`, `/robots.txt`), **4/4 PASS** exclusions (with expected Vite dev-mode SPA fallback tolerance noted).
- **Localhost Browser Smoke Test (`pnpm --filter @workspace/fleetwala run test:browser`):** **16/16 PASS** (`0` console errors across homepage, welcome, login, signup, verify-email, forgot-password, worker/employer onboarding, employer dashboard, candidate discovery guard, admin guard, privacy, terms, support, help).
- **Local Compiled Production Browser Check (`dist/public` served via `vercel.json` rules in Chrome CDP):** **10/10 PASS**, `0` console exceptions — verified direct opening and hard reload on protected routes (`/messages`, `/employer/jobs`, `/admin` cleanly enforcing `Worker Portal Only`, `Employer Workspace Required`, `Administrator Access Denied` without bypass) and FleetWala's branded `404 · Page Not Found` view on unknown paths.

---

## 8. Preview Deployment Route Verification (`BLOCKED`)

`BLOCKED` — Vercel cloud API credentials and GitHub webhook redeployment trigger are intentionally not present in the local agent sandbox (`No auto-deploy permitted`). Verify any Vercel Preview URL after push using:

```bash
node artifacts/fleetwala/scripts/verify-production-routes.cjs --base-url https://<your-preview-url>.vercel.app
```

*(If Vercel Deployment Protection is enabled on Preview, verify interactively in an authenticated Vercel browser session rather than disabling edge protection.)*

---

## 9. Live Production Route Verification Status (`FAIL — PENDING OWNER REDEPLOY`)

Verified pre-redeploy on `https://fleetwala.app` (which still serves the `2026-11-26` deployment prior to `05f46d5`):
- `https://fleetwala.app/` (`GET`): **PASS** (`200`, `text/html; charset=utf-8`, `/assets/index-Bmbav7WZ.js` loads with `jigbzsaaowtyaqhreplg` and zero `localhost` references).
- `https://fleetwala.app/` client-side internal navigation (`/` -> `/login`, `/privacy`, `/messages`): **PASS** (`0` console errors).
- `https://fleetwala.app` direct navigation & browser reload across 38 non-root routes (`/login`, `/signup`, `/messages`, `/profile`, `/applications`, `/settings`, `/employer`, `/employer/jobs`, `/employer/candidates`, `/employer/applicants`, `/employer/messages`, `/admin`, `/privacy`, `/terms`, `/support`, `/auth/callback`, etc.): **FAIL** (`HTTP 404`, `X-Vercel-Error: NOT_FOUND`, `1/39 PASS`).
- `https://fleetwala.app` static assets (`/assets/index-Bmbav7WZ.js`, `/assets/index-CN_Q62-e.css`, `/favicon.svg`, `/robots.txt`): **4/4 PASS**.
- `https://fleetwala.app` missing asset / API exclusions (`/nonexistent-asset-check.js`, etc.): **4/4 PASS** (`HTTP 404`).
- `https://api.fleetwala.app/api/healthz`: **PASS** (`HTTP 200 {"status":"ok"}`).

**Live production remains `FAIL` until the owner redeploys the updated commit (`05f46d5`+) on Vercel and re-runs `verify-production-routes.cjs --base-url https://fleetwala.app`.**

---

## 10. Mobile Browser Test Result (`PASS` on compiled fix build / `FAIL` on stale live deploy)

- **Pre-fix Live `https://fleetwala.app` (`390x844` mobile Chrome):** Client-side bottom tab navigation `/` -> `Chat` (`/messages`), Back (`/`), and Forward (`/messages`) worked cleanly; browser **Reload** on `https://fleetwala.app/messages` immediately reproduced **`404: NOT_FOUND`** (`This page doesn't exist...`).
- **Fixed Compiled Production Build (`390x844` mobile Chrome via `vercel.json` rules):** Direct load on `/`, bottom tab navigation `Chat` -> `/messages`, browser `Back` -> `/`, browser `Forward` -> `/messages`, and hard **Reload** on `/messages` all **PASSED** (`0` console exceptions).

---

## 11. OAuth Compatibility Result (`PASS` locally; live callback route requires redeploy)

- `supabase.ts` `getRedirectUrl()` dynamically builds `${window.location.origin}/` or `${window.location.origin}/employer` (zero hardcoded `localhost` redirects in production bundles).
- Wouter `<Route path="/auth/callback" component={AuthCallbackPage} />` and `AuthCallbackPage` query/hash parsing verified on the compiled build: `/auth/callback?error_description=sample_oauth_check` and `/auth/callback?code=pkce_test_code` preserve query parameters cleanly through the SPA rewrite without stripping `code` or `error_description`.
- Live `https://fleetwala.app/auth/callback` currently returns `404 NOT_FOUND` until redeployed on Vercel; once redeployed, end-to-end Google OAuth login and `/auth/callback` must be verified across Worker, Employer, and Admin accounts.

---

## 12. Latest Git Commit SHA

- **Fix Commit SHA (`real-preproduction-conversion`):** `05f46d500eae9674a69a061cf7f5596455eab884` (`05f46d5`) — `fix(deployment): resolve Vercel SPA deep-link and refresh 404 errors`
- **Documentation Audit Commit:** Committed immediately following `05f46d5` on `real-preproduction-conversion` with this report (`docs/audit/69-vercel-production-spa-routing-and-deep-link-fix.md`).

---

## 13. Exact Vercel Redeployment Instructions (Owner Action)

1. **Verify Vercel Project Settings (`fleetwala` project in Vercel Dashboard):**
   - **Git Repository:** `ankulpal983-arch/fleetwala`
   - **Production Branch:** `real-preproduction-conversion` *(confirm under Project $\to$ Settings $\to$ Git $\to$ Production Branch — if it still points to `main`, change Production Branch to `real-preproduction-conversion` or redeploy the latest deployment from `real-preproduction-conversion` and assign `fleetwala.app`)*
   - **Root Directory:** `.` *(Repository Root — keep empty/root, NOT `artifacts/fleetwala`)*
   - **Framework Preset:** `Vite` or `Other` *(root `vercel.json` defines build & output)*
   - **Install Command:** `corepack pnpm install --frozen-lockfile` *(or `pnpm install --frozen-lockfile`)*
   - **Build Command:** `pnpm --filter @workspace/fleetwala run build`
   - **Output Directory:** `artifacts/fleetwala/dist/public`
2. **Verify Production Environment Variables (Vercel $\to$ Settings $\to$ Environment Variables):**
   - `VITE_SUPABASE_URL` = `https://jigbzsaaowtyaqhreplg.supabase.co` *(or dedicated prod ref when ready)*
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = public `sb_publishable_...` key only *(never `service_role`)*
   - `VITE_ENABLE_LIVE` = `true`
   - `VITE_API_URL` = `https://api.fleetwala.app`
3. **Trigger Production Deployment on Vercel:**
   - Ensure the new deployment builds commit `05f46d5` (or latest commit on `real-preproduction-conversion`) and check **Clear Build Cache** on redeploy if needed.
   - Confirm `fleetwala.app` (and `www.fleetwala.app` redirect) under **Project $\to$ Settings $\to$ Domains** attaches to that **Production** deployment.
   - Keep existing **Vercel Deployment Protection** / controlled access rules and do **not** modify Name.com DNS or activate payments.
4. **Post-Redeploy Live Verification (Run immediately after Vercel shows Ready):**
   ```bash
   node artifacts/fleetwala/scripts/verify-production-routes.cjs --base-url https://fleetwala.app
   ```
   Confirm `SPA Routes: 39/39 PASS`, `Static Assets: 4/4 PASS`, and `Missing Asset / API Exclusions: 4/4 PASS`, then verify reload on `https://fleetwala.app/messages` and Google OAuth login on Android Chrome & Desktop Chrome.

---

## 14. Remaining Blockers

1. **Vercel Production Redeploy (Immediate):** Owner must deploy commit `05f46d5`+ on `real-preproduction-conversion` to `fleetwala.app` and verify `verify-production-routes.cjs --base-url https://fleetwala.app` passes `39/39`.
2. **Post-Redeploy Live Authenticated Browser Verification:** Re-test Google OAuth login + deep-link reload on `/messages`, `/employer/jobs`, `/employer/candidates`, and `/admin` on live `https://fleetwala.app` (Android Chrome + Desktop).
3. **Pre-existing Public Customer Launch Blockers (Unchanged from Audit 68 / Doc 13):** Dedicated production Supabase project (`ap-south-1`), PITR restore drill, completing `[OWNER ACTION REQUIRED]` corporate/DPDP disclosures in `legal.tsx`, custom domain SMTP mailboxes (`support@`, `grievance@`, `noreply@fleetwala.app`), paid always-on Render tier, and commercial payment gateway onboarding.
